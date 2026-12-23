package tw.temple.admin.household;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import tw.temple.admin.TestcontainersConfiguration;
import tw.temple.admin.admin.RebuildService;
import tw.temple.admin.audit.AuditLog;
import tw.temple.admin.audit.AuditLogRepository;
import tw.temple.admin.closing.ClosingDtos.PaymentRow;
import tw.temple.admin.closing.ClosingService;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.household.HouseholdDtos.HouseholdDetail;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.HouseholdSummary;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdDtos.MemberView;
import tw.temple.admin.household.HouseholdDtos.YearActivity;
import tw.temple.admin.light.LightCategory;
import tw.temple.admin.light.LightType;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.mailing.MailingDtos.MailingInput;
import tw.temple.admin.mailing.MailingDtos.MailingView;
import tw.temple.admin.mailing.MailingImportService;
import tw.temple.admin.mailing.MailingRecipient;
import tw.temple.admin.mailing.MailingService;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.LightOrder;
import tw.temple.admin.order.OrderDtos.CreateOrderRequest;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.order.OrderService;
import tw.temple.admin.print.PrintService;
import tw.temple.admin.print.PrintService.FormScope;
import tw.temple.admin.registry.RegistryService;
import tw.temple.admin.reprint.PrintKind;
import tw.temple.admin.reprint.ReprintService;
import tw.temple.admin.reprint.ReprintService.BatchView;
import tw.temple.admin.reprint.ReprintService.CreateRequest;
import tw.temple.admin.reprint.ReprintService.Filter;
import tw.temple.admin.reprint.ReprintService.Mode;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

/** 刪除整戶：每個會列出戶或成員的地方都不出現，錢不動；復原後跟刪除前一模一樣。每個測試用自己的年度。 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class HouseholdDeleteTest {

    @Autowired MockMvc mvc;
    @Autowired HouseholdService service;
    @Autowired OrderService orders;
    @Autowired PrintService print;
    @Autowired ReprintService reprint;
    @Autowired RegistryService registry;
    @Autowired MailingService mailing;
    @Autowired MailingImportService mailingImport;
    @Autowired ClosingService closing;
    @Autowired RebuildService rebuild;
    @Autowired LightTypeRepository lightTypes;
    @Autowired AuditLogRepository auditLogs;
    @Autowired UserRepository users;
    @Autowired ConfigService config;
    @Autowired TempleClock clock;

    private User admin;
    private LightType general;
    private LightType bagua;

    @BeforeEach
    void setUp() {
        admin = users.findByUsername("admin").orElseThrow();
        general = lightTypes.findByName("光明燈").orElseThrow();
        bagua = lightTypes.findByActiveTrueOrderBySortOrderAscIdAsc().stream().filter(t -> t.getCategory() == LightCategory.BAGUA).findFirst().orElseThrow();
    }

    private static MemberInput member(String name) {
        return new MemberInput(name, "M", null, null, null, null, "甲子", 1, false, 1, "子", null);
    }

    /** 戶長、第二位，加一位早就個別刪除的。戶長是第二個建的成員，順序跟戶長身分分得出來。 */
    private Household household(String prefix) {
        Household h = service.create(new HouseholdInput("雲林縣", "元長鄉", prefix + "路1號", null, null, null, member(prefix + "一")), admin);
        Member second = service.addMember(h.getId(), member(prefix + "長"), admin);
        Member early = service.addMember(h.getId(), member(prefix + "早"), admin);
        service.setHead(second.getId(), admin);
        service.deleteMember(early.getId(), "往生", null, admin);
        return h;
    }

    private LightOrder light(Household h, int year) {
        List<ItemInput> items = service.detail(h.getId(), null).members().stream()
            .flatMap(m -> List.of(general, bagua).stream().map(t -> new ItemInput(m.id(), t.getId(), ItemAction.ADD, null, null))).toList();
        return orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null, items), admin);
    }

    /** 各種名冊、列印、搜尋裡找得到這一戶的地方。 */
    private Map<String, Boolean> appearances(Household h, String prefix, int year) {
        Integer n = h.getHouseholdNumber();
        Map<String, Boolean> out = new java.util.LinkedHashMap<>();
        out.put("櫃台搜尋姓名", service.search(prefix + "長").stream().map(HouseholdSummary::id).anyMatch(h.getId()::equals));
        out.put("櫃台搜尋戶號", service.search(String.valueOf(n)).stream().map(HouseholdSummary::id).anyMatch(h.getId()::equals));
        out.put("櫃台搜尋地址", !service.search(prefix + "路").isEmpty());
        out.put("戶籍人員", registry.members(0, 200, false, year, prefix).total() > 0);
        out.put("戶籍戶", registry.households(0, 200, false, year, prefix).total() > 0);
        out.put("戶籍戶（有安燈）", registry.households(0, 200, true, year).items().stream().anyMatch(r -> r.id().equals(h.getId())));
        for (FormScope scope : FormScope.values()) {
            out.put("申報單 " + scope, print.applicationForm(scope, year).households().stream().anyMatch(f -> f.householdId().equals(h.getId())));
        }
        out.put("安燈卡", print.cardsByYear(year, null, LightCategory.GENERAL, false).cards().stream().anyMatch(c -> c.name().startsWith(prefix)));
        out.put("本戶安燈卡", !print.cardsByHousehold(h.getId(), year).cards().isEmpty());
        out.put("疏文", print.nameList(year, general.getId(), null).groups().stream().anyMatch(g -> g.householdNumber().equals(n)));
        out.put("文疏", print.wenshuByScope(FormScope.BAGUA, year, null, null).sheets().stream().anyMatch(s -> n.equals(s.householdNumber())));
        out.put("文疏分批", !print.wenshuBatches(FormScope.BAGUA, year).isEmpty());
        out.put("八卦小卡", print.baguaCardsByYear(year).cards().stream().anyMatch(c -> n.equals(c.householdNumber())));
        out.put("頌經名冊", print.chantList(year).sheets().stream().flatMap(s -> s.people().stream()).anyMatch(p -> n.equals(p.householdNumber())));
        for (PrintKind kind : PrintKind.values()) {
            out.put("補印 " + kind, !reprint.units(year, kind, new Filter(Mode.HOUSEHOLD, null, null, List.of(n))).isEmpty());
        }
        out.put("帖子名單", mailing.list(null).stream().anyMatch(v -> h.getId().equals(v.householdId())));
        return out;
    }

    @Test
    void disappearsEverywhereKeepsTheMoneyAndComesBackExactlyAsItWas() {
        int year = 2071;
        Household h = household("刪戶");
        LightOrder order = light(h, year);
        MailingRecipient paused = mailing.create(new MailingInput(h.getHouseholdNumber(), "刪戶太太", null, null, "備註", null, null), admin);
        HouseholdDetail before = service.detail(h.getId(), year);
        MailingView mailBefore = mailing.view(paused.getId());
        long cash = closing.summary(null).systemCash();
        int payments = closing.summary(null).payments().size();
        assertThat(appearances(h, "刪戶", year)).allSatisfy((where, found) -> assertThat(found).as(where).isTrue());

        var preview = service.deletePreview(h.getId());
        assertThat(preview.memberCount()).isEqualTo(2);
        assertThat(preview.years()).containsExactly(new YearActivity(year, 4, 1, order.getTotalDue()));

        service.deleteHousehold(h.getId(), " 重複建檔 ", admin);

        assertThat(appearances(h, "刪戶", year)).allSatisfy((where, found) -> assertThat(found).as(where).isFalse());
        assertThat(mailing.list(h.getId())).isEmpty();
        assertThatThrownBy(() -> service.byNumber(h.getHouseholdNumber())).hasMessageContaining("已刪除");

        // 錢與單據都在，日結列的戶長名字也還在
        assertThat(closing.summary(null).systemCash()).isEqualTo(cash);
        assertThat(closing.summary(null).payments()).hasSize(payments)
            .filteredOn(p -> p.orderId().equals(order.getId())).extracting(PaymentRow::headName).containsExactly("刪戶長");
        assertThat(orders.view(order.getId()).headName()).isEqualTo("刪戶長");
        assertThat(orders.view(order.getId()).items()).hasSize(4);
        assertThat(rebuild.run(false).recordMismatches()).noneMatch(s -> s.contains(":" + year));

        HouseholdDetail deleted = service.detail(h.getId(), year);
        assertThat(deleted.deletedAt()).isNotNull();
        assertThat(deleted.deleteReason()).isEqualTo("重複建檔");
        assertThat(deleted.headName()).isEqualTo("刪戶長");
        assertThat(deleted.members()).isEmpty();
        assertThat(deleted.deletedMembers()).filteredOn(HouseholdDtos.DeletedMemberView::withHousehold).extracting("name").containsExactly("刪戶一", "刪戶長");
        assertThat(registry.deletedHouseholds(0, 10, "刪戶長").items()).singleElement().satisfies(r -> {
            assertThat(r.id()).isEqualTo(h.getId());
            assertThat(r.headName()).isEqualTo("刪戶長");
            assertThat(r.memberCount()).isEqualTo(2);
            assertThat(r.deleteReason()).isEqualTo("重複建檔");
        });
        assertThat(auditLogs.findByTableNameAndRowIdOrderByIdDesc("households", h.getId()).getFirst()).satisfies(a -> {
            assertThat(a.getAction()).isEqualTo("DELETE");
            assertThat(a.getAfterData()).contains("重複建檔");
            assertThat(a.getChangedBy()).isEqualTo(admin.getId());
        });
        assertThat(before.members()).allSatisfy(m -> assertThat(auditLogs.findByTableNameAndRowIdOrderByIdDesc("members", m.id()))
            .first().extracting(AuditLog::getAction).isEqualTo("DELETE"));

        service.restoreHousehold(h.getId(), admin);

        assertThat(service.detail(h.getId(), year)).isEqualTo(before);
        assertThat(mailing.view(paused.getId())).isEqualTo(mailBefore);
        assertThat(appearances(h, "刪戶", year)).allSatisfy((where, found) -> assertThat(found).as(where).isTrue());
        assertThat(registry.deletedHouseholds(0, 10, "刪戶長").total()).isZero();
        assertThat(auditLogs.findByTableNameAndRowIdOrderByIdDesc("households", h.getId()).getFirst().getAction()).isEqualTo("UPDATE");
    }

    /** 年底系統年度已經調成明年，今年還在點的燈照樣要提醒。 */
    @Test
    void previewStillCountsThisCalendarYearAfterTheSystemYearMovesOn() {
        int thisYear = clock.today().getYear();
        int original = config.currentYear();
        Household h = household("跨年");
        light(h, thisYear);
        try {
            config.update(ConfigService.CURRENT_YEAR, String.valueOf(thisYear + 1), admin);
            assertThat(service.deletePreview(h.getId()).years()).extracting(YearActivity::year).containsExactly(thisYear);
        } finally {
            config.update(ConfigService.CURRENT_YEAR, String.valueOf(original), admin);
        }
    }

    @Test
    void pausedMailingStaysPausedAfterRestoring() {
        Household h = household("停寄");
        MailingRecipient r = mailing.create(new MailingInput(h.getHouseholdNumber(), null, null, null, null, false, null), admin);
        service.deleteHousehold(h.getId(), "測試", admin);

        assertThatThrownBy(() -> mailing.setActive(r.getId(), true, admin)).isInstanceOf(ApiException.class).hasMessageContaining("已刪除");
        assertThatThrownBy(() -> mailing.delete(r.getId(), admin)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> mailing.create(new MailingInput(h.getHouseholdNumber(), null, null, null, null, null, null), admin))
            .hasMessageContaining("已刪除");
        assertThat(mailingImport.run("戶號\n" + h.getHouseholdNumber() + "\n", admin, false).issues()).singleElement()
            .satisfies(i -> assertThat(i.detail()).contains("已刪除"));

        service.restoreHousehold(h.getId(), admin);
        assertThat(mailing.list(h.getId())).singleElement().satisfies(v -> assertThat(v.active()).isFalse());
    }

    @Test
    void alreadyPrintedSheetsAreListedForPullingAndABatchStopsPrintingThem() {
        int year = 2072;
        Household h = household("抽單");
        light(h, year);
        BatchView batch = reprint.create(new CreateRequest(year, List.of(PrintKind.CARD), new Filter(Mode.UNPRINTED, null, null, null), Map.of()), admin).getFirst();
        reprint.confirm(batch.id(), admin);

        service.deleteHousehold(h.getId(), "測試", admin);
        assertThat(reprint.forPrint(batch.id(), PrintKind.CARD).records()).isEmpty();
        assertThat(reprint.summary(year, new Filter(null, null, null, null)).withdrawals()).hasSize(4)
            .allSatisfy(w -> assertThat(w.reason()).isEqualTo("整戶已刪除"));

        service.restoreHousehold(h.getId(), admin);
        assertThat(reprint.summary(year, new Filter(null, null, null, null)).withdrawals()).isEmpty();
        assertThat(reprint.forPrint(batch.id(), PrintKind.CARD).records()).hasSize(4);
    }

    @Test
    void nothingCanBeAddedToADeletedHousehold() {
        Household h = household("擋戶");
        Household other = household("別戶");
        LightOrder order = light(h, 2073);
        List<MemberView> people = service.detail(h.getId(), null).members();
        Long outsider = service.detail(other.getId(), null).members().getFirst().id();
        service.deleteHousehold(h.getId(), "測試", admin);

        List<org.assertj.core.api.ThrowableAssert.ThrowingCallable> blocked = List.of(
            () -> service.deleteHousehold(h.getId(), "再刪一次", admin),
            () -> service.deletePreview(h.getId()),
            () -> service.update(h.getId(), new HouseholdInput(null, null, null, null, null, null, null), admin),
            () -> service.addMember(h.getId(), member("新人"), admin),
            () -> service.restoreMember(people.getFirst().id(), admin),
            () -> service.moveMember(outsider, h.getId(), admin),
            () -> light(h, people, 2074),
            () -> orders.correctOrder(order.getId(), new tw.temple.admin.order.OrderDtos.CreateCorrectionRequest(null, null, null, "測試",
                tw.temple.admin.order.Settlement.CASH, List.of(new ItemInput(people.getFirst().id(), general.getId(), ItemAction.REMOVE, null, null))), admin));
        for (var call : blocked) {
            assertThatThrownBy(call).isInstanceOf(ApiException.class).hasMessageContaining("已刪除");
        }
        assertThatThrownBy(() -> service.restoreHousehold(other.getId(), admin)).hasMessageContaining("沒有被刪除");
    }

    private void light(Household h, List<MemberView> people, int year) {
        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(people.getFirst().id(), general.getId(), ItemAction.ADD, null, null))), admin);
    }

    @Test
    void reasonIsRequiredOverTheApi() throws Exception {
        Household h = household("介面");
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"admin\",\"password\":\"admin123\"}")).andReturn().getRequest().getSession(false);
        String url = "/api/households/" + h.getId();

        mvc.perform(delete(url).session(session).contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\" \"}"))
            .andExpect(status().isBadRequest());
        mvc.perform(get(url + "/delete-preview").session(session)).andExpect(jsonPath("$.memberCount").value(2))
            .andExpect(jsonPath("$.years").isEmpty());
        mvc.perform(delete(url).session(session).contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"重複\"}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/registry/deleted-households").param("q", "介面").session(session))
            .andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.items[0].deleteReason").value("重複"));
        mvc.perform(post(url + "/restore").session(session)).andExpect(status().isOk())
            .andExpect(jsonPath("$.deletedAt").isEmpty()).andExpect(jsonPath("$.members.length()").value(2));
    }
}
