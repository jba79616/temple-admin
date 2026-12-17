package tw.temple.admin.household;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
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
import tw.temple.admin.audit.AuditLogRepository;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.light.LightType;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.order.AnnualLightRecordRepository;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.OrderDtos.CreateOrderRequest;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.order.OrderService;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

/**
 * 戶頁「照去年」的資料來源：GET /api/households/{id}/last-year 回這戶在籍成員去年的燈。
 * 已刪除的成員不列、今年才移進來的成員去年在原戶安的照列、去年取消的不列；只讀，不寫稽核也不動狀態表。
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class HouseholdLastYearApiTest {

    @Autowired MockMvc mvc;
    @Autowired HouseholdService households;
    @Autowired OrderService orders;
    @Autowired LightTypeRepository lightTypes;
    @Autowired AnnualLightRecordRepository records;
    @Autowired AuditLogRepository auditLogs;
    @Autowired UserRepository users;
    @Autowired ConfigService config;

    User admin;
    MockHttpSession session;

    @BeforeEach
    void setUp() throws Exception {
        admin = users.findByUsername("admin").orElseThrow();
        session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
            .andExpect(status().isOk()).andReturn().getRequest().getSession(false);
    }

    private static MemberInput member(String name) {
        return new MemberInput(name, "F", null, null, null, null, null, null, null, null, null, null);
    }

    private Long type(String name) {
        return lightTypes.findByName(name).map(LightType::getId).orElseThrow();
    }

    private void order(int year, Long householdId, Object... memberAndType) {
        List<ItemInput> items = new java.util.ArrayList<>();
        for (int i = 0; i < memberAndType.length; i += 2) {
            items.add(new ItemInput((Long) memberAndType[i], (Long) memberAndType[i + 1], ItemAction.ADD, null, null));
        }
        orders.createCounter(new CreateOrderRequest(year, householdId, null, null, null, items), admin);
    }

    private List<Map<String, Object>> lastYear(Long householdId, int expectedYear) throws Exception {
        String body = mvc.perform(get("/api/households/" + householdId + "/last-year").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.year").value(expectedYear))
            .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.records");
    }

    private static List<String> keys(List<Map<String, Object>> list) {
        return list.stream().map(r -> ((Number) r.get("memberId")).longValue() + ":" + ((Number) r.get("lightTypeId")).longValue()).toList();
    }

    @Test
    void returnsLastYearsLampsOfCurrentMembersOnly() throws Exception {
        int year = config.currentYear();
        Long guangming = type("光明燈"), wenchang = type("文昌燈"), taisui = type("太歲燈"), bagua = type("補財庫");

        Household h = households.create(new HouseholdInput(null, null, null, null, null, null, member("續安甲")), admin);
        Long a = households.detail(h.getId(), null).members().get(0).id();
        Long b = households.addMember(h.getId(), member("續安乙"), admin).getId();
        Long gone = households.addMember(h.getId(), member("續安已刪"), admin).getId();
        Household other = households.create(new HouseholdInput(null, null, null, null, null, null, member("續安別戶")), admin);
        Long movedIn = households.addMember(other.getId(), member("續安移入"), admin).getId();

        order(year - 1, h.getId(), a, guangming, a, taisui, b, wenchang, b, bagua, gone, guangming);
        order(year - 1, other.getId(), movedIn, wenchang);
        order(year - 2, h.getId(), a, wenchang);
        order(year, h.getId(), a, guangming);
        // 去年開單後又取消的不算
        orders.createCounter(new CreateOrderRequest(year - 1, h.getId(), null, null, null,
            List.of(new ItemInput(b, wenchang, ItemAction.REMOVE, null, null))), admin);
        households.deleteMember(gone, "搬走", null, admin);
        households.moveMember(movedIn, h.getId(), admin);

        long auditBefore = auditLogs.count();
        long recordsBefore = records.count();
        List<Map<String, Object>> list = lastYear(h.getId(), year - 1);

        assertThat(keys(list)).containsExactlyInAnyOrder(a + ":" + guangming, a + ":" + taisui, b + ":" + bagua, movedIn + ":" + wenchang);
        assertThat(list).allSatisfy(r -> assertThat(((Number) r.get("unitPrice")).intValue()).isPositive());
        assertThat(auditLogs.count()).isEqualTo(auditBefore);
        assertThat(records.count()).isEqualTo(recordsBefore);
        // 今年的紀錄沒被動到
        assertThat(households.detail(h.getId(), null).records()).extracting(r -> r.memberId() + ":" + r.lightTypeId())
            .containsExactly(a + ":" + guangming);
        // 原戶已經沒有這位成員，去年那盞不再列在原戶
        assertThat(lastYear(other.getId(), year - 1)).isEmpty();
    }

    @Test
    void householdWithoutLastYearRecordsGetsAnEmptyList() throws Exception {
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput(null, null, null, null, null, null, member("續安新戶")), admin);
        Long a = households.detail(h.getId(), null).members().get(0).id();
        order(year, h.getId(), a, type("光明燈"));
        order(year - 2, h.getId(), a, type("文昌燈"));

        assertThat(lastYear(h.getId(), year - 1)).isEmpty();
    }

    @Test
    void yearParameterPicksTheYearBeforeIt() throws Exception {
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput(null, null, null, null, null, null, member("續安指定年")), admin);
        Long a = households.detail(h.getId(), null).members().get(0).id();
        Long wenchang = type("文昌燈");
        order(year - 2, h.getId(), a, wenchang);

        String body = mvc.perform(get("/api/households/" + h.getId() + "/last-year?year=" + (year - 1)).session(session))
            .andExpect(status().isOk()).andExpect(jsonPath("$.year").value(year - 2))
            .andReturn().getResponse().getContentAsString();
        assertThat(keys(JsonPath.read(body, "$.records"))).containsExactly(a + ":" + wenchang);
    }

    @Test
    void needsLoginAndAnExistingHousehold() throws Exception {
        mvc.perform(get("/api/households/1/last-year")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/households/987654321/last-year").session(session)).andExpect(status().isNotFound());
    }
}
