package tw.temple.admin.print;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.startsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import tw.temple.admin.TestcontainersConfiguration;

/** 手機用 inline 在新分頁開 PDF；靜態檔的快取標頭（Spring Security 預設對所有回應下 no-store）。 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class PdfDownloadAndCachingTest {

    @Autowired MockMvc mvc;
    @MockitoBean PdfService pdfService;

    private MockHttpSession session;

    @BeforeEach
    void login() throws Exception {
        session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
        when(pdfService.render(eq("/print/labels"), any())).thenReturn(new PdfService.Pdf(new byte[] {'%', 'P', 'D', 'F'}, "帖子標籤 3 張"));
    }

    @Test
    void desktopDownloadIsAnAttachmentNamedAfterThePage() throws Exception {
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").session(session))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Type", "application/pdf"))
            .andExpect(header().string("Content-Disposition", startsWith("attachment;")))
            .andExpect(header().string("Content-Disposition", containsString("filename*=UTF-8''%E5%B8%96%E5%AD%90%E6%A8%99%E7%B1%A4%203%20%E5%BC%B5.pdf")));
    }

    @Test
    void phonesAskForInlineSoTheBrowserShowsThePdfInANewTab() throws Exception {
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").param("inline", "true").session(session))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Type", "application/pdf"))
            .andExpect(header().string("Content-Disposition", startsWith("inline;")))
            .andExpect(header().string("Content-Disposition", containsString(".pdf")));
    }

    @Test
    void androidDownloadInPlaceGetsTheAttachmentAndAReadyCookieForTheSpinner() throws Exception {
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").param("token", "abc123XYZ789").session(session))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Disposition", startsWith("attachment;")))
            .andExpect(header().string("Content-Disposition", containsString("filename*=UTF-8''%E5%B8%96%E5%AD%90%E6%A8%99%E7%B1%A4%203%20%E5%BC%B5.pdf")))
            .andExpect(header().string("Set-Cookie", startsWith("temple_pdf=abc123XYZ789;")))
            .andExpect(header().string("Set-Cookie", containsString("Max-Age=120")));
    }

    @Test
    void aBadTokenIsIgnoredAndSetsNoCookie() throws Exception {
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").param("token", "x;y=1").session(session))
            .andExpect(status().isOk())
            .andExpect(header().doesNotExist("Set-Cookie"));
    }

    @Test
    void aFailedInPlaceDownloadShowsAReadablePageInsteadOfJson() throws Exception {
        when(pdfService.render(eq("/print/cards?year=2027&lightTypeId=1"), any())).thenThrow(tw.temple.admin.common.ApiException.badRequest("沒有可印的卡片<b>"));
        mvc.perform(get("/api/print/pdf").param("path", "/print/cards?year=2027&lightTypeId=1").param("token", "abc123XYZ789").session(session))
            .andExpect(status().isBadRequest())
            .andExpect(header().string("Content-Type", startsWith("text/html")))
            .andExpect(content().string(containsString("沒有可印的卡片&lt;b&gt;")))
            .andExpect(content().string(containsString("返回上一頁")));
        // 沒帶 token（電腦版 fetch）照舊回 JSON 錯誤給前端顯示
        mvc.perform(get("/api/print/pdf").param("path", "/print/cards?year=2027&lightTypeId=1").session(session))
            .andExpect(status().isBadRequest())
            .andExpect(header().string("Content-Type", startsWith("application/json")));
    }

    @Test
    void pdfStillNeedsLogin() throws Exception {
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").param("inline", "true"))
            .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels"))
            .andExpect(status().isUnauthorized())
            .andExpect(header().string("Content-Type", startsWith("application/json")));
    }

    /** review N2：手機放隔夜、登入過期後直接開 PDF 網址，整頁顯示的是回應；要看得懂、能重新登入，不是 JSON。 */
    @Test
    void anExpiredLoginOnAPhoneDownloadShowsAPageWithALoginLink() throws Exception {
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").param("token", "abc123XYZ789"))
            .andExpect(status().isUnauthorized())
            .andExpect(header().string("Content-Type", startsWith("text/html")))
            .andExpect(content().string(containsString("登入已過期")))
            .andExpect(content().string(containsString("<a href=\"/\">重新登入</a>")));
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").param("inline", "true"))
            .andExpect(header().string("Content-Type", startsWith("text/html")));
    }

    /** review G5：iPhone 在新分頁開（inline）轉檔失敗，新分頁要看到錯誤頁，原分頁靠 cookie 知道失敗、不顯示標記按鈕。 */
    @Test
    void aFailedIphoneDownloadShowsAPageAndTellsTheOriginalTabWithACookie() throws Exception {
        when(pdfService.render(eq("/print/labels"), any())).thenThrow(tw.temple.admin.common.ApiException.badRequest("轉檔逾時"));
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").param("inline", "true").param("token", "abc123XYZ789").session(session))
            .andExpect(status().isBadRequest())
            .andExpect(header().string("Content-Type", startsWith("text/html")))
            .andExpect(content().string(containsString("轉檔逾時")))
            .andExpect(header().string("Set-Cookie", startsWith("temple_pdf_failed=abc123XYZ789;")));
        mvc.perform(get("/api/print/pdf").param("path", "/print/labels").param("inline", "true").session(session))
            .andExpect(status().isBadRequest())
            .andExpect(header().string("Content-Type", startsWith("text/html")))
            .andExpect(header().doesNotExist("Set-Cookie"));
    }

    @Test
    void aMissingPathOnAPhoneIsAPageNotJson() throws Exception {
        mvc.perform(get("/api/print/pdf").param("token", "abc123XYZ789").session(session))
            .andExpect(status().isBadRequest())
            .andExpect(header().string("Content-Type", startsWith("text/html")))
            .andExpect(content().string(containsString("缺少要轉成 PDF 的列印頁")));
    }

    @Test
    void hashedAssetsAreCachedForAYear() throws Exception {
        mvc.perform(get("/assets/cache-probe.js"))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "max-age=31536000, public, immutable"))
            .andExpect(header().doesNotExist("Pragma"));
    }

    @Test
    void theKaiFontIsCachedSoPrintPagesDoNotDownloadItEveryTime() throws Exception {
        mvc.perform(get("/fonts/cache-probe.woff2"))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "max-age=2592000, public"));
    }

    @Test
    void missingAssetsAre404NotTheAppPage() throws Exception {
        mvc.perform(get("/assets/no-such-file.js")).andExpect(status().isNotFound());
        mvc.perform(get("/fonts/no-such-font.woff2")).andExpect(status().isNotFound());
    }

    @Test
    void theAppPageIsNeverCachedSoANewVersionIsPickedUp() throws Exception {
        mvc.perform(get("/print/cards"))
            .andExpect(header().string("Cache-Control", containsString("no-store")));
    }

    @Test
    void apiResponsesAreStillNotCached() throws Exception {
        mvc.perform(get("/api/auth/me").session(session))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", containsString("no-store")));
    }
}
