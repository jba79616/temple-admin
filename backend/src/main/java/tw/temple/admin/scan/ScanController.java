package tw.temple.admin.scan;

import jakarta.validation.Valid;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tw.temple.admin.scan.ScanDtos.AssignRequest;
import tw.temple.admin.scan.ScanDtos.BatchDetail;
import tw.temple.admin.scan.ScanDtos.BatchSummary;
import tw.temple.admin.scan.ScanDtos.ConfirmRequest;
import tw.temple.admin.scan.ScanDtos.ConfirmResult;
import tw.temple.admin.scan.ScanDtos.DraftDetail;
import tw.temple.admin.scan.ScanDtos.DraftSummary;
import tw.temple.admin.scan.ScanDtos.FormPrintView;
import tw.temple.admin.scan.ScanDtos.PageView;
import tw.temple.admin.scan.ScanDtos.RegisterFormsRequest;
import tw.temple.admin.scan.ScanDtos.RegisteredForm;
import tw.temple.admin.user.CurrentUser;

@RestController
@RequestMapping("/api/scan")
public class ScanController {

    private final ScanImportService service;
    private final ScanConfirmService confirm;
    private final FormPrintService forms;
    private final CurrentUser currentUser;

    public ScanController(ScanImportService service, ScanConfirmService confirm, FormPrintService forms, CurrentUser currentUser) {
        this.service = service;
        this.confirm = confirm;
        this.forms = forms;
        this.currentUser = currentUser;
    }

    /** 列印頁登記版面快照，拿回每戶的版本號（印進 QR） */
    @PostMapping("/forms")
    public List<RegisteredForm> registerForms(@Valid @RequestBody RegisterFormsRequest req) {
        return forms.register(req, currentUser.get());
    }

    @GetMapping("/forms/{year}/{householdNumber}/{version}")
    public FormPrintView form(@PathVariable int year, @PathVariable int householdNumber, @PathVariable int version) {
        return forms.view(year, householdNumber, version);
    }

    @PostMapping(path = "/batches", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public BatchSummary upload(@RequestParam("files") List<MultipartFile> files,
                               @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate formDate) {
        return service.upload(files, formDate, currentUser.get());
    }

    @GetMapping("/batches")
    public List<BatchSummary> batches() {
        return service.batches();
    }

    @GetMapping("/batches/{id}")
    public BatchDetail batch(@PathVariable Long id) {
        return service.batch(id);
    }

    @PutMapping("/batches/{id}/form-date")
    public BatchSummary formDate(@PathVariable Long id, @RequestBody Map<String, LocalDate> body) {
        return service.updateFormDate(id, body.get("formDate"));
    }

    @DeleteMapping("/batches/{id}/files")
    @PreAuthorize("hasRole('ADMIN')")
    public BatchSummary deleteFiles(@PathVariable Long id) {
        return service.deleteFiles(id);
    }

    @GetMapping("/pages/{id}/image")
    public ResponseEntity<Resource> image(@PathVariable Long id) {
        Path file = service.pageImage(id);
        return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG)
            .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePrivate())
            .body(new FileSystemResource(file));
    }

    @PostMapping("/pages/{id}/assign")
    public PageView assign(@PathVariable Long id, @Valid @RequestBody AssignRequest req) {
        return service.assign(id, req);
    }

    @PostMapping("/pages/{id}/ignore")
    public PageView ignore(@PathVariable Long id) {
        return service.ignore(id);
    }

    @GetMapping("/drafts/{id}")
    public DraftDetail draft(@PathVariable Long id) {
        return service.draft(id);
    }

    @PostMapping("/drafts/{id}/confirm")
    public ConfirmResult confirm(@PathVariable Long id, @Valid @RequestBody ConfirmRequest req) {
        return confirm.confirm(id, req, currentUser.get());
    }

    @PostMapping("/drafts/{id}/skip")
    public DraftSummary skip(@PathVariable Long id) {
        return service.skip(id, true);
    }

    @PostMapping("/drafts/{id}/reopen")
    public DraftSummary reopen(@PathVariable Long id) {
        return service.skip(id, false);
    }
}
