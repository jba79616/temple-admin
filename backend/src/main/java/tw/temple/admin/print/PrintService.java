package tw.temple.admin.print;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.calendar.Ganzhi;
import tw.temple.admin.calendar.Taisui;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdRepository;
import tw.temple.admin.household.Member;
import tw.temple.admin.household.MemberRepository;
import tw.temple.admin.light.LightCategory;
import tw.temple.admin.light.LightType;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.order.AnnualLightRecord;
import tw.temple.admin.order.AnnualLightRecordRepository;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.LightOrder;
import tw.temple.admin.order.LightOrderItem;
import tw.temple.admin.order.LightOrderItemRepository;
import tw.temple.admin.order.LightOrderRepository;
import tw.temple.admin.order.OrderKind;
import tw.temple.admin.systemconfig.ConfigService;

@Service
@Transactional(readOnly = true)
public class PrintService {

    public enum FormScope { ALL, LIT, BAGUA }

    public record PersonRow(String name, String gender, String birthYear, String birthMonth, String birthDay, String birthHour,
                            String address) {
    }

    public record HouseholdGroup(Integer householdNumber, List<PersonRow> rows) {
    }

    public record NameList(String templeName, int year, int rocYear, String ganzhiYear, String lightTypeName, String title,
                           String prayerMonth, List<HouseholdGroup> groups) {
    }

    /**
     * recordId 與 orderItemId 給「已印好，標記這批」用：orderItemId 是讓這盞燈生效的明細，燈重點過就對不上，不會被舊頁面標掉。
     * 單據上的燈後來被取消或重點過，recordId 是 null，不能標記。
     */
    public record Card(Long recordId, Long orderItemId, String shortName, String detail, String name, String cityDistrict,
                       String address) {
    }

    public record PrintedCard(Long recordId, Long orderItemId) {
    }

    /** excludedCount：本單點過、但後來被取消、改由其他單處理或成員已刪除的燈，不印也不能標記。跨戶的單 householdNumber 為 null。 */
    public record Cards(String templeName, int year, int rocYear, String lightTypeName, Integer householdNumber, List<Card> cards,
                        int excludedCount) {
    }

    /**
     * memberId 給可掃描版申報單記版面快照（每一列是哪位成員），不印在紙上。
     * lastYear、taisui 給選印的提示：這一年（申報單的底）安了哪些一般燈（燈種 id），下一年（要登記的年度）犯太歲的關係（值、沖…）。
     */
    public record FormPerson(String name, String gender, String ganzhi, boolean leap, Short month, Short day, String hour, Long memberId,
                             List<Long> lastYear, String taisui) {
    }

    /** 同一戶裡住址相同的成員印成一個區塊：一個「住址」加欄位標題，下面列這些人。 */
    public record FormBlock(String address, List<FormPerson> people) {
    }

    public record FormHousehold(Integer householdNumber, String headName, List<FormBlock> blocks, Long householdId) {
    }

    /** 申報單左邊三個勾選框（光明、文昌、太歲）各對到哪個燈種；可掃描版用來記每個框代表哪一種燈。找不到的燈種是 null。 */
    public record FormLamp(String label, Long lightTypeId) {
    }

    static final List<String> FORM_LAMP_LABELS = List.of("光明", "文昌", "太歲");

    public record BaguaType(String code, String name) {
    }

    /** templeRegion 印在標題的廟名前面，和舊系統一樣：「雲林縣元長鄉 無極聖殿參加安斗申報單」。 */
    public record ApplicationForm(String templeName, String templeRegion, int year, int rocYear, FormScope scope, String title,
                                  List<BaguaType> baguaTypes, List<FormHousehold> households, List<FormLamp> lamps) {
    }

    /** 文疏的一張：一盞八卦斗。baguaName 是印在生辰格最後一格的紅字；舊系統匯入、不知道分型的是 null，留白手寫。 */
    public record WenshuSheet(Long recordId, Long memberId, Integer householdNumber, String baguaName, String name, String gender,
                              String ganzhi, boolean leap, Short month, Short day, String hour, String cityDistrict, String address) {
    }

    /**
     * 制星補運文疏一盞八卦斗一張（2026-12-15 照廟方用法改，原本一人一張）。
     * ganzhiYear 是所選安燈年度的干支，只給畫面標題參考；天運年預設跟今涓同一年，由前端決定。整批印跨很多戶時 householdNumber 是 null。
     */
    public record Wenshu(String templeName, String templeAddress, Integer householdNumber, int year, String ganzhiYear,
                         String prayerMonth, List<WenshuSheet> sheets) {
    }

    /**
     * 八卦小卡：一位成員安的一項八卦斗印一張。生辰原樣傳（空值由前端印「吉」）。
     * 住址是申報單、八卦轉運斗同一套列印住址（成員沒填用戶的；成員只填街路就只印街路），
     * 拆成縣市鄉鎮與街路兩段，跟安燈卡一樣讓前端在縣市鄉鎮後面換行；兩段接起來就是申報單的住址。
     */
    public record BaguaCard(Long recordId, Integer householdNumber, String typeName, String name, String ganzhi, boolean leap,
                            Short month, Short day, String hour, String cityDistrict, String street) {
    }

    /** 跟安燈卡一樣：整年、單戶或單張單據；依單據時 excludedCount 是本單點過、但現在不由它啟用的八卦斗。 */
    public record BaguaCards(String templeName, int year, int rocYear, Integer householdNumber, List<BaguaCard> cards,
                             int excludedCount) {
    }

    /** 戶號區間含頭尾；households 是這批的戶數，sheets 是張數（八卦斗盞數）。 */
    public record WenshuBatch(int fromNumber, int toNumber, int households, int sheets) {
    }

    /**
     * 頌經名冊的一列：序號從 1 起算（每種燈各自編號，照姓氏筆畫的順序）。生辰原樣傳，空值由前端印「吉」（吉年、吉月、吉日、吉時生）。
     * gender 先傳著，給名冊第二欄（範本留的窄欄，用途還在問主人，可能是信士／信女）之後要填時用。
     * birthIncomplete：干支、月、日、時任何一格是空的。
     */
    public record ChantPerson(int number, Integer householdNumber, String name, String gender, String ganzhi, boolean leap,
                              Short month, Short day, String hour, boolean birthIncomplete) {
    }

    /**
     * 名冊的一張工作表：key 是燈種 id，八卦斗合成一張、key 是 BAGUA；title 照範本的工作表名（光明、文昌、太歲、八卦）；
     * name 是封面用的全名（燈種名稱：光明燈、文昌燈、太歲燈；八卦是「八卦轉運斗」）。
     */
    public record ChantSheet(String key, String title, String name, List<ChantPerson> people) {
    }

    /** 頌經名冊：一般燈一種一張，最後一張八卦。 */
    public record ChantList(String templeName, int year, int rocYear, String ganzhiYear, List<ChantSheet> sheets) {
    }

    private static final int WENSHU_BATCH_HOUSEHOLDS = 200;
    private static final String BAGUA_LABEL = "八卦轉運斗";
    /** 舊系統匯入、不知道分型的八卦斗（V4），小卡上只印「八卦轉運斗」。 */
    private static final String LEGACY_BAGUA_CODE = "bagua";
    /** 申報單標題的廟所在縣市鄉鎮；系統設定的寺廟地址是空的（選填），所以照舊系統報表寫死。 */
    static final String FORM_TEMPLE_REGION = "雲林縣元長鄉";
    private static final Comparator<AnnualLightRecord> BY_HOUSEHOLD_MEMBER_LIGHT =
        Comparator.comparing((AnnualLightRecord r) -> r.getHousehold().getHouseholdNumber())
            .thenComparing(r -> r.getMember().getSortOrder())
            .thenComparing(r -> r.getMember().getId())
            .thenComparing(r -> r.getLightType().getSortOrder());

    private record Selection(LightType type, LightCategory category) {
        String label() {
            if (type != null) {
                return type.getName();
            }
            return category == LightCategory.BAGUA ? BAGUA_LABEL : "一般燈";
        }

        boolean matches(AnnualLightRecord r) {
            return type != null ? r.getLightType().getId().equals(type.getId()) : r.getLightType().getCategory() == category;
        }
    }

    private final AnnualLightRecordRepository records;
    private final MemberRepository members;
    private final HouseholdRepository households;
    private final LightTypeRepository lightTypes;
    private final LightOrderRepository orders;
    private final LightOrderItemRepository items;
    private final ConfigService config;
    private final TempleClock clock;

    public PrintService(AnnualLightRecordRepository records, MemberRepository members, HouseholdRepository households,
                        LightTypeRepository lightTypes, LightOrderRepository orders, LightOrderItemRepository items,
                        ConfigService config, TempleClock clock) {
        this.records = records;
        this.members = members;
        this.households = households;
        this.lightTypes = lightTypes;
        this.orders = orders;
        this.items = items;
        this.config = config;
        this.clock = clock;
    }

    public NameList nameList(Integer yearParam, Long lightTypeId, LightCategory category) {
        int year = yearParam == null ? config.currentYear() : yearParam;
        Selection sel = select(lightTypeId, category);
        Map<Household, Collection<Member>> grouped = litByHousehold(sortedRecords(year, sel::matches));
        List<HouseholdGroup> groups = grouped.entrySet().stream()
            .map(e -> new HouseholdGroup(e.getKey().getHouseholdNumber(), e.getValue().stream().map(this::toRow).toList()))
            .toList();
        return new NameList(config.get(ConfigService.TEMPLE_NAME), year, Ganzhi.roc(year), Ganzhi.ofYear(year), sel.label(),
            "安奉 " + sel.label() + " 善信名單", config.get(ConfigService.PRAYER_MONTH), groups);
    }

    public Cards cardsByYear(Integer yearParam, Long lightTypeId, LightCategory category, boolean unprintedOnly) {
        int year = yearParam == null ? config.currentYear() : yearParam;
        Selection sel = select(lightTypeId, category);
        List<Card> cards = sortedRecords(year, r -> sel.matches(r) && (!unprintedOnly || r.getCardPrintedAt() == null)).stream()
            .map(this::toCard)
            .toList();
        return new Cards(config.get(ConfigService.TEMPLE_NAME), year, Ganzhi.roc(year), sel.label(), null, cards, 0);
    }

    /** 資料改了或卡印壞、弄丟時補印用：這戶該年所有有效的燈，不管印過沒。 */
    public Cards cardsByHousehold(Long householdId, Integer yearParam) {
        int year = yearParam == null ? config.currentYear() : yearParam;
        Household household = households.findById(householdId).orElseThrow(() -> ApiException.notFound("找不到戶"));
        List<Card> cards = records.findByHouseholdIdAndYearAndActiveTrue(householdId, year).stream()
            .filter(r -> !r.getMember().isDeleted())
            .sorted(BY_HOUSEHOLD_MEMBER_LIGHT)
            .map(this::toCard)
            .toList();
        return new Cards(config.get(ConfigService.TEMPLE_NAME), year, Ganzhi.roc(year), null, household.getHouseholdNumber(), cards, 0);
    }

    public Cards cardsByOrder(Long orderId) {
        OrderCards o = orderCards(orderId, "安燈卡", "印本戶安燈卡", i -> true);
        return new Cards(config.get(ConfigService.TEMPLE_NAME), o.order().getYear(), Ganzhi.roc(o.order().getYear()), null,
            householdNumberOf(o.printable(), o.order()), o.printable().stream().map(this::toCard).toList(), o.excludedCount());
    }

    /** 單據新增、現在還由它啟用的燈；excludedCount 是本單點過但後來被取消、改由其他單處理或成員已刪除的盞數。 */
    private record OrderCards(LightOrder order, List<AnnualLightRecord> printable, int excludedCount) {
    }

    private OrderCards orderCards(Long orderId, String report, String reprint, Predicate<LightOrderItem> filter) {
        LightOrder order = orders.findById(orderId).orElseThrow(() -> ApiException.notFound("找不到單據"));
        if (!order.isActive()) {
            throw ApiException.badRequest("已作廢的單不能印" + report);
        }
        if (order.getKind() == OrderKind.IMPORT) {
            throw ApiException.badRequest("匯入單是舊系統的年度，卡片早已印過；要補印請到戶頁" + reprint);
        }
        List<LightOrderItem> added = items.findByOrderIdOrderByIdAsc(orderId).stream()
            .filter(i -> i.getAction() == ItemAction.ADD && !i.isReversal())
            .filter(filter)
            .toList();
        List<AnnualLightRecord> printable = added.stream()
            .flatMap(i -> recordActivatedBy(i, order.getYear()).stream())
            .filter(r -> !r.getMember().isDeleted())
            .toList();
        return new OrderCards(order, printable, added.size() - printable.size());
    }

    /** 八卦小卡整年印：該年有效的八卦斗，排序跟安燈卡一樣（戶號、成員順序、斗型順序），同一戶、同一人的卡排在一起。 */
    public BaguaCards baguaCardsByYear(Integer yearParam) {
        int year = yearOrCurrent(yearParam);
        return baguaCardsOf(year, null, sortedRecords(year, PrintService::isBagua), 0);
    }

    /** 單戶：這戶該年所有有效的八卦斗，不管安燈卡印過沒。 */
    public BaguaCards baguaCardsByHousehold(Long householdId, Integer yearParam) {
        int year = yearOrCurrent(yearParam);
        Household household = households.findById(householdId).orElseThrow(() -> ApiException.notFound("找不到戶"));
        return baguaCardsOf(year, household.getHouseholdNumber(), householdBagua(householdId, year), 0);
    }

    private List<AnnualLightRecord> householdBagua(Long householdId, int year) {
        return records.findByHouseholdIdAndYearAndActiveTrue(householdId, year).stream()
            .filter(r -> !r.getMember().isDeleted() && isBagua(r))
            .sorted(BY_HOUSEHOLD_MEMBER_LIGHT)
            .toList();
    }

    /** 依單據：只印這張單新增、現在還由它啟用的八卦斗，規則同安燈卡。 */
    public BaguaCards baguaCardsByOrder(Long orderId) {
        OrderCards o = orderCards(orderId, "八卦小卡", "印本戶八卦小卡", i -> i.getLightType().getCategory() == LightCategory.BAGUA);
        return baguaCardsOf(o.order().getYear(), householdNumberOf(o.printable(), o.order()), o.printable(), o.excludedCount());
    }

    private BaguaCards baguaCardsOf(int year, Integer householdNumber, List<AnnualLightRecord> bagua, int excludedCount) {
        return new BaguaCards(config.get(ConfigService.TEMPLE_NAME), year, Ganzhi.roc(year), householdNumber,
            bagua.stream().map(this::toBaguaCard).toList(), excludedCount);
    }

    private static boolean isBagua(AnnualLightRecord r) {
        return r.getLightType().getCategory() == LightCategory.BAGUA;
    }

    private BaguaCard toBaguaCard(AnnualLightRecord r) {
        LightType type = r.getLightType();
        Member m = r.getMember();
        String typeName = isLegacyBagua(type) ? BAGUA_LABEL : type.getName();
        boolean streetOnly = m.getCity() == null && m.getDistrict() == null && m.getAddress() != null;
        return new BaguaCard(r.getId(), r.getHousehold().getHouseholdNumber(), typeName, m.getName(), m.getBirthGanzhi(),
            m.isBirthMonthIsLeap(), m.getBirthMonth(), m.getBirthDay(), m.getBirthHourBranch(),
            streetOnly ? "" : m.printCityDistrict(), streetOnly ? m.getAddress() : m.printAddress());
    }

    /** 跨戶更正或成員搬戶後，卡片所屬的戶可能不是單據的戶，頁首要寫卡片實際的戶。 */
    private static Integer householdNumberOf(List<AnnualLightRecord> printable, LightOrder order) {
        List<Integer> numbers = printable.stream().map(r -> r.getHousehold().getHouseholdNumber()).distinct().toList();
        if (numbers.isEmpty()) {
            return order.getHousehold().getHouseholdNumber();
        }
        return numbers.size() == 1 ? numbers.get(0) : null;
    }

    @Transactional
    public int markCardsPrinted(List<PrintedCard> cards) {
        if (cards == null || cards.isEmpty()) {
            throw ApiException.badRequest("沒有要標記的卡片");
        }
        return records.markCardPrinted(cards.stream().map(PrintedCard::recordId).toArray(Long[]::new),
            cards.stream().map(PrintedCard::orderItemId).toArray(Long[]::new), clock.now());
    }

    /**
     * 參加安斗申報單照舊系統 people_list_report：LIT 選該年有安光明、文昌、太歲（GENERAL）的戶，只安八卦斗的戶不算；
     * 八卦轉運斗（BAGUA）選該年有安八卦斗的戶。範圍只決定印哪些戶，選到的戶都印全戶在籍成員，不只該年點燈的人；
     * 依成員的列印住址分區塊，戶長那塊排第一。
     * 斗首：戶有填斗首（households.dou_head_name）就印它，空白印本戶在籍戶長。
     */
    public ApplicationForm applicationForm(FormScope scope, Integer yearParam) {
        return applicationForm(scope, yearParam, null, null);
    }

    /** from、to 是戶號區間（含頭尾），沒帶就不設限；給補印幾戶或印測試用的單子。 */
    public ApplicationForm applicationForm(FormScope scope, Integer yearParam, Integer fromNumber, Integer toNumber) {
        int year = yearParam == null ? config.currentYear() - 1 : yearParam;
        Set<Long> chosen = scope == FormScope.ALL ? null : householdIds(sortedRecords(year, r -> inScope(scope, r)));
        Map<Long, List<Long>> lit = new HashMap<>();
        for (AnnualLightRecord r : sortedRecords(year, r -> r.getLightType().getCategory() == LightCategory.GENERAL)) {
            lit.computeIfAbsent(r.getMember().getId(), k -> new ArrayList<>()).add(r.getLightType().getId());
        }
        Map<Character, String> taisui = Taisui.relationsFor(Ganzhi.branchOfYear(year + 1), config.taisuiRelations());
        List<FormHousehold> households = allByHousehold().entrySet().stream()
            .filter(e -> chosen == null || chosen.contains(e.getKey().getId()))
            .filter(e -> inRange(e.getKey().getHouseholdNumber(), fromNumber, toNumber))
            .map(e -> toFormHousehold(e.getKey(), e.getValue(), m -> toFormPerson(m, lit, taisui)))
            .toList();
        List<BaguaType> baguaTypes = scope == FormScope.BAGUA
            ? lightTypes.findByActiveTrueOrderBySortOrderAscIdAsc().stream()
                .filter(t -> t.getCategory() == LightCategory.BAGUA)
                .map(t -> new BaguaType(t.getLegacyCode(), t.getName()))
                .toList()
            : List.of();
        String title = scope == FormScope.BAGUA ? "八卦轉運斗" : "參加安斗申報單";
        List<LightType> general = lightTypes.findByActiveTrueOrderBySortOrderAscIdAsc().stream()
            .filter(t -> t.getCategory() == LightCategory.GENERAL).toList();
        List<FormLamp> lamps = FORM_LAMP_LABELS.stream()
            .map(label -> new FormLamp(label, general.stream()
                .filter(t -> label.equals(t.getShortName()) || t.getName().startsWith(label))
                .map(LightType::getId).findFirst().orElse(null)))
            .toList();
        return new ApplicationForm(config.get(ConfigService.TEMPLE_NAME), FORM_TEMPLE_REGION, year, Ganzhi.roc(year), scope, title,
            baguaTypes, households, lamps);
    }

    /**
     * 頌經名冊（錄頌經時師父照著念）：照廟方 Excel 範本，光明、文昌、太歲、八卦各一張。
     * 一般燈：該年有安這種燈、燈沒取消、成員沒刪除的人；啟用中的燈種，或停用但該年還有人安的燈種，依燈種順序各一張。
     * 八卦：該年有安任何一種八卦斗的人，一人只列一次（念的是姓名生辰，不念斗名；安幾盞斗都念一次）。
     * 排序依姓氏筆畫（StrokeOrder，2026-12-17 主人要的，比較好念）；姓名一樣的再依戶號、成員順序。
     */
    public ChantList chantList(Integer yearParam) {
        int year = yearOrCurrent(yearParam);
        List<AnnualLightRecord> sorted = sortedRecords(year, r -> true);
        List<ChantSheet> sheets = new ArrayList<>();
        for (LightType type : lightTypes.findAllByOrderBySortOrderAscIdAsc()) {
            if (type.getCategory() != LightCategory.GENERAL) {
                continue;
            }
            List<AnnualLightRecord> lit = sorted.stream().filter(r -> r.getLightType().getId().equals(type.getId())).toList();
            if (type.isActive() || !lit.isEmpty()) {
                sheets.add(new ChantSheet(String.valueOf(type.getId()), type.getShortName(), type.getName(), chantPeople(lit)));
            }
        }
        if (lightTypes.findAll().stream().anyMatch(t -> t.getCategory() == LightCategory.BAGUA)) {
            sheets.add(new ChantSheet(LightCategory.BAGUA.name(), "八卦", BAGUA_LABEL, chantPeople(sorted.stream().filter(PrintService::isBagua).toList())));
        }
        return new ChantList(config.get(ConfigService.TEMPLE_NAME), year, Ganzhi.roc(year), Ganzhi.ofYear(year), sheets);
    }

    /** 同一人只列一次，再依姓氏筆畫排、編序號。 */
    private static List<ChantPerson> chantPeople(List<AnnualLightRecord> sorted) {
        Map<Long, AnnualLightRecord> first = new LinkedHashMap<>();
        for (AnnualLightRecord r : sorted) {
            first.putIfAbsent(r.getMember().getId(), r);
        }
        List<AnnualLightRecord> byName = first.values().stream()
            .sorted(Comparator.comparing((AnnualLightRecord r) -> r.getMember().getName(), StrokeOrder.NAMES).thenComparing(BY_HOUSEHOLD_MEMBER_LIGHT))
            .toList();
        List<ChantPerson> rows = new ArrayList<>();
        for (AnnualLightRecord r : byName) {
            Member m = r.getMember();
            boolean incomplete = m.getBirthGanzhi() == null || m.getBirthMonth() == null || m.getBirthDay() == null
                || m.getBirthHourBranch() == null;
            rows.add(new ChantPerson(rows.size() + 1, r.getHousehold().getHouseholdNumber(), m.getName(), m.getGender(), m.getBirthGanzhi(),
                m.isBirthMonthIsLeap(), m.getBirthMonth(), m.getBirthDay(), m.getBirthHourBranch(), incomplete));
        }
        return rows;
    }

    /** 單戶：這戶該年有效的八卦斗，一盞一張；沒安斗的成員不印。 */
    public Wenshu wenshu(Long householdId, Integer yearParam) {
        Household household = households.findById(householdId).orElseThrow(() -> ApiException.notFound("找不到戶"));
        int year = yearOrCurrent(yearParam);
        return wenshuOf(household.getHouseholdNumber(), year, householdBagua(householdId, year));
    }

    /**
     * 列印頁整批印：該年有效的八卦斗一盞一張，排序跟八卦小卡一樣（戶號、成員順序、斗型順序）。
     * 範圍只有 BAGUA：文疏是給八卦斗的，其他範圍（LIT、ALL）會印出沒安斗的人，所以不收。
     * fromNumber、toNumber 是戶號區間（含頭尾，null 表示不設限），讓全部的斗可以一批一批印。
     */
    public Wenshu wenshuByScope(FormScope scope, Integer yearParam, Integer fromNumber, Integer toNumber) {
        int year = yearOrCurrent(yearParam);
        List<AnnualLightRecord> sheets = wenshuRecords(scope, year).stream()
            .filter(r -> inRange(r.getHousehold().getHouseholdNumber(), fromNumber, toNumber))
            .toList();
        return wenshuOf(null, year, sheets);
    }

    /** 一批 WENSHU_BATCH_HOUSEHOLDS 戶，依戶號切，一戶的斗不會拆到兩批。 */
    public List<WenshuBatch> wenshuBatches(FormScope scope, Integer yearParam) {
        return wenshuBatches(scope, yearParam, WENSHU_BATCH_HOUSEHOLDS);
    }

    List<WenshuBatch> wenshuBatches(FormScope scope, Integer yearParam, int batchSize) {
        if (batchSize <= 0) throw new IllegalArgumentException("batchSize must be positive: " + batchSize);
        Map<Integer, Integer> perHousehold = new LinkedHashMap<>();
        for (AnnualLightRecord r : wenshuRecords(scope, yearOrCurrent(yearParam))) {
            perHousehold.merge(r.getHousehold().getHouseholdNumber(), 1, Integer::sum);
        }
        List<Integer> numbers = new ArrayList<>(perHousehold.keySet());
        List<WenshuBatch> batches = new ArrayList<>();
        for (int i = 0; i < numbers.size(); i += batchSize) {
            List<Integer> batch = numbers.subList(i, Math.min(i + batchSize, numbers.size()));
            batches.add(new WenshuBatch(batch.getFirst(), batch.getLast(), batch.size(), batch.stream().mapToInt(perHousehold::get).sum()));
        }
        return batches;
    }

    private List<AnnualLightRecord> wenshuRecords(FormScope scope, int year) {
        if (scope != FormScope.BAGUA) {
            throw ApiException.badRequest("制星補運文疏一盞八卦斗印一張，範圍請選「該年有安斗的戶」");
        }
        return sortedRecords(year, PrintService::isBagua);
    }

    private int yearOrCurrent(Integer yearParam) {
        return yearParam == null ? config.currentYear() : yearParam;
    }

    private boolean inRange(Integer householdNumber, Integer fromNumber, Integer toNumber) {
        return (fromNumber == null || householdNumber >= fromNumber) && (toNumber == null || householdNumber <= toNumber);
    }

    private Wenshu wenshuOf(Integer householdNumber, int year, List<AnnualLightRecord> bagua) {
        return new Wenshu(config.get(ConfigService.TEMPLE_NAME), config.get(ConfigService.TEMPLE_ADDRESS), householdNumber,
            year, Ganzhi.ofYear(year), config.get(ConfigService.PRAYER_MONTH), bagua.stream().map(this::toWenshuSheet).toList());
    }

    private WenshuSheet toWenshuSheet(AnnualLightRecord r) {
        Member m = r.getMember();
        String baguaName = isLegacyBagua(r.getLightType()) ? null : r.getLightType().getName();
        return new WenshuSheet(r.getId(), m.getId(), r.getHousehold().getHouseholdNumber(), baguaName, m.getName(), m.getGender(),
            m.getBirthGanzhi(), m.isBirthMonthIsLeap(), m.getBirthMonth(), m.getBirthDay(), m.getBirthHourBranch(), m.printCityDistrict(),
            m.printAddress());
    }

    private static boolean isLegacyBagua(LightType type) {
        return LEGACY_BAGUA_CODE.equals(type.getLegacyCode());
    }

    private PersonRow toRow(Member m) {
        String month = (m.isBirthMonthIsLeap() ? "閏" : "") + orUnknown(m.getBirthMonth());
        return new PersonRow(m.getName(), m.getGender(), orUnknown(m.getBirthGanzhi()), month, orUnknown(m.getBirthDay()),
            orUnknown(m.getBirthHourBranch()), m.printCityDistrict() + m.printAddress());
    }

    private static String orUnknown(Object birthPart) {
        return birthPart == null ? "吉" : birthPart.toString();
    }

    private Card toCard(AnnualLightRecord r) {
        LightType type = r.getLightType();
        Member m = r.getMember();
        boolean bagua = type.getCategory() == LightCategory.BAGUA;
        return new Card(r.getId(), r.getLastOrderItem().getId(), bagua ? BAGUA_LABEL : type.getShortName(),
            bagua ? type.getName() : null, m.getName(), m.printCityDistrict(), m.printAddress());
    }

    private Optional<AnnualLightRecord> recordActivatedBy(LightOrderItem item, int year) {
        return records.findByMemberIdAndLightTypeIdAndYear(item.getMember().getId(), item.getLightType().getId(), year)
            .filter(r -> r.isActive() && r.getLastOrderItem().getId().equals(item.getId()));
    }

    private Selection select(Long lightTypeId, LightCategory category) {
        if (lightTypeId != null) {
            return new Selection(lightTypes.findById(lightTypeId).orElseThrow(() -> ApiException.notFound("找不到燈種")), null);
        }
        if (category == null) {
            throw ApiException.badRequest("請指定燈種或分類");
        }
        return new Selection(null, category);
    }

    /** 申報單的範圍：LIT 只算光明、文昌、太歲（GENERAL），只安八卦斗的不算；BAGUA 只算八卦斗。ALL 不經過這裡。 */
    private static boolean inScope(FormScope scope, AnnualLightRecord r) {
        LightCategory category = r.getLightType().getCategory();
        return scope == FormScope.BAGUA ? category == LightCategory.BAGUA : category == LightCategory.GENERAL;
    }

    private static Set<Long> householdIds(List<AnnualLightRecord> records) {
        return records.stream().map(r -> r.getHousehold().getId()).collect(Collectors.toSet());
    }

    private List<AnnualLightRecord> sortedRecords(int year, Predicate<AnnualLightRecord> filter) {
        return records.findByYearAndActiveTrueAndMemberDeletedAtIsNull(year).stream().filter(filter).sorted(BY_HOUSEHOLD_MEMBER_LIGHT).toList();
    }

    private Map<Household, Collection<Member>> allByHousehold() {
        Map<Household, Collection<Member>> grouped = new LinkedHashMap<>();
        for (Member m : members.findAllActiveOrdered()) {
            grouped.computeIfAbsent(m.getHousehold(), k -> new ArrayList<>()).add(m);
        }
        return grouped;
    }

    private Map<Household, Collection<Member>> litByHousehold(List<AnnualLightRecord> sorted) {
        Map<Household, Map<Long, Member>> byId = new LinkedHashMap<>();
        for (AnnualLightRecord r : sorted) {
            byId.computeIfAbsent(r.getHousehold(), k -> new LinkedHashMap<>()).putIfAbsent(r.getMember().getId(), r.getMember());
        }
        Map<Household, Collection<Member>> grouped = new LinkedHashMap<>();
        byId.forEach((h, people) -> grouped.put(h, people.values()));
        return grouped;
    }

    /** people 依 sort_order 排；同住址的人併成一塊，區塊照第一個人出現的順序，戶長那塊移到最前面。 */
    private FormHousehold toFormHousehold(Household h, Collection<Member> people, java.util.function.Function<Member, FormPerson> person) {
        Map<String, List<Member>> byAddress = new LinkedHashMap<>();
        for (Member m : people) {
            byAddress.computeIfAbsent(formAddress(m), k -> new ArrayList<>()).add(m);
        }
        Optional<Member> head = people.stream().filter(Member::isHead).findFirst();
        String headAddress = head.map(PrintService::formAddress).orElse(null);
        List<FormBlock> blocks = byAddress.entrySet().stream()
            .sorted(Comparator.comparing((Map.Entry<String, List<Member>> e) -> !e.getKey().equals(headAddress)))
            .map(e -> new FormBlock(e.getKey(), e.getValue().stream().map(person).toList()))
            .toList();
        return new FormHousehold(h.getHouseholdNumber(), h.getDouHeadName() != null ? h.getDouHeadName() : head.map(Member::getName).orElse(null),
            blocks, h.getId());
    }

    /** 成員的列印住址；成員只填了街路（國外地址匯入時縣市鄉鎮是空的）就只印街路，不接戶的縣市鄉鎮，和舊報表一樣。 */
    private static String formAddress(Member m) {
        if (m.getCity() == null && m.getDistrict() == null && m.getAddress() != null) {
            return m.getAddress();
        }
        return m.printCityDistrict() + m.printAddress();
    }

    private FormPerson toFormPerson(Member m, Map<Long, List<Long>> lit, Map<Character, String> taisui) {
        String branch = m.getBirthBranch();
        if (branch == null && Ganzhi.isValid(m.getBirthGanzhi())) {
            branch = String.valueOf(m.getBirthGanzhi().charAt(1));
        }
        return new FormPerson(m.getName(), m.getGender(), m.getBirthGanzhi(), m.isBirthMonthIsLeap(), m.getBirthMonth(), m.getBirthDay(),
            m.getBirthHourBranch(), m.getId(), lit.getOrDefault(m.getId(), List.of()), branch == null ? null : taisui.get(branch.charAt(0)));
    }
}
