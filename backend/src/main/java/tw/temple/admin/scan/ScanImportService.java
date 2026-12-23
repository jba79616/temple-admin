package tw.temple.admin.scan;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tw.temple.admin.calendar.Ganzhi;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdRepository;
import tw.temple.admin.household.Member;
import tw.temple.admin.household.MemberRepository;
import tw.temple.admin.order.LightOrder;
import tw.temple.admin.order.LightOrderRepository;
import tw.temple.admin.scan.ScanDtos.AssignRequest;
import tw.temple.admin.scan.ScanDtos.BatchDetail;
import tw.temple.admin.scan.ScanDtos.BatchSummary;
import tw.temple.admin.scan.ScanDtos.BoxResult;
import tw.temple.admin.scan.ScanDtos.DraftDetail;
import tw.temple.admin.scan.ScanDtos.DraftPage;
import tw.temple.admin.scan.ScanDtos.DraftSummary;
import tw.temple.admin.scan.ScanDtos.ExistingOrder;
import tw.temple.admin.scan.ScanDtos.PageView;
import tw.temple.admin.scan.ScanDtos.Rect;
import tw.temple.admin.scan.ScanDtos.RowResult;
import tw.temple.admin.scan.ScanDtos.SnapBox;
import tw.temple.admin.scan.ScanDtos.SnapPage;
import tw.temple.admin.scan.ScanDtos.SnapRow;
import tw.temple.admin.scan.omr.BoxReader;
import tw.temple.admin.scan.omr.PageAligner;
import tw.temple.admin.scan.omr.QrPayload;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

/**
 * 掃描匯入：上傳 → 背景逐頁辨識（讀 QR、四角拉正、算每個框的黑度）→ 結果存成草稿（一批一戶一份），不開單、不動狀態表。
 * 開單在確認畫面按 Enter（{@link ScanConfirmService}）。
 */
@Service
public class ScanImportService implements DisposableBean {

    private static final Logger log = LoggerFactory.getLogger(ScanImportService.class);
    private static final TypeReference<List<RowResult>> ROWS = new TypeReference<>() {
    };
    /** PDF 轉圖的解析度：掃描器常用 200～300 dpi，200 就夠判讀，也比較快 */
    static final float RENDER_DPI = 200;
    static final int MAX_PAGES = 600;

    private final ScanBatchRepository batches;
    private final ScanPageRepository pages;
    private final ScanDraftRepository drafts;
    private final FormPrintRepository prints;
    private final FormPrintService formPrints;
    private final HouseholdRepository households;
    private final MemberRepository members;
    private final LightOrderRepository orders;
    private final UserRepository users;
    private final ConfigService config;
    private final ScanStorage storage;
    private final ObjectMapper mapper;
    private final TempleClock clock;
    private final TransactionTemplate tx;
    private final boolean sync;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "scan-import");
        t.setDaemon(true);
        return t;
    });

    public ScanImportService(ScanBatchRepository batches, ScanPageRepository pages, ScanDraftRepository drafts, FormPrintRepository prints,
                             FormPrintService formPrints, HouseholdRepository households, MemberRepository members,
                             LightOrderRepository orders, UserRepository users, ConfigService config, ScanStorage storage,
                             ObjectMapper mapper, TempleClock clock, PlatformTransactionManager txManager,
                             @Value("${temple.scan.sync:false}") boolean sync) {
        this.batches = batches;
        this.pages = pages;
        this.drafts = drafts;
        this.prints = prints;
        this.formPrints = formPrints;
        this.households = households;
        this.members = members;
        this.orders = orders;
        this.users = users;
        this.config = config;
        this.storage = storage;
        this.mapper = mapper;
        this.clock = clock;
        this.tx = new TransactionTemplate(txManager);
        this.sync = sync;
    }

    // ---------- 上傳與辨識 ----------

    private enum Kind { PDF, JPG, PNG }

    public BatchSummary upload(List<MultipartFile> files, LocalDate formDate, User actor) {
        if (files == null || files.isEmpty() || files.stream().allMatch(MultipartFile::isEmpty)) {
            throw ApiException.badRequest("請選擇掃描檔（PDF、JPG 或 PNG）");
        }
        String problem = storage.problem();
        if (problem != null) {
            throw ApiException.conflict(problem);
        }
        LocalDate date = formDate == null ? clock.today() : formDate;
        if (date.isAfter(clock.today())) {
            throw ApiException.badRequest("單子日期不能晚於今天");
        }
        List<Kind> kinds = new ArrayList<>();
        List<String> names = new ArrayList<>();
        for (MultipartFile f : files) {
            if (f.isEmpty()) {
                continue;
            }
            kinds.add(kindOf(f));
            names.add(f.getOriginalFilename() == null ? "掃描檔" : f.getOriginalFilename());
        }
        ScanBatch batch = tx.execute(s -> batches.save(new ScanBatch(String.join("、", names), date, actor.getId())));
        int count = 0;
        int n = 0;
        try {
            for (MultipartFile f : files) {
                if (f.isEmpty()) {
                    continue;
                }
                Kind kind = kinds.get(n++);
                String rel;
                try (InputStream in = f.getInputStream()) {
                    rel = storage.save(batch.getId(), "source-" + n + "." + kind.name().toLowerCase(Locale.ROOT), in);
                }
                count += kind == Kind.PDF ? pdfPages(storage.resolve(rel)) : 1;
            }
        } catch (IOException | RuntimeException e) {
            storage.deleteBatch(batch.getId());
            tx.executeWithoutResult(s -> batches.deleteById(batch.getId()));
            throw e instanceof ApiException a ? a : ApiException.badRequest("讀不到上傳的檔案：" + e.getMessage());
        }
        if (count > MAX_PAGES) {
            storage.deleteBatch(batch.getId());
            tx.executeWithoutResult(s -> batches.deleteById(batch.getId()));
            throw ApiException.badRequest("一次最多 " + MAX_PAGES + " 頁，請分批上傳");
        }
        final int total = count;
        tx.executeWithoutResult(s -> {
            ScanBatch b = batches.findById(batch.getId()).orElseThrow();
            b.setPageCount(total);
        });
        if (sync) {
            process(batch.getId());
        } else {
            executor.submit(() -> process(batch.getId()));
        }
        return summary(batches.findById(batch.getId()).orElseThrow());
    }

    private static Kind kindOf(MultipartFile f) {
        byte[] head = new byte[8];
        try (InputStream in = f.getInputStream()) {
            int read = in.readNBytes(head, 0, head.length);
            if (read >= 4 && head[0] == '%' && head[1] == 'P' && head[2] == 'D' && head[3] == 'F') {
                return Kind.PDF;
            }
            if (read >= 3 && (head[0] & 0xff) == 0xFF && (head[1] & 0xff) == 0xD8 && (head[2] & 0xff) == 0xFF) {
                return Kind.JPG;
            }
            if (read >= 8 && (head[0] & 0xff) == 0x89 && head[1] == 'P' && head[2] == 'N' && head[3] == 'G') {
                return Kind.PNG;
            }
        } catch (IOException e) {
            throw ApiException.badRequest("讀不到上傳的檔案");
        }
        throw ApiException.badRequest((f.getOriginalFilename() == null ? "檔案" : f.getOriginalFilename()) + " 不是 PDF、JPG 或 PNG");
    }

    private static int pdfPages(Path file) throws IOException {
        try (PDDocument doc = Loader.loadPDF(file.toFile())) {
            return doc.getNumberOfPages();
        }
    }

    /** 逐頁辨識；一頁出錯只記在那一頁，整批照樣做完。 */
    void process(Long batchId) {
        try {
            List<Path> sources;
            try (Stream<Path> s = Files.list(storage.resolve("batches/" + batchId))) {
                sources = s.filter(p -> p.getFileName().toString().startsWith("source-"))
                    .sorted(Comparator.comparingInt(p -> Integer.parseInt(p.getFileName().toString().replaceAll("\\D", ""))))
                    .toList();
            }
            int index = 0;
            for (Path source : sources) {
                if (source.toString().endsWith(".pdf")) {
                    try (PDDocument doc = Loader.loadPDF(source.toFile())) {
                        PDFRenderer renderer = new PDFRenderer(doc);
                        for (int i = 0; i < doc.getNumberOfPages(); i++) {
                            int pageIndex = ++index;
                            BufferedImage image = null;
                            String error = null;
                            try {
                                image = renderer.renderImageWithDPI(i, RENDER_DPI, ImageType.GRAY);
                            } catch (IOException | RuntimeException e) {
                                error = "PDF 第 " + (i + 1) + " 頁轉圖失敗";
                            }
                            processPage(batchId, pageIndex, image, error);
                        }
                    }
                } else {
                    int pageIndex = ++index;
                    BufferedImage image = ImageIO.read(source.toFile());
                    processPage(batchId, pageIndex, image, image == null ? "圖檔讀不到" : null);
                }
            }
            tx.executeWithoutResult(s -> batches.findById(batchId).ifPresent(ScanBatch::finish));
        } catch (IOException | RuntimeException e) {
            log.error("掃描批次 {} 辨識失敗", batchId, e);
            tx.executeWithoutResult(s -> batches.findById(batchId).ifPresent(b -> b.fail("辨識失敗：" + e.getMessage())));
        }
    }

    private void processPage(Long batchId, int pageIndex, BufferedImage image, String error) {
        Recognized r = null;
        if (image != null) {
            try {
                r = recognize(batchId, pageIndex, image);
            } catch (RuntimeException e) {
                log.warn("掃描批次 {} 第 {} 頁辨識失敗", batchId, pageIndex, e);
                error = "這一頁辨識失敗";
            }
        }
        final Recognized result = r;
        final String problem = error;
        tx.executeWithoutResult(s -> {
            ScanPage page = pages.save(new ScanPage(batchId, pageIndex));
            if (result == null) {
                page.recognized(ScanPage.Status.FAILED, problem, null, false, null);
            } else {
                page.recognized(result.status, result.problem, result.qrText, result.aligned, result.imagePath);
                if (result.print != null) {
                    attach(page, result.print.getYear(), result.print.getHouseholdId(), result.print, result.payload.page(),
                        result.payload.pages(), result.rows);
                }
            }
            batches.findById(batchId).ifPresent(ScanBatch::pageDone);
        });
    }

    private record Recognized(ScanPage.Status status, String problem, String qrText, boolean aligned, String imagePath,
                              QrPayload payload, FormPrint print, List<RowResult> rows) {
    }

    private Recognized recognize(Long batchId, int pageIndex, BufferedImage image) {
        PageAligner.Result a = PageAligner.align(image);
        BufferedImage keep = a.aligned() ? a.image() : shrink(image, 1700);
        String imagePath = storage.save(batchId, "page-%04d.png".formatted(pageIndex), png(keep));
        String qrText = a.qrText().orElse(null);
        Optional<QrPayload> payload = a.qr();
        if (payload.isEmpty()) {
            if (qrText != null) {
                return new Recognized(ScanPage.Status.UNKNOWN_FORM, "QR 不是本系統的申報單", qrText, a.aligned(), imagePath, null, null, null);
            }
            return a.aligned()
                ? new Recognized(ScanPage.Status.NO_QR, "讀不到 QR，請指定是哪一戶", null, true, imagePath, null, null, null)
                : new Recognized(ScanPage.Status.NO_MARKERS, "找不到四角的對位記號，也讀不到 QR", null, false, imagePath, null, null, null);
        }
        QrPayload p = payload.get();
        Optional<FormPrint> print = prints.findByYearAndHouseholdNumberAndVersion(p.year(), p.householdNumber(), p.version());
        if (print.isEmpty()) {
            return new Recognized(ScanPage.Status.UNKNOWN_FORM, "找不到這張單的版面（民國 %d 年、戶號 %d、第 %d 版），可能是別套系統印的"
                .formatted(Ganzhi.roc(p.year()), p.householdNumber(), p.version()), qrText, a.aligned(), imagePath, null, null, null);
        }
        if (households.findById(print.get().getHouseholdId()).orElseThrow().isDeleted()) {
            return new Recognized(ScanPage.Status.UNKNOWN_FORM, "第 %d 戶已刪除，不列入；要登記請先復原整戶，再按「指定戶」"
                .formatted(p.householdNumber()), qrText, a.aligned(), imagePath, null, null, null);
        }
        List<SnapPage> snap = formPrints.pages(print.get());
        if (p.page() > snap.size()) {
            return new Recognized(ScanPage.Status.UNKNOWN_FORM, "頁碼超出這份單子的頁數", qrText, a.aligned(), imagePath, null, null, null);
        }
        if (!a.aligned()) {
            return new Recognized(ScanPage.Status.NO_MARKERS, "找不到四角的對位記號，請看圖勾選", qrText, false, imagePath, p, print.get(), List.of());
        }
        return new Recognized(ScanPage.Status.OK, null, qrText, true, imagePath, p, print.get(), read(a.image(), snap.get(p.page() - 1)));
    }

    static List<RowResult> read(BufferedImage aligned, SnapPage page) {
        List<RowResult> rows = new ArrayList<>();
        try (BoxReader reader = new BoxReader(aligned)) {
            for (SnapRow row : page.rows()) {
                List<BoxResult> boxes = new ArrayList<>();
                for (SnapBox b : row.boxes()) {
                    // 新成員空白列是淡灰細框，不找框線
                    BoxReader.Reading r = reader.box(b.rect().mm(), row.newSlot() == null);
                    boxes.add(new BoxResult(b.lightTypeId(), r.state().name(), r.reason(), Math.round(r.dark() * 1000) / 1000.0, Rect.of(r.found())));
                }
                Boolean ink = row.write() == null ? null : row.write().stream().anyMatch(w -> reader.hasInk(w.mm()));
                rows.add(new RowResult(row.memberId(), row.newSlot(), boxes, ink, row.area()));
            }
        }
        return rows;
    }

    private static BufferedImage shrink(BufferedImage img, int maxWidth) {
        if (img.getWidth() <= maxWidth && img.getType() == BufferedImage.TYPE_BYTE_GRAY) {
            return img;
        }
        double k = Math.min(1, (double) maxWidth / img.getWidth());
        int w = (int) Math.round(img.getWidth() * k);
        int h = (int) Math.round(img.getHeight() * k);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_BYTE_GRAY);
        var g = out.createGraphics();
        g.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION, java.awt.RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.drawImage(img, 0, 0, w, h, null);
        g.dispose();
        return out;
    }

    private static byte[] png(BufferedImage img) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(img, "png", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** 頁掛到這批這戶的草稿；同一份草稿已經有同一頁就標成重複（用先掃到的那張） */
    private void attach(ScanPage page, int year, Long householdId, FormPrint print, Integer pageNo, Integer pageTotal, List<RowResult> rows) {
        ScanDraft draft = drafts.findByBatchIdAndYearAndHouseholdId(page.getBatchId(), year, householdId)
            .orElseGet(() -> drafts.save(new ScanDraft(page.getBatchId(), year, householdId, print == null ? null : print.getId())));
        if (draft.getFormPrintId() == null && print != null) {
            draft.setFormPrintId(print.getId());
        }
        boolean duplicate = pageNo != null && pages.findByDraftIdOrderByPageNoAscPageIndexAsc(draft.getId()).stream()
            .anyMatch(p -> !p.getId().equals(page.getId()) && Objects.equals(p.getPageNo(), pageNo) && p.getStatus() != ScanPage.Status.DUPLICATE
                && Objects.equals(p.getFormPrintId(), print == null ? null : print.getId()));
        page.attach(draft.getId(), print == null ? null : print.getId(), pageNo, pageTotal, rows == null ? null : mapper.writeValueAsString(rows));
        if (duplicate) {
            page.setStatus(ScanPage.Status.DUPLICATE);
        }
    }

    // ---------- 人工處理 ----------

    /** 讀不到 QR 的頁：人指定是哪一戶（第幾頁），用這戶最新印的版面判讀 */
    @Transactional
    public PageView assign(Long pageId, AssignRequest req) {
        ScanPage page = pages.findById(pageId).orElseThrow(() -> ApiException.notFound("找不到這一頁"));
        ensureEditable(page);
        Household h = households.findById(req.householdId()).orElseThrow(() -> ApiException.notFound("找不到戶"));
        if (h.isDeleted()) {
            throw ApiException.badRequest("第 " + h.getHouseholdNumber() + " 戶已刪除，要先復原整戶");
        }
        Optional<FormPrint> print = req.kind() == null ? prints.findFirstByHouseholdIdOrderByYearDescVersionDesc(h.getId())
            : prints.findFirstByHouseholdIdAndFormKindOrderByYearDescVersionDesc(h.getId(), req.kind().name());
        int pageNo = req.pageNo() == null ? 1 : req.pageNo();
        if (print.isPresent() && pageNo > print.get().getPageCount()) {
            throw ApiException.badRequest("這戶的申報單只有 " + print.get().getPageCount() + " 頁");
        }
        int year = print.map(FormPrint::getYear).orElseGet(config::currentYear);
        List<RowResult> rows = List.of();
        if (print.isPresent() && page.isAligned() && storage.exists(page.getImagePath())) {
            try {
                BufferedImage img = ImageIO.read(storage.resolve(page.getImagePath()).toFile());
                rows = read(img, formPrints.pages(print.get()).get(pageNo - 1));
            } catch (IOException e) {
                throw ApiException.conflict("掃描圖讀不到，無法判讀");
            }
        }
        Long oldDraft = page.getDraftId();
        page.assignManually(ScanPage.Status.OK);
        attach(page, year, h.getId(), print.orElse(null), pageNo, print.map(FormPrint::getPageCount).orElse(null), rows);
        pages.flush();
        dropEmptyDraft(oldDraft, page.getDraftId());
        return pageView(page, new HashMap<>());
    }

    /** 這頁不是申報單（例如夾了一張收據）：不列入任何一戶 */
    @Transactional
    public PageView ignore(Long pageId) {
        ScanPage page = pages.findById(pageId).orElseThrow(() -> ApiException.notFound("找不到這一頁"));
        ensureEditable(page);
        Long oldDraft = page.getDraftId();
        page.ignore();
        pages.flush();
        dropEmptyDraft(oldDraft, null);
        return pageView(page, new HashMap<>());
    }

    private void ensureEditable(ScanPage page) {
        if (page.getDraftId() != null) {
            drafts.findById(page.getDraftId()).filter(d -> d.getStatus() == ScanDraft.Status.CONFIRMED).ifPresent(d -> {
                throw ApiException.badRequest("這一頁所屬的戶已經確認存檔，不能再改");
            });
        }
    }

    private void dropEmptyDraft(Long draftId, Long keep) {
        if (draftId == null || draftId.equals(keep)) {
            return;
        }
        drafts.findById(draftId).filter(d -> d.getStatus() != ScanDraft.Status.CONFIRMED)
            .filter(d -> pages.findByDraftIdOrderByPageNoAscPageIndexAsc(d.getId()).isEmpty())
            .ifPresent(drafts::delete);
    }

    @Transactional
    public DraftSummary skip(Long draftId, boolean skip) {
        ScanDraft d = draftOf(draftId);
        if (d.getStatus() == ScanDraft.Status.CONFIRMED) {
            throw ApiException.badRequest("已經確認存檔，不能略過");
        }
        if (skip) {
            d.skip();
        } else {
            d.reopen();
        }
        return draftSummary(d, new HashMap<>());
    }

    @Transactional
    public BatchSummary updateFormDate(Long batchId, LocalDate date) {
        ScanBatch b = batchOf(batchId);
        if (date == null || date.isAfter(clock.today())) {
            throw ApiException.badRequest("單子日期不能空白，也不能晚於今天");
        }
        b.setFormDate(date);
        return summary(b);
    }

    /** 立刻刪掉這批的掃描檔（辨識結果、草稿、單據都留著） */
    @Transactional
    public BatchSummary deleteFiles(Long batchId) {
        ScanBatch b = batchOf(batchId);
        if (b.getStatus() == ScanBatch.Status.PROCESSING) {
            throw ApiException.badRequest("還在辨識，等辨識完再刪");
        }
        storage.deleteBatch(batchId);
        pages.clearImages(batchId);
        b.filesDeleted(clock.now());
        return summary(b);
    }

    // ---------- 查詢 ----------

    @Transactional(readOnly = true)
    public List<BatchSummary> batches() {
        return batches.findAllByOrderByIdDesc().stream().map(this::summary).toList();
    }

    @Transactional(readOnly = true)
    public BatchDetail batch(Long id) {
        ScanBatch b = batchOf(id);
        Map<Long, Household> cache = new HashMap<>();
        List<ScanDraft> list = sortedDrafts(b.getId(), cache);
        return new BatchDetail(summary(b), list.stream().map(d -> draftSummary(d, cache)).toList(),
            pages.findByBatchIdOrderByPageIndexAsc(id).stream().map(p -> pageView(p, cache)).toList());
    }

    @Transactional(readOnly = true)
    public DraftDetail draft(Long id) {
        ScanDraft d = draftOf(id);
        ScanBatch b = batchOf(d.getBatchId());
        Map<Long, Household> cache = new HashMap<>();
        List<ScanDraft> list = sortedDrafts(b.getId(), cache);
        int at = 0;
        for (int i = 0; i < list.size(); i++) {
            if (list.get(i).getId().equals(id)) {
                at = i;
            }
        }
        Map<Long, FormPrint> printCache = new HashMap<>();
        List<DraftPage> draftPages = pages.findByDraftIdOrderByPageNoAscPageIndexAsc(id).stream()
            .sorted(Comparator.comparing((ScanPage p) -> kindOf(p, printCache), Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(ScanPage::getPageNo, Comparator.nullsLast(Comparator.naturalOrder())).thenComparing(ScanPage::getPageIndex))
            .map(p -> new DraftPage(p.getId(), p.getPageIndex(), p.getPageNo(), p.getPageTotal(), kindOf(p, printCache), p.isAligned(), p.isManual(),
                p.getStatus() == ScanPage.Status.DUPLICATE, storage.exists(p.getImagePath()), rows(p)))
            .toList();
        return new DraftDetail(draftSummary(d, cache), b.getId(), b.getFormDate(), draftPages, existingOrders(d),
            at > 0 ? list.get(at - 1).getId() : null, at + 1 < list.size() ? list.get(at + 1).getId() : null, at + 1, list.size());
    }

    public Path pageImage(Long pageId) {
        ScanPage p = pages.findById(pageId).orElseThrow(() -> ApiException.notFound("找不到這一頁"));
        if (!storage.exists(p.getImagePath())) {
            throw ApiException.notFound("掃描圖已經刪除（超過保留天數或手動刪除）");
        }
        return storage.resolve(p.getImagePath());
    }

    private List<ScanDraft> sortedDrafts(Long batchId, Map<Long, Household> cache) {
        return drafts.findByBatchId(batchId).stream()
            .sorted(Comparator.comparing((ScanDraft d) -> household(d.getHouseholdId(), cache).getHouseholdNumber(),
                Comparator.nullsLast(Comparator.naturalOrder())).thenComparing(ScanDraft::getId))
            .toList();
    }

    /** 這頁是哪一張單（GENERAL 在前、BAGUA 在後） */
    private String kindOf(ScanPage p, Map<Long, FormPrint> cache) {
        if (p.getFormPrintId() == null) {
            return null;
        }
        return cache.computeIfAbsent(p.getFormPrintId(), k -> prints.findById(k).orElse(null)) == null ? null
            : cache.get(p.getFormPrintId()).getFormKind();
    }

    private Household household(Long id, Map<Long, Household> cache) {
        return cache.computeIfAbsent(id, k -> households.findById(k).orElseThrow());
    }

    ScanBatch batchOf(Long id) {
        return batches.findById(id).orElseThrow(() -> ApiException.notFound("找不到這批掃描"));
    }

    ScanDraft draftOf(Long id) {
        return drafts.findById(id).orElseThrow(() -> ApiException.notFound("找不到這一戶的掃描草稿"));
    }

    List<RowResult> rows(ScanPage p) {
        return p.getReadings() == null ? List.of() : mapper.readValue(p.getReadings(), ROWS);
    }

    private List<ExistingOrder> existingOrders(ScanDraft d) {
        return orders.findByHouseholdIdOrderByIdDesc(d.getHouseholdId()).stream()
            .filter(o -> o.getYear() == d.getYear() && o.isActive() && !Objects.equals(o.getId(), d.getOrderId()))
            .map(o -> new ExistingOrder(o.getId(), o.getKind().name(), o.getRegisteredOn(), o.getTotalDue()))
            .toList();
    }

    BatchSummary summary(ScanBatch b) {
        List<ScanDraft> list = drafts.findByBatchId(b.getId());
        int problems = (int) pages.findByBatchIdOrderByPageIndexAsc(b.getId()).stream()
            .filter(p -> p.getDraftId() == null && p.getStatus() != ScanPage.Status.IGNORED).count();
        String by = b.getCreatedBy() == null ? null : users.findById(b.getCreatedBy()).map(User::getDisplayName).orElse(null);
        LocalDate deleteOn = b.getCreatedAt() == null ? null
            : b.getCreatedAt().atZoneSameInstant(clock.zone()).toLocalDate().plusDays(config.scanRetentionDays());
        return new BatchSummary(b.getId(), b.getFileNames(), b.getFormDate(), b.getPageCount(), b.getProcessedPages(), b.getStatus().name(),
            b.getError(), b.getCreatedAt(), by, b.getFilesDeletedAt() != null, deleteOn, list.size(),
            count(list, ScanDraft.Status.CONFIRMED), count(list, ScanDraft.Status.SKIPPED), count(list, ScanDraft.Status.PENDING), problems);
    }

    private static int count(List<ScanDraft> list, ScanDraft.Status s) {
        return (int) list.stream().filter(d -> d.getStatus() == s).count();
    }

    private PageView pageView(ScanPage p, Map<Long, Household> cache) {
        Long householdId = null;
        Integer number = null;
        String head = null;
        if (p.getDraftId() != null) {
            ScanDraft d = drafts.findById(p.getDraftId()).orElse(null);
            if (d != null) {
                Household h = household(d.getHouseholdId(), cache);
                householdId = h.getId();
                number = h.getHouseholdNumber();
                head = headName(h);
            }
        }
        int uncertain = (int) rows(p).stream().flatMap(r -> r.boxes().stream()).filter(b -> "UNCERTAIN".equals(b.state())).count();
        return new PageView(p.getId(), p.getPageIndex(), p.getStatus().name(), p.getProblem(), p.getQrText(), p.isAligned(), p.isManual(),
            p.getDraftId(), householdId, number, head, p.getPageNo(), p.getPageTotal(), storage.exists(p.getImagePath()), uncertain);
    }

    private String headName(Household h) {
        return members.findHeadsIncludingDeletedHouseholds(List.of(h.getId())).stream().findFirst().map(Member::getName).orElse(h.getDouHeadName());
    }

    DraftSummary draftSummary(ScanDraft d, Map<Long, Household> cache) {
        Household h = household(d.getHouseholdId(), cache);
        List<ScanPage> list = pages.findByDraftIdOrderByPageNoAscPageIndexAsc(d.getId());
        List<ScanPage> used = list.stream().filter(p -> p.getStatus() != ScanPage.Status.DUPLICATE).toList();
        // 一戶可能同時有申報單和八卦轉運斗單（各自一份快照），缺頁照各自的頁數算
        Map<Long, FormPrint> forms = new LinkedHashMap<>();
        used.stream().map(ScanPage::getFormPrintId).filter(Objects::nonNull).distinct()
            .forEach(fid -> prints.findById(fid).ifPresent(f -> forms.put(fid, f)));
        List<Integer> missing = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        Integer total = null;
        for (FormPrint f : forms.values()) {
            Set<Integer> present = new LinkedHashSet<>();
            used.stream().filter(p -> Objects.equals(p.getFormPrintId(), f.getId())).forEach(p -> present.add(p.getPageNo()));
            List<Integer> lack = new ArrayList<>();
            for (int i = 1; i <= f.getPageCount(); i++) {
                if (!present.contains(i)) {
                    lack.add(i);
                }
            }
            if ("GENERAL".equals(f.getFormKind()) || total == null) {
                total = f.getPageCount();
                missing = lack;
            }
            if (!lack.isEmpty()) {
                warnings.add((("BAGUA".equals(f.getFormKind())) ? "八卦轉運斗單" : "申報單") + "缺第 " + join(lack) + " 頁（共 " + f.getPageCount()
                    + " 頁），可能漏掃或夾在別批");
            }
        }
        int duplicates = list.size() - used.size();
        int checked = 0;
        int uncertain = 0;
        int ink = 0;
        int bagua = 0;
        for (ScanPage p : used) {
            for (RowResult r : rows(p)) {
                for (BoxResult b : r.boxes()) {
                    if ("CHECKED".equals(b.state())) {
                        checked++;
                    } else if ("UNCERTAIN".equals(b.state())) {
                        uncertain++;
                    }
                }
                if (Boolean.TRUE.equals(r.ink())) {
                    if (r.newSlot() != null) {
                        ink++;
                    } else {
                        bagua++;
                    }
                }
            }
        }
        boolean manual = used.stream().anyMatch(ScanPage::isManual);
        if (h.isDeleted() && d.getStatus() != ScanDraft.Status.CONFIRMED) {
            warnings.add("這一戶已刪除，不能確認存檔；請按略過，或先復原整戶");
        }
        if (duplicates > 0) {
            warnings.add("有 " + duplicates + " 頁重複掃描，用先掃到的那張");
        }
        if (forms.values().stream().map(FormPrint::getFormKind).distinct().count() < forms.size()) {
            warnings.add("掃到不同次印的單子，請對照紙本");
        }
        if (manual) {
            warnings.add("有讀不到 QR、手動指定戶的頁");
        }
        used.stream().filter(p -> !p.isAligned()).forEach(p -> warnings.add("第 " + p.getPageIndex() + " 張找不到四角，沒有自動勾，請看圖勾選"));
        for (ExistingOrder o : existingOrders(d)) {
            warnings.add("這戶民國 " + Ganzhi.roc(d.getYear()) + " 年已經開過單（#" + o.id() + "，登記日 " + o.registeredOn()
                + "）：已安的燈不會重複收；單子上沒勾的燈不會自動取消，要取消請到戶頁處理");
        }
        for (ScanDraft other : drafts.findByYearAndHouseholdIdAndIdNot(d.getYear(), d.getHouseholdId(), d.getId())) {
            if (other.getStatus() != ScanDraft.Status.SKIPPED) {
                warnings.add("這戶在第 " + other.getBatchId() + " 批也有掃到（" + (other.getStatus() == ScanDraft.Status.CONFIRMED ? "已確認存檔" : "還沒確認")
                    + "），可能重複掃描");
            }
        }
        return new DraftSummary(d.getId(), h.getId(), h.getHouseholdNumber(), headName(h), d.getYear(), d.getStatus().name(), d.getOrderId(),
            used.size(), total, missing, duplicates, manual, checked, uncertain, ink, bagua, warnings);
    }

    private static String join(List<Integer> n) {
        return String.join("、", n.stream().map(String::valueOf).toList());
    }

    @Override
    public void destroy() {
        executor.shutdownNow();
    }
}
