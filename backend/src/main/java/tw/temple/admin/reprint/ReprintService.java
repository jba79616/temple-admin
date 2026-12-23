package tw.temple.admin.reprint;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.calendar.Ganzhi;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.order.AnnualLightRecord;
import tw.temple.admin.order.AnnualLightRecordRepository;
import tw.temple.admin.print.PrintService;
import tw.temple.admin.reprint.PrintMarks.Mark;
import tw.temple.admin.reprint.PrintMarks.NewItem;
import tw.temple.admin.reprint.PrintMarks.Source;
import tw.temple.admin.reprint.PrintMarks.Status;
import tw.temple.admin.user.User;

/**
 * 補印頁：陸續來登記的人，各種單子只印還沒印過的；也可以用登記日期區間或戶號找人重印。
 * 產生一批（PENDING）→ 開列印頁照這批印 → 印好了按「印好了」才算印過（PRINTED）；卡紙、印壞按「取消已印標記」（UNDONE）。
 * 頌經名冊每份接續原名冊的序號：補印的人照姓氏筆畫排、從上次用到的下一號編起（chant_counters）。
 */
@Service
@Transactional(readOnly = true)
public class ReprintService {

    public enum Mode { UNPRINTED, REGISTERED, HOUSEHOLD }

    /** 找人方式：還沒印的；燈的登記日期（light_orders.registered_on）在區間內；戶號（可以好幾戶）。 */
    public record Filter(Mode mode, LocalDate from, LocalDate to, List<Integer> households) {
        public Filter {
            mode = mode == null ? Mode.UNPRINTED : mode;
            households = households == null ? List.of() : List.copyOf(households);
            if (mode == Mode.REGISTERED && (from == null || to == null || from.isAfter(to))) {
                throw ApiException.badRequest("登記日期要填起訖，而且起日不能晚於迄日");
            }
            if (mode == Mode.HOUSEHOLD && households.isEmpty()) {
                throw ApiException.badRequest("請輸入戶號");
            }
        }
    }

    /** 一張單子（一盞燈；疏文、名冊是一份裡的一人）。printedAt、chantNumber 是目前的已印標記，沒印過是 null。 */
    public record UnitView(String key, String sheet, Integer householdNumber, String name, String light, LocalDate registeredOn,
                           OffsetDateTime printedAt, Integer chantNumber) {
    }

    /** matched：照找人方式找到的張數（人數）；unprinted：其中還沒印的。 */
    public record KindSummary(PrintKind kind, String label, String unit, int matched, int unprinted) {
    }

    /** 頌經名冊每份目前用到第幾號，補印從下一號起。 */
    public record ChantSheetInfo(String key, String title, int lastNumber) {
    }

    /** 燈取消或成員刪除了，但單子已經印過，要抽掉；itemIds 給「已抽掉」用。 */
    public record WithdrawalView(PrintKind kind, String kindLabel, Integer householdNumber, String name, String light, Integer chantNumber,
                                 OffsetDateTime printedAt, String reason, List<Long> itemIds) {
    }

    /** count：這批的張數（人數）；newCount：這批讓它變成印過的（其餘是重印）。chantFrom～chantTo：名冊新編的序號。 */
    public record BatchView(long id, int year, PrintKind kind, String kindLabel, String unit, Source source, Status status,
                            String description, OffsetDateTime createdAt, String createdBy, OffsetDateTime printedAt, String printedBy,
                            OffsetDateTime undoneAt, int count, int newCount, Integer chantFrom, Integer chantTo, String undoBlocked) {
    }

    public record Summary(int year, int rocYear, List<KindSummary> kinds, List<ChantSheetInfo> chantSheets, List<WithdrawalView> withdrawals,
                          List<BatchView> batches) {
    }

    public record CreateRequest(int year, List<PrintKind> kinds, Filter filter, Map<PrintKind, List<String>> excluded) {
    }

    /** 列印頁照一批印：這批現在還有效的燈（取消或成員刪除的不印，excluded 是不印的張數）；numbers 是名冊序號（燈 id → 號）。 */
    public record BatchPrint(int year, PrintKind kind, List<AnnualLightRecord> records, Map<Long, Integer> numbers, int excluded) {
    }

    private static final int RECENT_BATCHES = 60;

    private final AnnualLightRecordRepository records;
    private final PrintMarks marks;
    private final PrintService print;
    private final JdbcClient jdbc;
    private final TempleClock clock;

    public ReprintService(AnnualLightRecordRepository records, PrintMarks marks, PrintService print, JdbcClient jdbc, TempleClock clock) {
        this.records = records;
        this.marks = marks;
        this.print = print;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    // ---------------------------------------------------------------------------------------------
    // 一年度的狀態

    /** 一張單子：key 見 PrintKind.unitKey；records 是這張（這列）包含的有效的燈。 */
    private record Unit(String key, String sheet, List<AnnualLightRecord> records) {
        AnnualLightRecord first() {
            return records.getFirst();
        }
    }

    private final class YearState {
        final int year;
        final List<AnnualLightRecord> all;
        final Map<Long, AnnualLightRecord> byId;
        final List<AnnualLightRecord> printable;
        final Map<Long, LocalDate> registeredOn;
        final Map<String, String> sheetTitles;
        private final Map<PrintKind, Map<String, Mark>> current = new HashMap<>();

        YearState(int year) {
            this.year = year;
            this.all = records.findByYear(year);
            this.byId = all.stream().collect(Collectors.toMap(AnnualLightRecord::getId, Function.identity()));
            Comparator<AnnualLightRecord> order = Comparator.comparing((AnnualLightRecord r) -> r.getHousehold().getHouseholdNumber())
                .thenComparing(r -> r.getMember().getSortOrder())
                .thenComparing(r -> r.getMember().getId())
                .thenComparing(r -> r.getLightType().getSortOrder())
                .thenComparing(r -> r.getLightType().getId());
            this.printable = all.stream().filter(r -> r.isActive() && !r.getMember().isDeleted()).sorted(order).toList();
            this.registeredOn = new HashMap<>();
            jdbc.sql("""
                    select r.id, o.registered_on from annual_light_records r
                      join light_order_items i on i.id = r.last_order_item_id join light_orders o on o.id = i.order_id
                     where r.year = ?""")
                .param(year)
                .query((rs, n) -> registeredOn.put(rs.getLong(1), rs.getObject(2, LocalDate.class)))
                .list();
            this.sheetTitles = print.sheetTitles();
        }

        Map<String, Mark> marks(PrintKind kind) {
            return current.computeIfAbsent(kind, k -> ReprintService.this.marks.currentByUnit(year, k, byId));
        }

        /** 這種單子現在該有的每一張；疏文、名冊依份的順序再依戶號、成員。 */
        List<Unit> units(PrintKind kind) {
            Map<String, Unit> units = new LinkedHashMap<>();
            for (AnnualLightRecord r : printable) {
                if (kind.applies(r)) {
                    units.computeIfAbsent(kind.unitKey(r), k -> new Unit(k, kind.bySheet() ? PrintKind.sheetOf(r) : null, new ArrayList<>()))
                        .records().add(r);
                }
            }
            List<Unit> list = new ArrayList<>(units.values());
            if (kind.bySheet()) {
                List<String> sheetOrder = new ArrayList<>(sheetTitles.keySet());
                list.sort(Comparator.comparingInt(u -> sheetOrder.indexOf(u.sheet())));
            }
            return list;
        }

        boolean matches(PrintKind kind, Unit u, Filter f) {
            return switch (f.mode()) {
                case UNPRINTED -> !marks(kind).containsKey(u.key());
                case REGISTERED -> u.records().stream().map(r -> registeredOn.get(r.getId()))
                    .anyMatch(d -> d != null && !d.isBefore(f.from()) && !d.isAfter(f.to()));
                case HOUSEHOLD -> u.records().stream().anyMatch(r -> f.households().contains(r.getHousehold().getHouseholdNumber()));
            };
        }

        List<Unit> matching(PrintKind kind, Filter f) {
            return units(kind).stream().filter(u -> matches(kind, u, f)).toList();
        }

        String lightOf(PrintKind kind, AnnualLightRecord r, String sheet) {
            return kind.bySheet() ? sheetTitles.getOrDefault(sheet, sheet) : r.getLightType().getName();
        }

        UnitView view(PrintKind kind, Unit u) {
            AnnualLightRecord r = u.first();
            Mark m = marks(kind).get(u.key());
            LocalDate registered = u.records().stream().map(x -> registeredOn.get(x.getId())).filter(Objects::nonNull)
                .min(Comparator.naturalOrder()).orElse(null);
            return new UnitView(u.key(), u.sheet(), r.getHousehold().getHouseholdNumber(), r.getMember().getName(), lightOf(kind, r, u.sheet()),
                registered, m == null ? null : m.printedAt(), m == null ? null : m.chantNumber());
        }
    }

    // ---------------------------------------------------------------------------------------------
    // 查詢

    public Summary summary(int year, Filter filter) {
        YearState st = new YearState(year);
        List<KindSummary> kinds = new ArrayList<>();
        for (PrintKind kind : PrintKind.values()) {
            List<Unit> matched = st.matching(kind, filter);
            int unprinted = (int) matched.stream().filter(u -> !st.marks(kind).containsKey(u.key())).count();
            kinds.add(new KindSummary(kind, kind.label(), kind.unit(), matched.size(), unprinted));
        }
        Map<String, Integer> lasts = marks.chantLasts(year);
        List<ChantSheetInfo> chant = st.sheetTitles.entrySet().stream()
            .map(e -> new ChantSheetInfo(e.getKey(), e.getValue(), lasts.getOrDefault(e.getKey(), 0)))
            .toList();
        return new Summary(year, Ganzhi.roc(year), kinds, chant, withdrawals(st), batches(year));
    }

    public List<UnitView> units(int year, PrintKind kind, Filter filter) {
        YearState st = new YearState(year);
        return st.matching(kind, filter).stream().map(u -> st.view(kind, u)).toList();
    }

    /**
     * 燈取消（作廢、更正掉）或成員刪除，但這張單子已經印過、還沒抽掉的。成員是印好以後才刪的才算（之前就刪的根本沒印出來）。
     * 疏文、名冊一人一列：這人在那一份已經沒有有效的燈才要抽（八卦斗取消一盞、還有別盞就照舊念）。
     */
    private List<WithdrawalView> withdrawals(YearState st) {
        List<WithdrawalView> out = new ArrayList<>();
        for (PrintKind kind : PrintKind.values()) {
            Set<String> live = st.units(kind).stream().map(Unit::key).collect(Collectors.toSet());
            Map<String, List<Mark>> byUnit = new LinkedHashMap<>();
            for (Mark m : marks.current(st.year, kind)) {
                AnnualLightRecord r = st.byId.get(m.recordId());
                if (r != null) {
                    byUnit.computeIfAbsent(kind.unitKey(r), k -> new ArrayList<>()).add(m);
                }
            }
            byUnit.forEach((key, ms) -> {
                if (live.contains(key)) {
                    return;
                }
                Mark first = ms.getFirst();
                AnnualLightRecord r = st.byId.get(first.recordId());
                OffsetDateTime deletedAt = r.getMember().getDeletedAt();
                String reason;
                if (deletedAt != null) {
                    if (first.printedAt() != null && deletedAt.isBefore(first.printedAt())) {
                        return;
                    }
                    reason = r.getMember().isDeletedWithHousehold() ? "整戶已刪除" : "成員已刪除";
                } else {
                    reason = kind.bySheet() ? "這份的燈都取消了" : "燈已取消";
                }
                Integer number = ms.stream().map(Mark::chantNumber).filter(Objects::nonNull).findFirst().orElse(null);
                out.add(new WithdrawalView(kind, kind.label(), r.getHousehold().getHouseholdNumber(), r.getMember().getName(),
                    st.lightOf(kind, r, kind.bySheet() ? PrintKind.sheetOf(r) : null), number, first.printedAt(), reason,
                    ms.stream().map(Mark::itemId).toList()));
            });
        }
        return out;
    }

    private record BatchRow(long id, int year, PrintKind kind, Source source, Status status, String description, OffsetDateTime createdAt,
                            String createdBy, OffsetDateTime printedAt, String printedBy, OffsetDateTime undoneAt, int count, int newCount,
                            Integer chantFrom, Integer chantTo) {
    }

    private static final String BATCH_SELECT = """
        select b.id, b.year, b.kind, b.source, b.status, b.description, b.created_at, cu.display_name, b.printed_at, pu.display_name,
               b.undone_at, s.records, s.new_records, s.units, s.new_units, s.chant_from, s.chant_to
          from print_batches b
          left join users cu on cu.id = b.created_by
          left join users pu on pu.id = b.printed_by
          left join lateral (
            select count(*) records, count(*) filter (where i.marks) new_records,
                   count(distinct (case when t.category = 'BAGUA' then 'BAGUA' else t.id::text end) || ':' || r.member_id) units,
                   count(distinct (case when t.category = 'BAGUA' then 'BAGUA' else t.id::text end) || ':' || r.member_id) filter (where i.marks) new_units,
                   min(i.chant_number) filter (where i.marks) chant_from, max(i.chant_number) filter (where i.marks) chant_to
              from print_batch_items i join annual_light_records r on r.id = i.record_id join light_types t on t.id = r.light_type_id
             where i.batch_id = b.id) s on true
        """;

    private List<BatchRow> batchRows(String where, Object... params) {
        return jdbc.sql(BATCH_SELECT + where).params(params).query((rs, n) -> {
            PrintKind kind = PrintKind.valueOf(rs.getString(3));
            boolean bySheet = kind.bySheet();
            return new BatchRow(rs.getLong(1), rs.getInt(2), kind, Source.valueOf(rs.getString(4)), Status.valueOf(rs.getString(5)),
                rs.getString(6), rs.getObject(7, OffsetDateTime.class), rs.getString(8), rs.getObject(9, OffsetDateTime.class), rs.getString(10),
                rs.getObject(11, OffsetDateTime.class), rs.getInt(bySheet ? 14 : 12), rs.getInt(bySheet ? 15 : 13),
                (Integer) rs.getObject(16), (Integer) rs.getObject(17));
        }).list();
    }

    private List<BatchView> batches(int year) {
        List<BatchRow> rows = batchRows("where b.year = ? order by b.id desc limit " + RECENT_BATCHES, year);
        Map<String, Integer> lasts = marks.chantLasts(year);
        return rows.stream().map(b -> toView(b, lasts)).toList();
    }

    private BatchView batch(long id) {
        BatchRow b = batchRows("where b.id = ?", id).stream().findFirst().orElseThrow(() -> ApiException.notFound("找不到這一批"));
        return toView(b, marks.chantLasts(b.year()));
    }

    private BatchView toView(BatchRow b, Map<String, Integer> lasts) {
        return new BatchView(b.id(), b.year(), b.kind(), b.kind().label(), b.kind().unit(), b.source(), b.status(), b.description(),
            b.createdAt(), b.createdBy(), b.printedAt(), b.printedBy(), b.undoneAt(), b.count(), b.newCount(), b.chantFrom(), b.chantTo(),
            b.status() == Status.PRINTED ? undoBlocked(b, lasts) : null);
    }

    /** 不能取消已印標記的原因；可以取消是 null。 */
    private String undoBlocked(BatchRow b, Map<String, Integer> lasts) {
        if (b.source() == Source.INITIAL || b.source() == Source.LEGACY) {
            return "上線時轉入或舊資料匯入的紀錄不能取消；要重印請用登記日期或戶號找人";
        }
        if (b.kind() == PrintKind.CHANT && b.source() == Source.ALL) {
            return "整份名冊重新編號的紀錄不能取消";
        }
        if (b.kind() == PrintKind.CHANT) {
            for (Map.Entry<String, int[]> e : chantRanges(b.id()).entrySet()) {
                if (lasts.getOrDefault(e.getKey(), 0) != e.getValue()[1]) {
                    return "名冊後面已經有別批接著編號，只能從最後一批開始取消";
                }
            }
        }
        return null;
    }

    /** 這批新編的序號，每份 [最小, 最大]。 */
    private Map<String, int[]> chantRanges(long batchId) {
        Map<String, int[]> out = new LinkedHashMap<>();
        jdbc.sql("""
                select case when t.category = 'BAGUA' then 'BAGUA' else t.id::text end, min(i.chant_number), max(i.chant_number)
                  from print_batch_items i join annual_light_records r on r.id = i.record_id join light_types t on t.id = r.light_type_id
                 where i.batch_id = ? and i.marks and i.chant_number is not null
                 group by 1""")
            .param(batchId)
            .query((rs, n) -> out.put(rs.getString(1), new int[] {rs.getInt(2), rs.getInt(3)}))
            .list();
        return out;
    }

    // ---------------------------------------------------------------------------------------------
    // 產生、印好、取消

    /** 每種勾選的單子各產生一批（還沒算印過）；找不到人的種類不產生。 */
    @Transactional
    public List<BatchView> create(CreateRequest req, User user) {
        if (req.kinds() == null || req.kinds().isEmpty()) {
            throw ApiException.badRequest("請勾要印哪幾種");
        }
        Filter filter = req.filter() == null ? new Filter(Mode.UNPRINTED, null, null, null) : req.filter();
        YearState st = new YearState(req.year());
        List<BatchView> created = new ArrayList<>();
        for (PrintKind kind : new LinkedHashSet<>(req.kinds())) {
            Set<String> excluded = new HashSet<>(req.excluded() == null ? List.of() : req.excluded().getOrDefault(kind, List.of()));
            List<Unit> units = st.matching(kind, filter).stream().filter(u -> !excluded.contains(u.key())).toList();
            if (units.isEmpty()) {
                continue;
            }
            long id = marks.insertBatch(req.year(), kind, Source.REPRINT, Status.PENDING, describe(filter, excluded.size()), user.getId());
            marks.insertItems(id, kind == PrintKind.CHANT ? chantItems(st, units) : plainItems(st, kind, units));
            created.add(batch(id));
        }
        if (created.isEmpty()) {
            throw ApiException.badRequest("勾的單子都沒有要印的人");
        }
        return created;
    }

    private static String describe(Filter f, int excluded) {
        String what = switch (f.mode()) {
            case UNPRINTED -> "還沒印的";
            case REGISTERED -> "登記日期 " + rocDate(f.from()) + "～" + rocDate(f.to());
            case HOUSEHOLD -> "戶號 " + f.households().stream().map(String::valueOf).collect(Collectors.joining("、"));
        };
        return excluded > 0 ? what + "（剔除 " + excluded + "）" : what;
    }

    private static String rocDate(LocalDate d) {
        return Ganzhi.roc(d.getYear()) + "/" + String.format("%02d/%02d", d.getMonthValue(), d.getDayOfMonth());
    }

    private static List<NewItem> plainItems(YearState st, PrintKind kind, List<Unit> units) {
        List<NewItem> items = new ArrayList<>();
        for (Unit u : units) {
            boolean printed = st.marks(kind).containsKey(u.key());
            for (AnnualLightRecord r : u.records()) {
                items.add(new NewItem(r.getId(), lastItemId(r), null, !printed));
            }
        }
        return items;
    }

    /** 名冊：已經在名冊上的人用原本的號（重印）；新加的人每份照姓氏筆畫排，從上次用到的下一號接著編。 */
    private List<NewItem> chantItems(YearState st, List<Unit> units) {
        Map<String, Mark> current = st.marks(PrintKind.CHANT);
        List<NewItem> items = new ArrayList<>();
        Map<String, Unit> fresh = new LinkedHashMap<>();
        for (Unit u : units) {
            Mark m = current.get(u.key());
            if (m == null) {
                fresh.put(u.key(), u);
                continue;
            }
            for (AnnualLightRecord r : u.records()) {
                items.add(new NewItem(r.getId(), lastItemId(r), m.chantNumber(), false));
            }
        }
        List<AnnualLightRecord> freshRecords = fresh.values().stream().flatMap(u -> u.records().stream()).toList();
        print.chantOrder(freshRecords).forEach((sheet, people) -> {
            int next = marks.chantLast(st.year, sheet);
            for (AnnualLightRecord person : people) {
                int number = ++next;
                for (AnnualLightRecord r : fresh.get(PrintKind.CHANT.unitKey(person)).records()) {
                    items.add(new NewItem(r.getId(), lastItemId(r), number, true));
                }
            }
        });
        return items;
    }

    private static Long lastItemId(AnnualLightRecord r) {
        return r.getLastOrderItem() == null ? null : r.getLastOrderItem().getId();
    }

    private record BatchHead(long id, int year, PrintKind kind, Source source, Status status) {
    }

    private BatchHead lock(long id) {
        return jdbc.sql("select id, year, kind, source, status from print_batches where id = ? for update").param(id)
            .query((rs, n) -> new BatchHead(rs.getLong(1), rs.getInt(2), PrintKind.valueOf(rs.getString(3)), Source.valueOf(rs.getString(4)),
                Status.valueOf(rs.getString(5))))
            .optional().orElseThrow(() -> ApiException.notFound("找不到這一批"));
    }

    /**
     * 印好了：這批才算印過。印的期間別批已經把同一張標成印過的，這批就不重複記。
     * 名冊要確認序號還是接著上次的：中間有別批先印好了，這批的號就重複了，要放棄重新產生。
     */
    @Transactional
    public BatchView confirm(long id, User user) {
        BatchHead b = lock(id);
        if (b.status() != Status.PENDING) {
            throw ApiException.conflict("這批已經標記過了");
        }
        jdbc.sql("select pg_advisory_xact_lock(?, ?)").params(7101, b.year()).query(Object.class).list();
        if (b.kind() == PrintKind.CHANT) {
            Map<String, String> titles = print.sheetTitles();
            Map<String, int[]> ranges = chantRanges(id);
            for (Map.Entry<String, int[]> e : ranges.entrySet()) {
                int last = marks.chantLast(b.year(), e.getKey());
                if (last != e.getValue()[0] - 1) {
                    throw ApiException.conflict("頌經名冊（" + titles.getOrDefault(e.getKey(), e.getKey()) + "）已經編到第 " + last
                        + " 號，這批是從第 " + e.getValue()[0] + " 號編的，序號會重複。請放棄這批、重新產生（會從第 " + (last + 1) + " 號接著編）。");
                }
            }
            ranges.forEach((sheet, range) -> marks.setChantLast(b.year(), sheet, range[1]));
        } else {
            YearState st = new YearState(b.year());
            Map<String, Mark> current = st.marks(b.kind());
            List<Long> already = jdbc.sql("select record_id from print_batch_items where batch_id = ? and marks").param(id).query(Long.class).list()
                .stream().filter(rid -> st.byId.containsKey(rid) && current.containsKey(b.kind().unitKey(st.byId.get(rid)))).toList();
            if (!already.isEmpty()) {
                jdbc.sql("update print_batch_items set marks = false where batch_id = ? and record_id = any(cast(? as bigint[]))")
                    .params(id, PrintMarks.toArray(already)).update();
            }
        }
        jdbc.sql("update print_batches set status = 'PRINTED', printed_at = ?, printed_by = ? where id = ?")
            .params(clock.now(), user.getId(), id).update();
        return batch(id);
    }

    /** 卡紙、印壞：取消這批的已印標記，這些人回到「還沒印」。名冊只能從最後一批取消，序號才接得回去。 */
    @Transactional
    public BatchView undo(long id, User user) {
        BatchHead head = lock(id);
        if (head.status() != Status.PRINTED) {
            throw ApiException.conflict("這批還沒標記已印，或已經取消過了");
        }
        jdbc.sql("select pg_advisory_xact_lock(?, ?)").params(7101, head.year()).query(Object.class).list();
        BatchView view = batch(id);
        if (view.undoBlocked() != null) {
            throw ApiException.conflict(view.undoBlocked());
        }
        if (head.kind() == PrintKind.CHANT) {
            chantRanges(id).forEach((sheet, range) -> marks.setChantLast(head.year(), sheet, range[0] - 1));
        }
        jdbc.sql("update print_batches set status = 'UNDONE', undone_at = ?, undone_by = ? where id = ?")
            .params(clock.now(), user.getId(), id).update();
        return batch(id);
    }

    /** 還沒印好的批不要了（例如名冊序號被別批搶先），直接刪掉。 */
    @Transactional
    public void discard(long id) {
        BatchHead b = lock(id);
        if (b.status() != Status.PENDING) {
            throw ApiException.conflict("已經標記過的批不能放棄，要重印請按「取消已印標記」");
        }
        jdbc.sql("delete from print_batches where id = ?").param(id).update();
    }

    /**
     * 全部標成已印：整年在別的地方（整年列印頁）印好了，把這種單子現在還沒印的都標起來。
     * 頌經名冊是「整份名冊印好了」：照整年名冊現在的順序從 1 重新記序號，原本記的號作廢，之後補印從最後一號接。
     */
    @Transactional
    public BatchView markAll(int year, PrintKind kind, User user) {
        jdbc.sql("select pg_advisory_xact_lock(?, ?)").params(7101, year).query(Object.class).list();
        YearState st = new YearState(year);
        if (kind == PrintKind.CHANT) {
            return markWholeChant(st, user);
        }
        List<Unit> units = st.matching(kind, new Filter(Mode.UNPRINTED, null, null, null));
        if (units.isEmpty()) {
            throw ApiException.badRequest(kind.label() + "沒有還沒印的");
        }
        long id = marks.insertBatch(year, kind, Source.ALL, Status.PRINTED, "全部標成已印（整年列印頁已印好）", user.getId());
        marks.insertItems(id, plainItems(st, kind, units));
        return batch(id);
    }

    private BatchView markWholeChant(YearState st, User user) {
        Map<String, List<AnnualLightRecord>> order = print.chantOrder(st.printable);
        if (order.isEmpty()) {
            throw ApiException.badRequest("這一年沒有人安燈");
        }
        OffsetDateTime now = clock.now();
        jdbc.sql("""
                update print_batch_items i set superseded_at = ? from print_batches b
                 where b.id = i.batch_id and b.year = ? and b.kind = 'CHANT' and i.superseded_at is null""")
            .params(now, st.year).update();
        long id = marks.insertBatch(st.year, PrintKind.CHANT, Source.ALL, Status.PRINTED, "整份名冊印好了（序號從 1 重新記）", user.getId());
        Map<String, List<AnnualLightRecord>> unitRecords = st.units(PrintKind.CHANT).stream()
            .collect(Collectors.toMap(Unit::key, Unit::records));
        List<NewItem> items = new ArrayList<>();
        for (String sheet : st.sheetTitles.keySet()) {
            List<AnnualLightRecord> people = order.getOrDefault(sheet, List.of());
            int number = 0;
            for (AnnualLightRecord person : people) {
                number++;
                for (AnnualLightRecord r : unitRecords.get(PrintKind.CHANT.unitKey(person))) {
                    items.add(new NewItem(r.getId(), lastItemId(r), number, true));
                }
            }
            marks.setChantLast(st.year, sheet, number);
        }
        marks.insertItems(id, items);
        return batch(id);
    }

    /** 已經把印好的單子抽掉了：這些標記不算了（燈再點回來、成員復原時就算還沒印）。 */
    @Transactional
    public int withdraw(Collection<Long> itemIds, User user) {
        if (itemIds == null || itemIds.isEmpty()) {
            throw ApiException.badRequest("沒有要標記抽掉的單子");
        }
        return jdbc.sql("update print_batch_items set withdrawn_at = ?, withdrawn_by = ? where id = any(cast(? as bigint[])) and withdrawn_at is null")
            .params(clock.now(), user.getId(), PrintMarks.toArray(itemIds)).update();
    }

    // ---------------------------------------------------------------------------------------------
    // 列印頁

    public BatchPrint forPrint(long id, PrintKind expected) {
        BatchHead b = jdbc.sql("select id, year, kind, source, status from print_batches where id = ?").param(id)
            .query((rs, n) -> new BatchHead(rs.getLong(1), rs.getInt(2), PrintKind.valueOf(rs.getString(3)), Source.valueOf(rs.getString(4)),
                Status.valueOf(rs.getString(5))))
            .optional().orElseThrow(() -> ApiException.notFound("找不到這一批"));
        if (b.kind() != expected) {
            throw ApiException.badRequest("這一批是" + b.kind().label() + "，不是" + expected.label());
        }
        Map<Long, Integer> numbers = new HashMap<>();
        List<Long> ids = new ArrayList<>();
        jdbc.sql("select record_id, chant_number from print_batch_items where batch_id = ? order by id").param(id)
            .query((rs, n) -> {
                long rid = rs.getLong(1);
                ids.add(rid);
                Integer number = (Integer) rs.getObject(2);
                if (number != null) {
                    numbers.put(rid, number);
                }
                return rid;
            }).list();
        List<AnnualLightRecord> all = records.findAllById(ids);
        List<AnnualLightRecord> live = all.stream().filter(r -> r.isActive() && !r.getMember().isDeleted()).toList();
        int excluded = (int) (units(b.kind(), all) - units(b.kind(), live));
        return new BatchPrint(b.year(), b.kind(), live, numbers, excluded);
    }

    private static long units(PrintKind kind, List<AnnualLightRecord> recs) {
        return recs.stream().map(kind::unitKey).distinct().count();
    }
}
