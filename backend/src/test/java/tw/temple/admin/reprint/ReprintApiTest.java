package tw.temple.admin.reprint;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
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
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ReprintApiTest {

    @Autowired MockMvc mvc;
    @Autowired HouseholdService households;
    @Autowired OrderService orders;
    @Autowired LightTypeRepository lightTypes;
    @Autowired UserRepository users;

    @Test
    void createsABatchPerKindPrintsItThroughTheExistingPrintEndpointsAndMarksIt() throws Exception {
        int year = 2096;
        User admin = users.findByUsername("admin").orElseThrow();
        Household h = households.create(new HouseholdInput("雲林縣", "元長鄉", "補印路2號", null, null, null,
            new MemberInput("黃補印", "F", null, null, null, null, "壬午", 9, false, 3, "未", null)), admin);
        Long id = households.detail(h.getId(), null).members().get(0).id();
        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(id, lightTypes.findByName("文昌燈").orElseThrow().getId(), ItemAction.ADD, null, null),
                new ItemInput(id, lightTypes.findByName("制劍鋒").orElseThrow().getId(), ItemAction.ADD, null, null))), admin);
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);

        mvc.perform(get("/api/reprint").param("year", String.valueOf(year)).session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.rocYear").value(year - 1911))
            .andExpect(jsonPath("$.kinds[*].kind", contains("CARD", "BAGUA_CARD", "WENSHU", "NAME_LIST", "CHANT")))
            .andExpect(jsonPath("$.kinds[*].unprinted", contains(2, 1, 1, 2, 2)))
            .andExpect(jsonPath("$.chantSheets[*].title", contains("光明", "文昌", "太歲", "八卦")));
        mvc.perform(get("/api/reprint/units").param("year", String.valueOf(year)).param("kind", "CHANT").session(session))
            .andExpect(jsonPath("$[*].light", contains("文昌", "八卦")));
        mvc.perform(get("/api/reprint").param("mode", "HOUSEHOLD").param("households", "abc").session(session))
            .andExpect(status().isBadRequest());

        String created = mvc.perform(post("/api/reprint/batches").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"year\":" + year + ",\"kinds\":[\"CARD\",\"BAGUA_CARD\",\"WENSHU\",\"NAME_LIST\",\"CHANT\"],\"filter\":{\"mode\":\"UNPRINTED\"}}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(5)))
            .andExpect(jsonPath("$[4].chantFrom").value(1))
            .andReturn().getResponse().getContentAsString();
        List<Integer> ids = JsonPath.read(created, "$[*].id");

        mvc.perform(get("/api/print/cards").param("batch", ids.get(0).toString()).session(session))
            .andExpect(jsonPath("$.cards[*].name", contains("黃補印", "黃補印")));
        mvc.perform(get("/api/print/bagua-cards").param("batch", ids.get(1).toString()).session(session))
            .andExpect(jsonPath("$.cards[*].typeName", contains("制劍鋒")));
        mvc.perform(get("/api/print/wenshu").param("batch", ids.get(2).toString()).session(session))
            .andExpect(jsonPath("$.sheets[*].baguaName", contains("制劍鋒")));
        mvc.perform(get("/api/print/name-list/batch").param("batch", ids.get(3).toString()).session(session))
            .andExpect(jsonPath("$[*].lightTypeName", contains("文昌燈", "八卦轉運斗")));
        mvc.perform(get("/api/print/chant-list").param("batch", ids.get(4).toString()).session(session))
            .andExpect(jsonPath("$.sheets[*].title", contains("文昌", "八卦")))
            .andExpect(jsonPath("$.sheets[0].people[0].number").value(1));
        mvc.perform(get("/api/print/chant-list").param("batch", ids.get(0).toString()).session(session))
            .andExpect(status().isBadRequest());

        mvc.perform(post("/api/reprint/batches/" + ids.get(0) + "/printed").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("PRINTED"))
            .andExpect(jsonPath("$.printedBy").isNotEmpty());
        mvc.perform(post("/api/reprint/batches/" + ids.get(0) + "/undo").session(session))
            .andExpect(jsonPath("$.status").value("UNDONE"));
        mvc.perform(delete("/api/reprint/batches/" + ids.get(1)).session(session)).andExpect(status().isOk());
        mvc.perform(post("/api/reprint/mark-all").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"year\":" + year + ",\"kind\":\"CARD\"}"))
            .andExpect(jsonPath("$.source").value("ALL"))
            .andExpect(jsonPath("$.newCount").value(2));
        mvc.perform(post("/api/reprint/withdrawn").session(session).contentType(MediaType.APPLICATION_JSON).content("{\"itemIds\":[]}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void needsALogin() throws Exception {
        mvc.perform(get("/api/reprint")).andExpect(status().isUnauthorized());
    }
}
