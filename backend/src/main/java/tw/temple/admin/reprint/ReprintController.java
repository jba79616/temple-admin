package tw.temple.admin.reprint;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.reprint.ReprintService.BatchView;
import tw.temple.admin.reprint.ReprintService.CreateRequest;
import tw.temple.admin.reprint.ReprintService.Filter;
import tw.temple.admin.reprint.ReprintService.Mode;
import tw.temple.admin.reprint.ReprintService.Summary;
import tw.temple.admin.reprint.ReprintService.UnitView;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.CurrentUser;

/** 補印頁（列印首頁的入口）。 */
@RestController
@RequestMapping("/api/reprint")
public class ReprintController {

    private final ReprintService service;
    private final CurrentUser currentUser;
    private final ConfigService config;

    public ReprintController(ReprintService service, CurrentUser currentUser, ConfigService config) {
        this.service = service;
        this.currentUser = currentUser;
        this.config = config;
    }

    @GetMapping
    public Summary summary(@RequestParam(required = false) Integer year, @RequestParam(required = false) Mode mode,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                           @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                           @RequestParam(required = false) String households) {
        return service.summary(yearOr(year), new Filter(mode, from, to, householdNumbers(households)));
    }

    @GetMapping("/units")
    public List<UnitView> units(@RequestParam(required = false) Integer year, @RequestParam PrintKind kind,
                                @RequestParam(required = false) Mode mode,
                                @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                @RequestParam(required = false) String households) {
        return service.units(yearOr(year), kind, new Filter(mode, from, to, householdNumbers(households)));
    }

    @PostMapping("/batches")
    public List<BatchView> create(@RequestBody CreateRequest req) {
        return service.create(req, currentUser.get());
    }

    @PostMapping("/batches/{id}/printed")
    public BatchView printed(@PathVariable long id) {
        return service.confirm(id, currentUser.get());
    }

    @PostMapping("/batches/{id}/undo")
    public BatchView undo(@PathVariable long id) {
        return service.undo(id, currentUser.get());
    }

    @DeleteMapping("/batches/{id}")
    public void discard(@PathVariable long id) {
        service.discard(id);
    }

    public record MarkAllRequest(int year, PrintKind kind) {
    }

    @PostMapping("/mark-all")
    public BatchView markAll(@RequestBody MarkAllRequest req) {
        if (req.kind() == null) {
            throw ApiException.badRequest("請指定單子種類");
        }
        return service.markAll(req.year(), req.kind(), currentUser.get());
    }

    public record WithdrawRequest(List<Long> itemIds) {
    }

    @PostMapping("/withdrawn")
    public Map<String, Integer> withdrawn(@RequestBody WithdrawRequest req) {
        return Map.of("withdrawn", service.withdraw(req.itemIds(), currentUser.get()));
    }

    private int yearOr(Integer year) {
        return year == null ? config.currentYear() : year;
    }

    /** 「12, 15 20」或「12、15」都可以。 */
    static List<Integer> householdNumbers(String text) {
        List<Integer> out = new ArrayList<>();
        if (text == null) {
            return out;
        }
        for (String part : text.split("[\\s,，、;；]+")) {
            if (part.isBlank()) {
                continue;
            }
            try {
                int n = Integer.parseInt(part.trim());
                if (n <= 0) {
                    throw new NumberFormatException();
                }
                out.add(n);
            } catch (NumberFormatException e) {
                throw ApiException.badRequest("戶號「" + part + "」不是正整數");
            }
        }
        return out;
    }
}
