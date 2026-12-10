package tw.temple.admin.household;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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

/** 戶的斗首欄位經 JSON 存取：建立時不帶也可以，改戶時帶了就存，空白存成 null（申報單用戶長）。 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class HouseholdDouHeadApiTest {

    @Autowired MockMvc mvc;

    @Test
    void savesAndClearsTheDouHeadThroughTheApi() throws Exception {
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
            .andExpect(status().isOk()).andReturn().getRequest().getSession(false);

        String created = mvc.perform(post("/api/households").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"city\":\"雲林縣\",\"district\":\"元長鄉\",\"address\":\"客厝村2號\",\"head\":{\"name\":\"林斗首測\",\"gender\":\"M\"}}"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        Number id = JsonPath.read(created, "$.id");

        mvc.perform(get("/api/households/" + id).session(session))
            .andExpect(jsonPath("$.douHeadName").value(nullValue()));

        mvc.perform(put("/api/households/" + id).session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"city\":\"雲林縣\",\"district\":\"元長鄉\",\"address\":\"客厝村2號\",\"douHeadName\":\"黃蔡淑娟\"}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/households/" + id).session(session))
            .andExpect(jsonPath("$.douHeadName").value("黃蔡淑娟"))
            .andExpect(jsonPath("$.address").value("客厝村2號"));

        mvc.perform(put("/api/households/" + id).session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"city\":\"雲林縣\",\"district\":\"元長鄉\",\"address\":\"客厝村2號\",\"douHeadName\":\"\"}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/households/" + id).session(session))
            .andExpect(jsonPath("$.douHeadName").value(nullValue()));
    }
}
