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
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.light.LightCategory;
import tw.temple.admin.print.PrintService.ApplicationForm;
import tw.temple.admin.print.PrintService.Cards;
import tw.temple.admin.print.PrintService.FormScope;
import tw.temple.admin.print.PrintService.NameList;
import tw.temple.admin.print.PrintService.PrintedCard;
import tw.temple.admin.print.PrintService.Wenshu;
import tw.temple.admin.print.PrintService.WenshuBatch;

@RestController
@RequestMapping("/api/print")
public class PrintController {

    private final PrintService service;
    private final PdfService pdfService;

    public PrintController(PrintService service, PdfService pdfService) {
        this.service = service;
        this.pdfService = pdfService;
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
                       @RequestParam(required = false) Long householdId, @RequestParam(defaultValue = "false") boolean unprinted) {
        if (orderId != null) {
            return service.cardsByOrder(orderId);
        }
        if (householdId != null) {
            return service.cardsByHousehold(householdId, year);
        }
        return service.cardsByYear(year, lightTypeId, category, unprinted);
    }

    @PostMapping("/cards/printed")
    public Map<String, Integer> markCardsPrinted(@RequestBody MarkPrintedRequest req) {
        return Map.of("marked", service.markCardsPrinted(req.cards()));
    }

    @GetMapping("/application-form")
    public ApplicationForm applicationForm(@RequestParam(defaultValue = "LIT") FormScope scope,
                                           @RequestParam(required = false) Integer year) {
        return service.applicationForm(scope, year);
    }

    @GetMapping("/wenshu")
    public Wenshu wenshu(@RequestParam(required = false) FormScope scope, @RequestParam(required = false) Integer year,
                         @RequestParam(required = false) Long householdId,
                         @RequestParam(name = "from", required = false) Integer fromNumber,
                         @RequestParam(name = "to", required = false) Integer toNumber) {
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

    /**
     * 把前端的列印頁（/print/...）在伺服器上轉成 PDF；帶著呼叫者的 session cookie 去開，所以同樣要登入。
     * 電腦版用 attachment 直接下載；手機在新分頁開這個網址並帶 inline=true，讓 iPhone Safari 用內建的 PDF 檢視器顯示、可分享或存到檔案。
     */
    @GetMapping("/pdf")
    public ResponseEntity<byte[]> pdf(@RequestParam String path, @RequestParam(defaultValue = "false") boolean inline, HttpServletRequest request) {
        Map<String, String> cookies = new LinkedHashMap<>();
        if (request.getCookies() != null) {
            for (Cookie c : request.getCookies()) {
                cookies.put(c.getName(), c.getValue());
            }
        }
        PdfService.Pdf pdf = pdfService.render(path, cookies);
        String filename = (pdf.title().isBlank() ? "print" : pdf.title()) + ".pdf";
        return ResponseEntity.ok()
            .contentType(MediaType.APPLICATION_PDF)
            .header(HttpHeaders.CONTENT_DISPOSITION,
                (inline ? ContentDisposition.inline() : ContentDisposition.attachment()).filename(filename, StandardCharsets.UTF_8).build().toString())
            .body(pdf.bytes());
    }
}
