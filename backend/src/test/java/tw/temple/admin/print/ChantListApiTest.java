package tw.temple.admin.print;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import tw.temple.admin.TestcontainersConfiguration;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdService;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.OrderDtos.CreateOrderRequest;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.order.OrderService;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ChantListApiTest {

    @Autowired MockMvc mvc;
    @Autowired HouseholdService households;
    @Autowired OrderService orders;
    @Autowired LightTypeRepository lightTypes;
    @Autowired UserRepository users;
    @Autowired ConfigService config;

    @Test
    void returnsTheFourSheetsWithTheRawBirthAndWhetherItIsIncomplete() throws Exception {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput("雲林縣", "元長鄉", "頌經路9號", null, null, null,
            new MemberInput("龔頌經", "F", null, null, null, null, "壬午", 9, false, null, "未", null)), admin);
        Long id = households.detail(h.getId(), null).members().get(0).id();
        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(id, lightTypes.findByName("文昌燈").orElseThrow().getId(), ItemAction.ADD, null, null))), admin);
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);

        String person = "$.sheets[1].people[?(@.name == '龔頌經')]";
        mvc.perform(get("/api/print/chant-list").param("year", String.valueOf(year)).session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.sheets[*].title", contains("光明", "文昌", "太歲", "八卦")))
            .andExpect(jsonPath("$.sheets[*].name", contains("光明燈", "文昌燈", "太歲燈", "八卦轉運斗")))
            .andExpect(jsonPath("$.sheets[3].key").value("BAGUA"))
            .andExpect(jsonPath(person + ".householdNumber", hasItem(h.getHouseholdNumber())))
            .andExpect(jsonPath(person + ".gender", hasItem("F")))
            .andExpect(jsonPath(person + ".ganzhi", hasItem("壬午")))
            .andExpect(jsonPath(person + ".month", hasItem(9)))
            .andExpect(jsonPath(person + ".day", hasItem((Object) null)))
            .andExpect(jsonPath(person + ".hour", hasItem("未")))
            .andExpect(jsonPath(person + ".leap", hasItem(false)))
            .andExpect(jsonPath(person + ".birthIncomplete", hasItem(true)));
    }

    @Test
    void needsALogin() throws Exception {
        mvc.perform(get("/api/print/chant-list")).andExpect(status().isUnauthorized());
    }
}
