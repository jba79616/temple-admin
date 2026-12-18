package tw.temple.admin.print;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.HtmlUtils;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.light.LightCategory;
import tw.temple.admin.print.PrintService.ApplicationForm;
import tw.temple.admin.print.PrintService.BaguaCards;
import tw.temple.admin.print.PrintService.Cards;
import tw.temple.admin.print.PrintService.ChantList;
import tw.temple.admin.print.PrintService.FormScope;
import tw.temple.admin.print.PrintService.NameList;
import tw.temple.admin.print.PrintService.PrintedCard;
import tw.temple.admin.print.PrintService.Wenshu;
import tw.temple.admin.print.PrintService.WenshuBatch;
import tw.temple.admin.reprint.PrintKind;
import tw.temple.admin.reprint.ReprintService;
import tw.temple.admin.reprint.ReprintService.BatchPrint;
import tw.temple.admin.user.CurrentUser;

@RestController
@RequestMapping("/api/print")
public class PrintController {

    private final PrintService service;
    private final PdfService pdfService;
    private final CurrentUser currentUser;
    private final ReprintService reprint;

    public PrintController(PrintService service, PdfService pdfService, CurrentUser currentUser, ReprintService reprint) {
        this.service = service;
        this.pdfService = pdfService;
        this.currentUser = currentUser;
        this.reprint = reprint;
    }

    /** 補印頁產生的一批疏文：一般燈一種一份、八卦斗一份，只列這批的人。 */
    @GetMapping("/name-list/batch")
    public List<NameList> nameListBatch(@RequestParam long batch) {
        BatchPrint b = reprint.forPrint(batch, PrintKind.NAME_LIST);
        return service.nameListsOf(b.year(), b.records());
    }

    @GetMapping("/name-list")
    public NameList nameList(@RequestParam(required = false) Integer year, @RequestParam(required = false) Long lightTypeId,
                             @RequestParam(required = false) LightCategory category) {
        return service.nameList(year, lightTypeId, category);
    }

    public record MarkPrintedRequest(List<PrintedCard> cards) {
    }

    @GetMapping("/cards")
    public Cards cards(@RequestParam(required = false) Integer year, @RequestParam(required = false) Long lightTypeId,
                       @RequestParam(required = false) LightCategory category, @RequestParam(required = false) Long orderId,
                       @RequestParam(required = false) Long householdId, @RequestParam(defaultValue = "false") boolean unprinted,
                       @RequestParam(required = false) Long batch) {
        if (batch != null) {
            BatchPrint b = reprint.forPrint(batch, PrintKind.CARD);
            return service.cardsOf(b.year(), b.records(), b.excluded());
        }
        if (orderId != null) {
            return service.cardsByOrder(orderId);
        }
        if (householdId != null) {
            return service.cardsByHousehold(householdId, year);
        }
        return service.cardsByYear(year, lightTypeId, category, unprinted);
    }

    /** 八卦小卡：整年、單戶（householdId）、單張單據（orderId）或補印的一批（batch），一位成員安的一項八卦斗一張。 */
    @GetMapping("/bagua-cards")
    public BaguaCards baguaCards(@RequestParam(required = false) Integer year, @RequestParam(required = false) Long orderId,
                                 @RequestParam(required = false) Long householdId, @RequestParam(required = false) Long batch) {
        if (batch != null) {
            BatchPrint b = reprint.forPrint(batch, PrintKind.BAGUA_CARD);
            return service.baguaCardsOf(b.year(), b.records(), b.excluded());
        }
        if (orderId != null) {
            return service.baguaCardsByOrder(orderId);
        }
        if (householdId != null) {
            return service.baguaCardsByHousehold(householdId, year);
        }
        return service.baguaCardsByYear(year);
    }

    /** 頌經名冊：該年光明、文昌、太歲、八卦各一張，錄頌經時照著念；batch 是補印的一批，序號接續原名冊。 */
    @GetMapping("/chant-list")
    public ChantList chantList(@RequestParam(required = false) Integer year, @RequestParam(required = false) Long batch) {
        if (batch != null) {
            BatchPrint b = reprint.forPrint(batch, PrintKind.CHANT);
            return service.chantListOf(b.year(), b.records(), b.numbers());
        }
        return service.chantList(year);
    }

    @PostMapping("/cards/printed")
    public Map<String, Integer> markCardsPrinted(@RequestBody MarkPrintedRequest req) {
        return Map.of("marked", service.markCardsPrinted(req.cards(), currentUser.get().getId()));
    }

    @GetMapping("/application-form")
    public ApplicationForm applicationForm(@RequestParam(defaultValue = "LIT") FormScope scope,
                                           @RequestParam(required = false) Integer year,
                                           @RequestParam(name = "from", required = false) Integer fromNumber,
                                           @RequestParam(name = "to", required = false) Integer toNumber) {
        return service.applicationForm(scope, year, fromNumber, toNumber);
    }

    @GetMapping("/wenshu")
    public Wenshu wenshu(@RequestParam(required = false) FormScope scope, @RequestParam(required = false) Integer year,
                         @RequestParam(required = false) Long householdId,
                         @RequestParam(name = "from", required = false) Integer fromNumber,
                         @RequestParam(name = "to", required = false) Integer toNumber,
                         @RequestParam(required = false) Long batch) {
        if (batch != null) {
            BatchPrint b = reprint.forPrint(batch, PrintKind.WENSHU);
            return service.wenshuOf(b.year(), b.records());
        }
        if (scope != null) {
            return service.wenshuByScope(scope, year, fromNumber, toNumber);
        }
        if (householdId != null) {
            return service.wenshu(householdId, year);
        }
        throw ApiException.badRequest("請指定列印範圍或戶");
    }

    @GetMapping("/wenshu/batches")
    public List<WenshuBatch> wenshuBatches(@RequestParam FormScope scope, @RequestParam(required = false) Integer year) {
        return service.wenshuBatches(scope, year);
    }

    /** 手機下載時前端帶一個隨機 token；PDF 好了就用同名 cookie 通知頁面收起「正在產生」，失敗用 FAILED_COOKIE。 */
    static final String READY_COOKIE = "temple_pdf";
    static final String FAILED_COOKIE = "temple_pdf_failed";
    private static final java.util.regex.Pattern TOKEN = java.util.regex.Pattern.compile("[A-Za-z0-9]{8,40}");

    /**
     * 把前端的列印頁（/print/...）在伺服器上轉成 PDF；帶著呼叫者的 session cookie 去開，所以同樣要登入。
     * 預設 attachment（電腦用 fetch 下載、Android 點下去當下在本頁導到這個網址，Chrome 存進「下載」資料夾）；
     * iPhone 在新分頁開、帶 inline=true，用 Safari 內建的 PDF 檢視器顯示，再用分享存到檔案。
     * 帶 token 時表示是手機直接開的（Android 本頁、iPhone 新分頁）：成功、失敗都回 cookie 讓原本的頁面知道結果。
     * 直接開的（帶 token 或 inline）失敗時回一頁看得懂的錯誤，不是 JSON，可以按返回；電腦用 fetch 下載的照舊回 JSON。
     */
    @GetMapping("/pdf")
    public ResponseEntity<byte[]> pdf(@RequestParam(required = false) String path, @RequestParam(defaultValue = "false") boolean inline,
            @RequestParam(required = false) String token, HttpServletRequest request) {
        Map<String, String> cookies = new LinkedHashMap<>();
        if (request.getCookies() != null) {
            for (Cookie c : request.getCookies()) {
                cookies.put(c.getName(), c.getValue());
            }
        }
        boolean tokenOk = token != null && TOKEN.matcher(token).matches();
        boolean opensInBrowser = tokenOk || inline;
        PdfService.Pdf pdf;
        try {
            if (path == null || path.isBlank()) {
                throw ApiException.badRequest("缺少要轉成 PDF 的列印頁");
            }
            pdf = pdfService.render(path, cookies);
        } catch (ApiException e) {
            if (!opensInBrowser) {
                throw e;
            }
            ResponseEntity.BodyBuilder failed = ResponseEntity.status(e.status());
            if (tokenOk) {
                failed.header(HttpHeaders.SET_COOKIE, ResponseCookie.from(FAILED_COOKIE, token).path("/").maxAge(120).sameSite("Lax").build().toString());
            }
            return failed.contentType(new MediaType(MediaType.TEXT_HTML, StandardCharsets.UTF_8)).body(errorHtml(e.getMessage(), false));
        }
        String filename = (pdf.title().isBlank() ? "print" : pdf.title()) + ".pdf";
        ResponseEntity.BodyBuilder ok = ResponseEntity.ok()
            .contentType(MediaType.APPLICATION_PDF)
            .header(HttpHeaders.CONTENT_DISPOSITION,
                (inline ? ContentDisposition.inline() : ContentDisposition.attachment()).filename(filename, StandardCharsets.UTF_8).build().toString());
        if (tokenOk) {
            ok.header(HttpHeaders.SET_COOKIE, ResponseCookie.from(READY_COOKIE, token).path("/").maxAge(120).sameSite("Lax").build().toString());
        }
        return ok.body(pdf.bytes());
    }

    /** 在瀏覽器裡直接開 PDF 網址失敗時給人看的錯誤頁；沒登入時附「重新登入」連結（SecurityConfig 用）。 */
    public static byte[] errorHtml(String message, boolean loginLink) {
        String link = loginLink ? "<a href=\"/\">重新登入</a>" : "<a href=\"javascript:history.back()\">返回上一頁</a>";
        String html = """
            <!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
            <title>無法產生 PDF</title></head>
            <body style="font-family:system-ui,sans-serif;padding:24px;line-height:1.6">
            <h1 style="font-size:20px">無法產生 PDF</h1><p>%s</p><p>%s</p></body></html>
            """.formatted(HtmlUtils.htmlEscape(message), link);
        return html.getBytes(StandardCharsets.UTF_8);
    }

    /** 瀏覽器直接開的 PDF 網址（手機帶 token 或 inline），失敗時要回網頁而不是 JSON。 */
    public static boolean opensInBrowser(HttpServletRequest request) {
        return request.getRequestURI().equals("/api/print/pdf")
            && (request.getParameter("token") != null || "true".equals(request.getParameter("inline")));
    }
}
