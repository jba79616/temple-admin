package tw.temple.admin.duplicate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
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
import tw.temple.admin.audit.AuditLogRepository;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.duplicate.DuplicateDtos.CheckPerson;
import tw.temple.admin.duplicate.DuplicateDtos.CheckRequest;
import tw.temple.admin.duplicate.DuplicateDtos.Group;
import tw.temple.admin.duplicate.DuplicateDtos.Level;
import tw.temple.admin.duplicate.DuplicateDtos.Person;
import tw.temple.admin.duplicate.DuplicateDtos.Reason;
import tw.temple.admin.duplicate.DuplicateDtos.ReasonKind;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdService;
import tw.temple.admin.household.Member;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.OrderDtos.CreateOrderRequest;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.order.OrderService;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

/** 每個測試用自己的姓名，資料庫是共用的，所以只看自己姓名的那幾組。 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class DuplicateServiceTest {

    @Autowired MockMvc mvc;
    @Autowired DuplicateService service;
    @Autowired HouseholdService households;
    @Autowired OrderService orders;
    @Autowired LightTypeRepository lightTypes;
    @Autowired ConfigService config;
    @Autowired AuditLogRepository auditLogs;
    @Autowired UserRepository users;

    private User admin;

    @BeforeEach
    void setUp() {
        admin = users.findByUsername("admin").orElseThrow();
    }

    private static MemberInput born(String name, String ganzhi, Integer month, Integer day) {
        return new MemberInput(name, "M", null, null, null, null, ganzhi, month, false, day, null, null);
    }

    private static MemberInput unborn(String name) {
        return born(name, null, null, null);
    }

    private Household household(String address, MemberInput head) {
        return households.create(new HouseholdInput("臺中市", "北區", address, null, null, null, head), admin);
    }

    private Long headOf(Household h) {
        return households.detail(h.getId(), null).members().getFirst().id();
    }

    private List<Group> groupsOf(String... names) {
        List<String> wanted = List.of(names);
        return service.groups().stream().filter(g -> g.people().stream().anyMatch(p -> wanted.contains(p.name()))).toList();
    }

    @Test
    void sameNameAndBirthAcrossHouseholdsIsLikelyAndIgnoresBlanksWidthAndHour() {
        Household a = household("甲路1號", new MemberInput("重Ａ一", "M", null, null, null, null, "甲子", 1, false, 1, "子", null));
        Household b = household("乙路2號", new MemberInput("重　A 一", "M", null, null, null, null, "甲子", 1, false, 1, "丑", null));
        household("丙路3號", new MemberInput("重A一", "M", null, null, null, null, "甲子", 1, true, 1, "子", null));

        assertThat(groupsOf("重Ａ一")).singleElement().satisfies(g -> {
            assertThat(g.level()).isEqualTo(Level.LIKELY);
            assertThat(g.people()).extracting(Person::householdNumber).containsExactly(a.getHouseholdNumber(), b.getHouseholdNumber());
            assertThat(g.people().getFirst().headName()).isEqualTo("重Ａ一");
            assertThat(g.reasons()).containsExactly(new Reason(ReasonKind.BIRTH, List.of(headOf(a), headOf(b))));
        });
    }

    @Test
    void sameNameAndAddressIsPossibleEvenWithoutBirthAndInsideOneHousehold() {
        household("學士路１０－１號", unborn("重二"));
        households.create(new HouseholdInput(null, null, "404 台中市 北區 學士路10之1號", null, null, null, unborn("重二")), admin);
        assertThat(groupsOf("重二")).singleElement().satisfies(g -> {
            assertThat(g.level()).isEqualTo(Level.POSSIBLE);
            assertThat(g.reasons()).extracting(Reason::kind).containsExactly(ReasonKind.ADDRESS);
        });

        Household same = household("同戶路1號", unborn("重三"));
        households.addMember(same.getId(), born("重三", "乙丑", 2, 2), admin);
        assertThat(groupsOf("重三")).singleElement().satisfies(g -> assertThat(g.people()).hasSize(2));
    }

    @Test
    void sameNameAloneIsNotListed() {
        household("一路1號", unborn("重四"));
        household("二路2號", unborn("重四"));
        household("三路3號", born("重四", "甲子", 1, null));
        household("四路4號", born("重四", "甲子", 1, null));
        household("五路5號", born("重四", "丙寅", 3, 3));
        // 只有縣市鄉鎮、沒有門牌不算同地址
        household(null, unborn("重五"));
        household(" ", unborn("重五"));
        assertThat(groupsOf("重四", "重五")).isEmpty();
    }

    @Test
    void deletedPeopleAreNotListedAndComeBackWhenRestored() {
        household("六路1號", born("重六", "甲子", 1, 1));
        Household b = household("六路2號", born("重六", "甲子", 1, 1));
        Long id = headOf(b);
        households.deleteMember(id, "重複建檔", null, admin);
        assertThat(groupsOf("重六")).isEmpty();
        households.restoreMember(id, admin);
        assertThat(groupsOf("重六")).hasSize(1);
        households.deleteHousehold(b.getId(), "重複建檔", admin);
        assertThat(groupsOf("重六")).isEmpty();
    }

    @Test
    void dismissedGroupStaysHiddenUntilSomeoneInItChanges() {
        Household a = household("七路1號", born("重七", "甲子", 1, 1));
        Household b = household("七路2號", born("重七", "甲子", 1, 1));
        String key = groupsOf("重七").getFirst().key();
        List<Long> ids = service.dismiss(key, admin);
        assertThat(ids).containsExactly(headOf(a), headOf(b));
        assertThat(groupsOf("重七")).isEmpty();
        assertThatThrownBy(() -> service.dismiss(key, admin)).isInstanceOf(ApiException.class).hasMessageContaining("重新整理");

        // 成員改了資料
        households.updateMember(headOf(b), new MemberInput("重七", "M", null, null, null, "0912345678", "甲子", 1, false, 1, null, null), admin);
        assertThat(groupsOf("重七")).hasSize(1);
        assertThatThrownBy(() -> service.dismiss(key, admin)).hasMessageContaining("重新整理");
        service.dismiss(groupsOf("重七").getFirst().key(), admin);
        assertThat(groupsOf("重七")).isEmpty();

        // 沿用的戶地址改了也算
        households.update(a.getId(), new HouseholdInput("臺中市", "北區", "七路99號", null, null, null, null), admin);
        assertThat(groupsOf("重七")).hasSize(1);

        // 按錯復原
        List<Long> again = service.dismiss(groupsOf("重七").getFirst().key(), admin);
        service.undoDismiss(again, admin);
        assertThat(groupsOf("重七")).hasSize(1);
        assertThat(auditLogs.findAll()).filteredOn(l -> l.getTableName().equals("duplicate_dismissals")).extracting("action")
            .contains("INSERT", "UPDATE", "DELETE");
    }

    @Test
    void aNewPersonReopensTheGroupButDeletingOneDoesNot() {
        household("八路1號", born("重八", "甲子", 1, 1));
        household("八路2號", born("重八", "甲子", 1, 1));
        Household c = household("八路3號", born("重八", "甲子", 1, 1));
        service.dismiss(groupsOf("重八").getFirst().key(), admin);
        households.deleteMember(headOf(c), "測試", null, admin);
        assertThat(groupsOf("重八")).isEmpty();
        household("八路4號", born("重八", "甲子", 1, 1));
        assertThat(groupsOf("重八")).singleElement().satisfies(g -> assertThat(g.people()).hasSize(3));
    }

    /** 甲乙同生辰、乙丙同地址：併成一組，各自寫清楚是誰跟誰。 */
    @Test
    void chainedMatchesBecomeOneGroupWithSeparateReasons() {
        Long a = headOf(household("九路1號", born("重九", "甲子", 1, 1)));
        Long b = headOf(household("九路2號", born("重九", "甲子", 1, 1)));
        Long c = headOf(household("九路２號", unborn("重九")));
        assertThat(groupsOf("重九")).singleElement().satisfies(g -> {
            assertThat(g.level()).isEqualTo(Level.LIKELY);
            assertThat(g.reasons()).containsExactly(new Reason(ReasonKind.BIRTH, List.of(a, b)), new Reason(ReasonKind.ADDRESS, List.of(b, c)));
        });
    }

    @Test
    void showsThisYearsLanterns() {
        Household a = household("十路1號", born("重十", "甲子", 1, 1));
        household("十路2號", born("重十", "甲子", 1, 1));
        int year = config.currentYear();
        orders.createCounter(new CreateOrderRequest(year, a.getId(), null, null, null,
            List.of(new ItemInput(headOf(a), lightTypes.findByName("光明燈").orElseThrow().getId(), ItemAction.ADD, null, null))), admin);
        List<Person> people = groupsOf("重十").getFirst().people();
        assertThat(people.get(0).lanterns().getFirst()).isEqualTo(new DuplicateDtos.YearLanterns(year, List.of("光明")));
        assertThat(people.get(1).lanterns().getFirst().lanterns()).isEmpty();
    }

    private static CheckPerson person(String name, String ganzhi, Integer month, Integer day) {
        return new CheckPerson(name, ganzhi, month, false, day);
    }

    @Test
    void checkBeforeSavingFindsSameNameAndBirthButNotOneself() {
        Household a = household("查路1號", born("查一", "甲子", 1, 1));
        CheckPerson same = person(" 查 一 ", "甲子", 1, 1);
        assertThat(service.check(new CheckRequest(null, List.of(person("別人", "甲子", 1, 1), same)))).singleElement().satisfies(m -> {
            assertThat(m.name()).isEqualTo("查 一");
            assertThat(m.people()).extracting(Person::householdNumber).containsExactly(a.getHouseholdNumber());
        });
        assertThat(service.check(new CheckRequest(null, List.of(person("查一", "甲子", 1, null), person("查一", "甲子", 1, 2))))).isEmpty();
        assertThat(service.check(new CheckRequest(headOf(a), List.of(same)))).isEmpty();

        // 不擋存檔；標過「不是重複」、姓名生辰沒動的不再提醒，改成跟別人相同還是會
        Member b = households.addMember(household("查路2號", unborn("查二")).getId(), born("查一", "甲子", 1, 1), admin);
        CheckRequest editB = new CheckRequest(b.getId(), List.of(same));
        assertThat(service.check(editB)).hasSize(1);
        service.dismiss(groupsOf("查一").getFirst().key(), admin);
        assertThat(service.check(editB)).isEmpty();
        assertThat(service.check(new CheckRequest(null, List.of(same)))).singleElement().satisfies(m -> assertThat(m.people()).hasSize(2));
    }

    @Test
    void worksOverTheApi() throws Exception {
        household("介路1號", born("介一", "甲子", 1, 1));
        household("介路2號", born("介一", "甲子", 1, 1));
        mvc.perform(get("/api/duplicates")).andExpect(status().isUnauthorized());
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"admin\",\"password\":\"admin123\"}")).andReturn().getRequest().getSession(false);
        String mine = "$[?(@.people[0].name == '介一')]";
        mvc.perform(get("/api/duplicates").session(session)).andExpect(jsonPath(mine + ".level").value("LIKELY"));
        mvc.perform(post("/api/duplicates/check").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"people\":[{\"name\":\"介一\",\"birthGanzhi\":\"甲子\",\"birthMonth\":1,\"birthDay\":1}]}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].people.length()").value(2));
        String key = groupsOf("介一").getFirst().key();
        String ids = mvc.perform(post("/api/duplicates/dismiss").session(session).contentType(MediaType.APPLICATION_JSON)
            .content("{\"key\":\"" + key + "\"}")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        mvc.perform(get("/api/duplicates").session(session)).andExpect(jsonPath(mine).isEmpty());
        mvc.perform(post("/api/duplicates/dismiss").session(session).contentType(MediaType.APPLICATION_JSON)
            .content("{\"key\":\"" + key + "\"}")).andExpect(status().isConflict());
        mvc.perform(post("/api/duplicates/undo-dismiss").session(session).contentType(MediaType.APPLICATION_JSON)
            .content("{\"memberIds\":" + ids + "}")).andExpect(status().isOk());
        mvc.perform(get("/api/duplicates").session(session)).andExpect(jsonPath(mine).isNotEmpty());
    }
}
