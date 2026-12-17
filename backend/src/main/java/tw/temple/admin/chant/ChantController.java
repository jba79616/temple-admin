package tw.temple.admin.chant;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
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
import tw.temple.admin.chant.ChantDtos.ClipInput;
import tw.temple.admin.chant.ChantDtos.EditInput;
import tw.temple.admin.chant.ChantDtos.ExportInput;
import tw.temple.admin.chant.ChantDtos.JobView;
import tw.temple.admin.chant.ChantDtos.OrderInput;
import tw.temple.admin.chant.ChantDtos.SeamsInput;
import tw.temple.admin.chant.ChantDtos.SettingsInput;
import tw.temple.admin.chant.ChantDtos.SlotView;
import tw.temple.admin.chant.ChantDtos.UploadResult;
import tw.temple.admin.chant.ChantDtos.VersionInput;
import tw.temple.admin.chant.ChantDtos.YearView;
import tw.temple.admin.chant.ChantUploads.Received;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.user.CurrentUser;

/**
 * 頌經錄音。櫃台與管理員都能上傳、排序、剪輯、匯出；只有管理員能刪除原始錄音。
 * 上傳用 PUT 原始 body（不是 multipart），網址帶檔名；試聽檔、匯出檔用 Resource 回傳，Spring 會處理 Range，播放器才能拖時間軸。
 */
@RestController
@RequestMapping("/api/chant")
public class ChantController {

    private static final MediaType MP3 = MediaType.parseMediaType("audio/mpeg");
    private static final long MAX_CLIP_MS = 30_000;

    private final ChantService service;
    private final ChantUploads uploads;
    private final ChantRenderer renderer;
    private final ChantJobs jobs;
    private final AudioStorage storage;
    private final CurrentUser currentUser;

    public ChantController(ChantService service, ChantUploads uploads, ChantRenderer renderer, ChantJobs jobs, AudioStorage storage,
                           CurrentUser currentUser) {
        this.service = service;
        this.uploads = uploads;
        this.renderer = renderer;
        this.jobs = jobs;
        this.storage = storage;
        this.currentUser = currentUser;
    }

    @GetMapping("/years/{year}")
    public YearView year(@PathVariable int year) {
        return service.year(year);
    }

    @PutMapping("/years/{year}/slots/{slot}/recordings")
    public UploadResult upload(@PathVariable int year, @PathVariable String slot, @RequestParam String filename,
                               @RequestParam(required = false) Long lastModified, HttpServletRequest request) throws IOException {
        Slot s = Slot.parse(slot);
        var user = currentUser.get();
        Received file = uploads.receive(request.getInputStream(), request.getContentLengthLong(), filename, lastModified);
        try {
            return service.addRecording(year, s, file, user);
        } finally {
            storage.deleteQuietly(file.temp());
        }
    }

    @PutMapping("/years/{year}/slots/{slot}/{part:intro|outro}")
    public SlotView uploadPart(@PathVariable int year, @PathVariable String slot, @PathVariable String part, @RequestParam String filename,
                               @RequestParam(required = false) Long lastModified, HttpServletRequest request) throws IOException {
        Slot s = Slot.parse(slot);
        var user = currentUser.get();
        Received file = uploads.receive(request.getInputStream(), request.getContentLengthLong(), filename, lastModified);
        try {
            return service.setPart(year, s, part(part), file, user);
        } finally {
            storage.deleteQuietly(file.temp());
        }
    }

    @DeleteMapping("/years/{year}/slots/{slot}/{part:intro|outro}")
    public SlotView clearPart(@PathVariable int year, @PathVariable String slot, @PathVariable String part, @RequestParam int version) {
        return service.clearPart(year, Slot.parse(slot), part(part), version, currentUser.get());
    }

    @PutMapping("/years/{year}/slots/{slot}/settings")
    public SlotView settings(@PathVariable int year, @PathVariable String slot, @Valid @RequestBody SettingsInput input) {
        return service.settings(year, Slot.parse(slot), input, currentUser.get());
    }

    @PutMapping("/years/{year}/slots/{slot}/order")
    public SlotView reorder(@PathVariable int year, @PathVariable String slot, @Valid @RequestBody OrderInput input) {
        return service.reorder(year, Slot.parse(slot), input.version(), input.segmentIds(), currentUser.get());
    }

    @PostMapping("/years/{year}/slots/{slot}/auto-order")
    public SlotView autoOrder(@PathVariable int year, @PathVariable String slot, @Valid @RequestBody VersionInput input) {
        return service.autoOrder(year, Slot.parse(slot), input.version(), currentUser.get());
    }

    @PutMapping("/segments/{id}/edit")
    public SlotView edit(@PathVariable long id, @Valid @RequestBody EditInput input) {
        return service.edit(id, input.version(), input.edit(), currentUser.get());
    }

    @DeleteMapping("/segments/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public SlotView delete(@PathVariable long id, @RequestParam int version) {
        return service.delete(id, version, currentUser.get());
    }

    /**
     * 剪完的時間軸上 atMs 前後各幾秒（最多共 30 秒），照剪輯清單從原始檔算出來；給「聽刪除點前後」。
     * edit 可以是畫面上還沒存的清單（沒給就用存好的），所以剪的當下就能聽。
     */
    @PostMapping("/segments/{id}/clip")
    public ResponseEntity<byte[]> clip(@PathVariable long id, @Valid @RequestBody ClipInput input) throws IOException {
        if (input.beforeMs() < 0 || input.afterMs() < 0 || input.beforeMs() + input.afterMs() > MAX_CLIP_MS) {
            throw ApiException.badRequest("試聽範圍最多 30 秒");
        }
        ChantSegment segment = service.segment(id);
        AudioAsset asset = service.asset(segment.getAssetId());
        Path source = existing(asset);
        Path out = storage.newTempFile(".mp3");
        try {
            EditList edit = (input.edit() == null ? service.editOf(segment) : input.edit()).normalized(asset.getDurationMs());
            renderer.clip(source, asset.getDurationMs(), edit, input.atMs() - input.beforeMs(), input.atMs() + input.afterMs(), out);
            return ResponseEntity.ok().contentType(MP3).header(HttpHeaders.CACHE_CONTROL, "no-store").body(Files.readAllBytes(out));
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest(e.getMessage());
        } finally {
            storage.deleteQuietly(out);
        }
    }

    @GetMapping("/assets/{id}/preview")
    public ResponseEntity<Resource> preview(@PathVariable long id) {
        AudioAsset asset = service.asset(id);
        Path file = storage.preview(id);
        if (!Files.exists(file)) {
            jobs.ensurePreview(asset);
            throw ApiException.notFound("試聽檔準備中，請稍候再試");
        }
        return ResponseEntity.ok().contentType(MP3).body(new FileSystemResource(file));
    }

    @GetMapping("/assets/{id}/peaks")
    public ResponseEntity<Resource> peaks(@PathVariable long id) {
        AudioAsset asset = service.asset(id);
        Path file = storage.peaks(id);
        if (!Files.exists(file)) {
            jobs.ensurePreview(asset);
            throw ApiException.notFound("波形準備中，請稍候再試");
        }
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(new FileSystemResource(file));
    }

    /** 下載原始檔（原封不動）。 */
    @GetMapping("/assets/{id}/original")
    public ResponseEntity<Resource> original(@PathVariable long id) {
        AudioAsset asset = service.asset(id);
        return download(existing(asset), asset.getOriginalFilename(), MediaType.APPLICATION_OCTET_STREAM);
    }

    @PostMapping("/exports")
    public JobView export(@RequestBody ExportInput input) {
        return service.startExport(input.year(), input.slots(), input.numericNames(), currentUser.get());
    }

    @PostMapping("/seams")
    public JobView seams(@Valid @RequestBody SeamsInput input) {
        return service.startSeams(input.year(), Slot.parse(input.slot()), currentUser.get());
    }

    @GetMapping("/jobs/{id}")
    public JobView job(@PathVariable long id) {
        return service.job(id);
    }

    /** 工作產出的第 index 個檔。全部燈種一起匯出時 0 號是 ZIP，後面是各燈的 MP3。inline=true 給網頁播放。 */
    @GetMapping("/jobs/{id}/files/{index}")
    public ResponseEntity<Resource> jobFile(@PathVariable long id, @PathVariable int index, @RequestParam(defaultValue = "false") boolean inline) {
        ChantJob job = service.jobEntity(id);
        if (job.getStatus() != ChantJob.Status.DONE) {
            throw ApiException.notFound(job.getStatus() == ChantJob.Status.EXPIRED ? "這次匯出的檔案已經清掉了，請重新匯出" : "還沒做好");
        }
        List<ChantJobs.JobFile> files = jobs.files(job);
        if (index < 0 || index >= files.size()) {
            throw ApiException.notFound("找不到這個檔案");
        }
        ChantJobs.JobFile f = files.get(index);
        Path path = storage.resolve(f.path());
        if (!Files.exists(path)) {
            throw ApiException.notFound("檔案已經不在了，請重新匯出");
        }
        MediaType type = f.name().endsWith(".zip") ? MediaType.parseMediaType("application/zip") : MP3;
        if (inline) {
            return ResponseEntity.ok().contentType(type).body(new FileSystemResource(path));
        }
        return download(path, f.name(), type);
    }

    private Path existing(AudioAsset asset) {
        Path p = storage.resolve(asset.getPath());
        if (!Files.exists(p)) {
            throw ApiException.notFound("「" + asset.getOriginalFilename() + "」的檔案不在音檔資料夾裡（檔案遺失）");
        }
        return p;
    }

    private static ResponseEntity<Resource> download(Path file, String name, MediaType type) {
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(name, StandardCharsets.UTF_8).build().toString())
            .contentType(type)
            .body(new FileSystemResource(file));
    }

    private static ChantService.Part part(String part) {
        return "intro".equals(part) ? ChantService.Part.INTRO : ChantService.Part.OUTRO;
    }
}
