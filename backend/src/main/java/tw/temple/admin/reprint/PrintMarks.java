package tw.temple.admin.reprint;

import java.sql.Types;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.order.AnnualLightRecord;

/**
 * 各種單子「印過沒」的紀錄（V13 print_batches、print_batch_items），整年列印頁、補印頁、舊資料匯入共用。
 * 一盞燈（或名冊上的一人）算印過：有一批已印好（PRINTED）的標記，且這筆標記沒被重點作廢（superseded）、沒被抽掉（withdrawn）。
 * 不看單子是誰建的（櫃台、更正、掃描匯入），只看有沒有標記，所以新建的燈自然算還沒印。
 */
@Component
@Transactional(readOnly = true)
public class PrintMarks {

    /** 目前有效的一筆已印標記。 */
    public record Mark(long itemId, long batchId, long recordId, Long orderItemId, Integer chantNumber, OffsetDateTime printedAt) {
    }

    /** 要寫進一批的一筆。 */
    public record NewItem(long recordId, Long orderItemId, Integer chantNumber, boolean marks) {
    }

    public enum Source { INITIAL, LEGACY, PAGE, REPRINT, ALL }

    public enum Status { PENDING, PRINTED, UNDONE }

    private final JdbcClient jdbc;
    private final JdbcTemplate template;
    private final TempleClock clock;

    public PrintMarks(JdbcClient jdbc, JdbcTemplate template, TempleClock clock) {
        this.jdbc = jdbc;
        this.template = template;
        this.clock = clock;
    }

    public List<Mark> current(int year, PrintKind kind) {
        return jdbc.sql("""
                select i.id, i.batch_id, i.record_id, i.order_item_id, i.chant_number, b.printed_at
                  from print_batch_items i join print_batches b on b.id = i.batch_id
                 where b.year = ? and b.kind = ? and b.status = 'PRINTED' and i.marks
                   and i.superseded_at is null and i.withdrawn_at is null
                 order by b.printed_at, i.id""")
            .params(year, kind.name())
            .query((rs, n) -> new Mark(rs.getLong(1), rs.getLong(2), rs.getLong(3), (Long) rs.getObject(4), (Integer) rs.getObject(5),
                rs.getObject(6, OffsetDateTime.class)))
            .list();
    }

    /** 一盞一張的種類：印過的燈 id。 */
    public Set<Long> printedRecords(int year, PrintKind kind) {
        return current(year, kind).stream().map(Mark::recordId).collect(Collectors.toCollection(HashSet::new));
    }

    /**
     * 每張單子（一盞或名冊上的一人）目前的標記。一人一列的種類同一份裡這人任何一盞有標記就算印過；
     * 同一人有好幾筆時取有序號、最早印的那筆（名冊上原本的位置）。recordsById 要含取消的燈。
     */
    public Map<String, Mark> currentByUnit(int year, PrintKind kind, Map<Long, AnnualLightRecord> recordsById) {
        Map<String, Mark> byUnit = new LinkedHashMap<>();
        for (Mark m : current(year, kind)) {
            AnnualLightRecord r = recordsById.get(m.recordId());
            if (r == null) {
                continue;
            }
            byUnit.merge(kind.unitKey(r), m, (a, b) -> a.chantNumber() == null && b.chantNumber() != null ? b : a);
        }
        return byUnit;
    }

    @Transactional
    public long insertBatch(int year, PrintKind kind, Source source, Status status, String description, Long userId) {
        OffsetDateTime now = clock.now();
        boolean printed = status == Status.PRINTED;
        return jdbc.sql("""
                insert into print_batches (year, kind, source, status, description, created_by, created_at, printed_by, printed_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?) returning id""")
            .params(year, kind.name(), source.name(), status.name(), description, userId, now, printed ? userId : null, printed ? now : null)
            .query(Long.class).single();
    }

    @Transactional
    public void insertItems(long batchId, Collection<NewItem> items) {
        List<NewItem> list = new ArrayList<>(items);
        template.batchUpdate("""
                insert into print_batch_items (batch_id, record_id, order_item_id, chant_number, marks) values (?, ?, ?, ?, ?)
                on conflict (batch_id, record_id) do nothing""", list, 500, (ps, it) -> {
            ps.setLong(1, batchId);
            ps.setLong(2, it.recordId());
            if (it.orderItemId() == null) {
                ps.setNull(3, Types.BIGINT);
            } else {
                ps.setLong(3, it.orderItemId());
            }
            if (it.chantNumber() == null) {
                ps.setNull(4, Types.INTEGER);
            } else {
                ps.setInt(4, it.chantNumber());
            }
            ps.setBoolean(5, it.marks());
        });
    }

    /** 頌經名冊這一份用到的最後一個序號；還沒印過是 0。 */
    public int chantLast(int year, String sheet) {
        return jdbc.sql("select last_number from chant_counters where year = ? and sheet_key = ?")
            .params(year, sheet).query(Integer.class).optional().orElse(0);
    }

    public Map<String, Integer> chantLasts(int year) {
        Map<String, Integer> out = new HashMap<>();
        jdbc.sql("select sheet_key, last_number from chant_counters where year = ?").param(year)
            .query((rs, n) -> out.put(rs.getString(1), rs.getInt(2))).list();
        return out;
    }

    @Transactional
    public void setChantLast(int year, String sheet, int last) {
        jdbc.sql("""
                insert into chant_counters (year, sheet_key, last_number) values (?, ?, ?)
                on conflict (year, sheet_key) do update set last_number = excluded.last_number""")
            .params(year, sheet, last).update();
    }

    /**
     * 整年列印頁的「已印好，標記這批」（原本的 card_printed_at）：燈還有效、讓它生效的明細也對得上才標，
     * 印卡頁開著時燈被取消又重點，那是新卡，不能被舊頁面標掉。回傳對得上的張數（已經標過的也算，跟原本一樣）。
     */
    @Transactional
    public int markFromPage(PrintKind kind, List<Long> recordIds, List<Long> orderItemIds, Long userId) {
        record Eligible(long id, int year, long itemId) {
        }
        List<Eligible> eligible = jdbc.sql("""
                select distinct r.id, r.year, r.last_order_item_id
                  from annual_light_records r
                  join unnest(cast(? as bigint[]), cast(? as bigint[])) as t(id, item_id)
                    on r.id = t.id and r.last_order_item_id = t.item_id
                 where r.is_active""")
            .params(toArray(recordIds), toArray(orderItemIds))
            .query((rs, n) -> new Eligible(rs.getLong(1), rs.getInt(2), rs.getLong(3)))
            .list();
        Map<Integer, List<Eligible>> byYear = eligible.stream().collect(Collectors.groupingBy(Eligible::year, LinkedHashMap::new, Collectors.toList()));
        byYear.forEach((year, list) -> {
            Set<Long> printed = printedRecords(year, kind);
            long batch = insertBatch(year, kind, Source.PAGE, Status.PRINTED, "整年列印頁標記", userId);
            insertItems(batch, list.stream().map(e -> new NewItem(e.id(), e.itemId(), null, !printed.contains(e.id()))).toList());
        });
        return eligible.size();
    }

    /**
     * 舊資料匯入的燈：舊系統的年度早就印完，每種單子都標成已印（原本是 card_printed_at）。
     * 名冊序號當年是即時算的、沒有存，只把用到的號數往後加，之後補印從下一號接。
     */
    @Transactional
    public void markLegacy(Collection<AnnualLightRecord> imported, Long userId) {
        Map<Integer, List<AnnualLightRecord>> byYear = imported.stream()
            .collect(Collectors.groupingBy(AnnualLightRecord::getYear, LinkedHashMap::new, Collectors.toList()));
        byYear.forEach((year, list) -> {
            for (PrintKind kind : PrintKind.values()) {
                List<AnnualLightRecord> applies = list.stream().filter(kind::applies).toList();
                if (applies.isEmpty()) {
                    continue;
                }
                // 名冊同一人在這份已經有號（之前匯入過別的斗）就不再加號數
                Set<String> already = kind == PrintKind.CHANT ? chantUnitsOf(printedRecords(year, kind)) : Set.of();
                long batch = insertBatch(year, kind, Source.LEGACY, Status.PRINTED, "舊資料匯入（舊系統的年度早已印過）", userId);
                insertItems(batch, applies.stream()
                    .map(r -> new NewItem(r.getId(), r.getLastOrderItem() == null ? null : r.getLastOrderItem().getId(), null, true)).toList());
                if (kind == PrintKind.CHANT) {
                    Map<String, Set<Long>> newPeople = new HashMap<>();
                    for (AnnualLightRecord r : applies) {
                        if (!already.contains(kind.unitKey(r))) {
                            newPeople.computeIfAbsent(PrintKind.sheetOf(r), k -> new HashSet<>()).add(r.getMember().getId());
                        }
                    }
                    newPeople.forEach((sheet, people) -> setChantLast(year, sheet, chantLast(year, sheet) + people.size()));
                }
            }
        });
    }

    private Set<String> chantUnitsOf(Collection<Long> recordIds) {
        if (recordIds.isEmpty()) {
            return Set.of();
        }
        return new HashSet<>(jdbc.sql("""
                select case when t.category = 'BAGUA' then 'BAGUA' else t.id::text end || ':' || r.member_id
                  from annual_light_records r join light_types t on t.id = r.light_type_id
                 where r.id = any(cast(? as bigint[]))""")
            .param(toArray(recordIds)).query(String.class).list());
    }

    static long[] toArray(Collection<Long> ids) {
        return ids.stream().mapToLong(Long::longValue).toArray();
    }
}
