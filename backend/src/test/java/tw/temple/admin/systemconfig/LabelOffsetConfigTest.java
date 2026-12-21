package tw.temple.admin.systemconfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tw.temple.admin.TestcontainersConfiguration;
import tw.temple.admin.user.Role;
import tw.temple.admin.user.UserRepository;
import tw.temple.admin.user.UserService;

/** 帖子標籤位移（V10）與邊緣安全距離（V14）：預設值、ADMIN 讀寫與檢查、STAFF 只能讀（跟設定頁其他設定同一條規則）。 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class LabelOffsetConfigTest {

    @Autowired MockMvc mvc;
    @Autowired SystemConfigRepository configs;
    @Autowired UserService userService;
    @Autowired UserRepository users;

    private MockHttpSession admin;

    @BeforeEach
    void login() throws Exception {
        admin = login("admin", "admin123");
    }

    @AfterEach
    void reset() throws Exception {
        for (String key : new String[] {ConfigService.LABEL_OFFSET_Y, ConfigService.LABEL_OFFSET_X}) {
            save(admin, key, "0").andExpect(status().isOk());
        }
        save(admin, ConfigService.LABEL_EDGE_MARGIN, "7").andExpect(status().isOk());
    }

    private MockHttpSession login(String username, String password) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
    }

    private ResultActions save(MockHttpSession session, String key, String value) throws Exception {
        return mvc.perform(put("/api/configs/" + key).session(session).contentType(MediaType.APPLICATION_JSON)
            .content("{\"value\":\"%s\"}".formatted(value)));
    }

    private String stored(String key) {
        return configs.findById(key).orElseThrow().getValue();
    }

    @Test
    void migrationAddsBothOffsetsAtZeroAndTheyAreListedWithTheOtherSettings() throws Exception {
        assertThat(stored(ConfigService.LABEL_OFFSET_Y)).isEqualTo("0");
        assertThat(stored(ConfigService.LABEL_OFFSET_X)).isEqualTo("0");
        mvc.perform(get("/api/configs").session(admin))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.key == 'label_offset_y')].value").value("0"))
            .andExpect(jsonPath("$[?(@.key == 'label_offset_y')].description").value(hasItem(containsString("正數往下"))))
            .andExpect(jsonPath("$[?(@.key == 'label_offset_x')].description").value(hasItem(containsString("正數往右"))));
    }

    @ParameterizedTest
    @CsvSource({"3,3", "+3.0,3", "-2.5,-2.5", "0.5,0.5", "10,10", "-10.0,-10", "-0,0", "' 1.5 ',1.5", "0.1,0.1"})
    void adminSavesOffsetsInTheirShortestForm(String typed, String saved) throws Exception {
        save(admin, ConfigService.LABEL_OFFSET_Y, typed).andExpect(status().isOk()).andExpect(jsonPath("$.value").value(saved));
        assertThat(stored(ConfigService.LABEL_OFFSET_Y)).isEqualTo(saved);
        save(admin, ConfigService.LABEL_OFFSET_X, typed).andExpect(status().isOk()).andExpect(jsonPath("$.value").value(saved));
        assertThat(stored(ConfigService.LABEL_OFFSET_X)).isEqualTo(saved);
    }

    @ParameterizedTest
    @ValueSource(strings = {"10.5", "-10.1", "11", "abc", "3mm", "0.25", "1e3", " "})
    void offsetsOutsideTenMillimetresOrFinerThanATenthAreRejected(String typed) throws Exception {
        save(admin, ConfigService.LABEL_OFFSET_Y, "2").andExpect(status().isOk());
        save(admin, ConfigService.LABEL_OFFSET_Y, typed).andExpect(status().isBadRequest());
        assertThat(stored(ConfigService.LABEL_OFFSET_Y)).isEqualTo("2");
    }

    @Test
    void migrationAddsTheEdgeMarginAtSevenMillimetres() throws Exception {
        assertThat(stored(ConfigService.LABEL_EDGE_MARGIN)).isEqualTo("7");
        mvc.perform(get("/api/configs").session(admin))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.key == 'label_edge_margin')].value").value(hasItem("7")))
            .andExpect(jsonPath("$[?(@.key == 'label_edge_margin')].description").value(hasItem(containsString("離紙邊"))));
    }

    @ParameterizedTest
    @CsvSource({"7,7", "6.5,6.5", "7.0,7", "0,0", "10,10", "' 8 ',8", "+5,5"})
    void adminSavesTheEdgeMarginInItsShortestForm(String typed, String saved) throws Exception {
        save(admin, ConfigService.LABEL_EDGE_MARGIN, typed).andExpect(status().isOk()).andExpect(jsonPath("$.value").value(saved));
        assertThat(stored(ConfigService.LABEL_EDGE_MARGIN)).isEqualTo(saved);
    }

    @ParameterizedTest
    @ValueSource(strings = {"-0.5", "-1", "10.5", "11", "abc", "7mm", "6.25", " "})
    void edgeMarginsBelowZeroAboveTenOrFinerThanATenthAreRejected(String typed) throws Exception {
        save(admin, ConfigService.LABEL_EDGE_MARGIN, "6").andExpect(status().isOk());
        save(admin, ConfigService.LABEL_EDGE_MARGIN, typed).andExpect(status().isBadRequest());
        assertThat(stored(ConfigService.LABEL_EDGE_MARGIN)).isEqualTo("6");
    }

    @Test
    void staffCannotChangeTheEdgeMargin() throws Exception {
        if (users.findByUsername("staff-offset").isEmpty()) {
            userService.create("staff-offset", "staff123", "志工位移", Role.STAFF);
        }
        MockHttpSession staff = login("staff-offset", "staff123");
        save(staff, ConfigService.LABEL_EDGE_MARGIN, "5").andExpect(status().isForbidden());
        assertThat(stored(ConfigService.LABEL_EDGE_MARGIN)).isEqualTo("7");
    }

    @Test
    void staffCanReadTheOffsetsButOnlyAdminCanChangeThem() throws Exception {
        if (users.findByUsername("staff-offset").isEmpty()) {
            userService.create("staff-offset", "staff123", "志工位移", Role.STAFF);
        }
        MockHttpSession staff = login("staff-offset", "staff123");
        save(admin, ConfigService.LABEL_OFFSET_X, "-2").andExpect(status().isOk());

        mvc.perform(get("/api/configs").session(staff))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.key == 'label_offset_x')].value").value("-2"));
        save(staff, ConfigService.LABEL_OFFSET_X, "3").andExpect(status().isForbidden());
        save(staff, ConfigService.LABEL_OFFSET_Y, "3").andExpect(status().isForbidden());
        assertThat(stored(ConfigService.LABEL_OFFSET_X)).isEqualTo("-2");
        assertThat(stored(ConfigService.LABEL_OFFSET_Y)).isEqualTo("0");
    }
}
