package tw.temple.admin.household;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import tw.temple.admin.TestcontainersConfiguration;

/** 經 JSON 建一整戶（戶長＋其他成員一次存檔），再用地址片段從櫃台搜尋與戶籍清單找回來。 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class HouseholdSearchApiTest {

    @Autowired MockMvc mvc;

    @Test
    void createsAWholeHouseholdAndFindsItByAddress() throws Exception {
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
            .andExpect(status().isOk()).andReturn().getRequest().getSession(false);

        String created = mvc.perform(post("/api/households").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"city":"雲林縣","district":"元長鄉","address":"API村新庄188號",
                     "head":{"name":"API戶長","gender":"M","birthHourBranch":"子"},
                     "others":[{"name":"API妻","gender":"F","birthGanzhi":"甲子"},
                               {"name":"API子","gender":"M","city":"台北市","district":"大同區","address":"API街1號"}]}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.members[*].name", contains("API戶長", "API妻", "API子")))
            .andExpect(jsonPath("$.members[*].head", contains(true, false, false)))
            .andReturn().getResponse().getContentAsString();
        Number householdNumber = JsonPath.read(created, "$.householdNumber");

        mvc.perform(post("/api/households").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"head\":{\"name\":\"API空白\"},\"others\":[{\"name\":\" \"}]}"))
            .andExpect(status().isBadRequest());

        mvc.perform(get("/api/households").param("q", "新庄188").session(session))
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].householdNumber").value(householdNumber))
            .andExpect(jsonPath("$[0].address").value("API村新庄188號"))
            .andExpect(jsonPath("$[0].memberCount").value(3));
        mvc.perform(get("/api/households").param("q", "臺北市大同區API").session(session))
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].matchNote").value("成員 API子住 台北市大同區API街1號"));

        mvc.perform(get("/api/registry/members").param("q", "API村").param("size", "2").session(session))
            .andExpect(jsonPath("$.total").value(2))
            .andExpect(jsonPath("$.items[*].name", contains("API戶長", "API妻")));
        mvc.perform(get("/api/registry/households").param("q", "API街").session(session))
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.items[0].members", hasSize(3)));
    }
}
