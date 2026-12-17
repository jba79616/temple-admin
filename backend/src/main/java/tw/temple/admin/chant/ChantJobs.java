package tw.temple.admin.chant;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tw.temple.admin.chant.ChantRenderer.Mark;
import tw.temple.admin.chant.ChantRenderer.Plan;
import tw.temple.admin.chant.ChantRenderer.Source;
import tw.temple.admin.chant.ChantSlots.SlotInfo;
import tw.temple.admin.systemconfig.ConfigService;

/**
 * 頌經錄音的背景工作：產生試聽檔與波形、匯出 MP3、試聽接縫。
 * 比照 PdfService：一個單執行緒的佇列，同一時間只跑一個 ffmpeg，兩核心的機器不會被吃滿而影響櫃台。
 * 進度只放記憶體；伺服器重啟時，排隊中與做到一半的工作標成失敗，請使用者重按。
 */
@Service
public class ChantJobs implements DisposableBean {

    private static final Logger log = LoggerFactory.getLogger(ChantJobs.class);
    /** 每一年只留最近幾次匯出的檔案（紀錄保留），舊的刪掉省空間；成品隨時可以重算。 */
    static final int KEEP_EXPORTS_PER_YEAR = 3;

    /** 工作產出的一個檔案。marks 只有試聽接縫有。 */
    public record JobFile(String name, String path, long sizeBytes, long durationMs, String slot, List<Mark> marks) {
    }

    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "chant-audio");
        t.setDaemon(true);
        return t;
    });
    private final Set<Long> pendingPreviews = ConcurrentHashMap.newKeySet();
    private final Map<Long, Double> progress = new ConcurrentHashMap<>();
    private volatile String ffmpegVersion;

    private final AudioStorage storage;
    private final AudioTool tool;
    private final ChantRenderer renderer;
    private final ChantSlots slots;
    private final ChantJobRepository jobs;
    private final ChantProgramRepository programs;
    private final ChantSegmentRepository segments;
    private final AudioAssetRepository assets;
    private final ConfigService config;
    private final TransactionTemplate tx;
    private final ObjectMapper mapper;

    public ChantJobs(AudioStorage storage, AudioTool tool, ChantRenderer renderer, ChantSlots slots, ChantJobRepository jobs,
                     ChantProgramRepository programs, ChantSegmentRepository segments, AudioAssetRepository assets, ConfigService config,
                     TransactionTemplate tx, ObjectMapper mapper) {
        this.storage = storage;
        this.tool = tool;
        this.renderer = renderer;
        this.slots = slots;
        this.jobs = jobs;
        this.programs = programs;
        this.segments = segments;
        this.assets = assets;
        this.config = config;
        this.tx = tx;
        this.mapper = mapper;
    }

    @EventListener(ApplicationReadyEvent.class)
    void recover() {
        storage.cleanTemp();
        tx.executeWithoutResult(s -> jobs.findByStatusIn(EnumSet.of(ChantJob.Status.QUEUED, ChantJob.Status.RUNNING))
            .forEach(j -> j.fail("伺服器重新啟動，這次沒有做完，請再按一次")));
        String problem = storage.problem();
        if (problem != null) {
            log.error(problem);
        }
        if (ffmpegVersion() == null) {
            log.error("找不到 ffmpeg，頌經錄音無法處理音檔");
        }
    }

    /** ffmpeg 的版本字串，找不到是 null；找到後就記住，不必每次開畫面都跑一次。 */
    public String ffmpegVersion() {
        if (ffmpegVersion == null) {
            ffmpegVersion = tool.version();
        }
        return ffmpegVersion;
    }

    // ---- 試聽檔與波形（可重建） ----

    public boolean previewReady(long assetId) {
        return Files.exists(storage.preview(assetId)) && Files.exists(storage.peaks(assetId));
    }

    /** 試聽檔或波形不在就排進佇列重做（上傳後、或備份只還原了原始檔時）。 */
    public void ensurePreview(AudioAsset asset) {
        Path source = storage.resolve(asset.getPath());
        if (previewReady(asset.getId()) || !Files.exists(source) || !pendingPreviews.add(asset.getId())) {
            return;
        }
        long id = asset.getId();
        executor.submit(() -> {
            try {
                buildPreview(id, source);
            } catch (RuntimeException e) {
                log.warn("產生試聽檔失敗 asset={}", id, e);
            } finally {
                pendingPreviews.remove(id);
            }
        });
    }

    private void buildPreview(long assetId, Path source) {
        if (!Files.exists(storage.preview(assetId))) {
            storage.writeAtomically(storage.preview(assetId), part -> tool.ffmpeg(AudioCommands.preview(source, part), null));
        }
        if (!Files.exists(storage.peaks(assetId))) {
            List<Double> peaks = new ArrayList<>();
            tool.ffmpeg(AudioCommands.peaks(source), line -> {
                int eq = line.indexOf("Peak_level=");
                if (eq >= 0) {
                    peaks.add(amplitude(line.substring(eq + "Peak_level=".length())));
                }
            });
            String json = mapper.writeValueAsString(Map.of("pointsPerSecond", AudioCommands.PEAKS_PER_SECOND, "peaks", peaks));
            storage.writeAtomically(storage.peaks(assetId), part -> Files.writeString(part, json));
        }
    }

    /** ffmpeg 給的是 dBFS（-inf 是無聲），換成 0～1 給 wavesurfer 畫，取三位小數讓檔案小一點。 */
    static double amplitude(String db) {
        try {
            double v = Math.pow(10, Double.parseDouble(db.trim()) / 20);
            return Math.round(Math.min(1, v) * 1000) / 1000.0;
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    // ---- 匯出與試聽接縫 ----

    public Double progressOf(long jobId) {
        return progress.get(jobId);
    }

    public void submit(long jobId) {
        progress.put(jobId, 0.0);
        executor.submit(() -> run(jobId));
    }

    private record Work(ChantJob job, List<ProgramWork> programs, String templeName) {
    }

    private record ProgramWork(SlotInfo slot, Plan plan) {
    }

    private void run(long jobId) {
        try {
            Work work = tx.execute(s -> {
                ChantJob job = jobs.findById(jobId).orElseThrow();
                job.start();
                return new Work(job, plans(job), config.get(ConfigService.TEMPLE_NAME));
            });
            List<JobFile> files = work.job().getKind() == ChantJob.Kind.EXPORT ? export(work) : seams(work);
            String json = mapper.writeValueAsString(files);
            tx.executeWithoutResult(s -> {
                jobs.findById(jobId).orElseThrow().finish(json);
                prune(work.job().getYear());
            });
        } catch (RuntimeException e) {
            log.warn("頌經工作 {} 失敗", jobId, e);
            String message = e instanceof AudioTool.AudioToolException || e instanceof IllegalStateException || e instanceof IllegalArgumentException
                ? e.getMessage() : "處理失敗：" + e.getClass().getSimpleName();
            tx.executeWithoutResult(s -> jobs.findById(jobId).ifPresent(j -> j.fail(message)));
        } finally {
            progress.remove(jobId);
        }
    }

    private List<ProgramWork> plans(ChantJob job) {
        List<Long> ids = mapper.readValue(job.getProgramIds(), new TypeReference<List<Long>>() { });
        List<SlotInfo> infos = slots.of(job.getYear());
        List<ProgramWork> out = new ArrayList<>();
        for (Long id : ids) {
            ChantProgram p = programs.findById(id).orElseThrow(() -> new IllegalStateException("找不到要匯出的燈種"));
            SlotInfo info = infos.stream().filter(i -> i.slot().equals(p.slot())).findFirst()
                .orElseThrow(() -> new IllegalStateException("找不到要匯出的燈種"));
            out.add(new ProgramWork(info, plan(p)));
        }
        return out;
    }

    /** 一燈要接的東西：片頭、各段（照順序，套剪輯清單）、片尾。 */
    Plan plan(ChantProgram p) {
        List<Source> sources = new ArrayList<>();
        if (p.getIntroAssetId() != null) {
            sources.add(source(assets.findById(p.getIntroAssetId()).orElseThrow(), EditList.NONE, "片頭"));
        }
        List<ChantSegment> list = segments.findByProgramIdOrderByPositionAscIdAsc(p.getId());
        for (int i = 0; i < list.size(); i++) {
            ChantSegment seg = list.get(i);
            AudioAsset a = assets.findById(seg.getAssetId()).orElseThrow();
            sources.add(source(a, mapper.readValue(seg.getEdit(), EditList.class), "第 " + (i + 1) + " 段"));
        }
        if (p.getOutroAssetId() != null) {
            sources.add(source(assets.findById(p.getOutroAssetId()).orElseThrow(), EditList.NONE, "片尾"));
        }
        return new Plan(sources, p.getJoin().toJoin(), p.getTargetLufs().doubleValue());
    }

    private Source source(AudioAsset a, EditList edit, String label) {
        return new Source(a.getId(), storage.resolve(a.getPath()), a.getDurationMs(), edit, label + "（" + a.getOriginalFilename() + "）");
    }

    private List<JobFile> export(Work work) {
        ChantJob job = work.job();
        Path dir = storage.jobDir(job.getYear(), job.getId());
        Consumer<Long> tick = ticker(job.getId(), work.programs().stream().mapToLong(w -> renderer.workMs(w.plan(), w.plan().lengthMs())).sum());
        List<JobFile> files = new ArrayList<>();
        for (ProgramWork w : work.programs()) {
            if (w.plan().sources().isEmpty()) {
                throw new IllegalStateException(w.slot().name() + "還沒有錄音");
            }
            String name = ExportNames.mp3(w.slot().number(), w.slot().name(), job.getYear(), job.isNumericNames());
            Path out = dir.resolve(name);
            AudioCommands.Tags tags = ExportNames.tags(w.slot().number(), w.slot().name(), job.getYear(), work.templeName());
            long[] length = new long[1];
            storage.writeAtomically(out, part -> length[0] = renderer.render(w.plan(), tags, part, tick));
            files.add(new JobFile(name, storage.root().relativize(out).toString(), size(out), length[0], w.slot().slot().key(), List.of()));
        }
        if (job.isAllLamps()) {
            String folder = ExportNames.zipFolder(job.getYear());
            Path zip = dir.resolve(folder + ".zip");
            storage.writeAtomically(zip, part -> zip(part, folder, files));
            files.addFirst(new JobFile(zip.getFileName().toString(), storage.root().relativize(zip).toString(), size(zip),
                files.stream().mapToLong(JobFile::durationMs).sum(), null, List.of()));
        }
        return files;
    }

    private List<JobFile> seams(Work work) {
        ChantJob job = work.job();
        ProgramWork w = work.programs().getFirst();
        Path out = storage.jobDir(job.getYear(), job.getId()).resolve(ExportNames.seams(w.slot().name(), job.getYear()));
        long estimate = (w.plan().sources().size() - 1) * (2 * ChantRenderer.SEAM_WINDOW_MS + ChantRenderer.SEAM_SEPARATOR_MS);
        Consumer<Long> tick = ticker(job.getId(), renderer.workMs(w.plan(), Math.max(estimate, 1)));
        List<List<Mark>> marks = new ArrayList<>();
        storage.writeAtomically(out, part -> marks.add(renderer.renderSeams(w.plan(), part, tick)));
        long length = marks.getFirst().isEmpty() ? 0 : marks.getFirst().getLast().atMs() + ChantRenderer.SEAM_WINDOW_MS;
        return List.of(new JobFile(out.getFileName().toString(), storage.root().relativize(out).toString(), size(out), length,
            w.slot().slot().key(), marks.getFirst()));
    }

    /** MP3 已經壓縮過，ZIP 不再壓（NO_COMPRESSION），只是包起來；檔名用 UTF-8（Windows、macOS 都看得懂中文）。 */
    private void zip(Path target, String folder, List<JobFile> files) throws IOException {
        try (OutputStream os = Files.newOutputStream(target); ZipOutputStream zip = new ZipOutputStream(os)) {
            zip.setLevel(Deflater.NO_COMPRESSION);
            for (JobFile f : files) {
                zip.putNextEntry(new ZipEntry(folder + "/" + f.name()));
                Files.copy(storage.resolve(f.path()), zip);
                zip.closeEntry();
            }
        }
    }

    private Consumer<Long> ticker(long jobId, long totalMs) {
        AtomicLong done = new AtomicLong();
        long total = Math.max(1, totalMs);
        return ms -> progress.put(jobId, Math.min(0.99, done.addAndGet(ms) / (double) total));
    }

    private static long size(Path p) {
        try {
            return Files.size(p);
        } catch (IOException e) {
            return 0;
        }
    }

    /** 每年只留最近 KEEP_EXPORTS_PER_YEAR 次匯出的檔案；試聽接縫每燈只留最新一次。 */
    private void prune(int year) {
        List<ChantJob> done = jobs.findByYearAndKindOrderByIdDesc(year, ChantJob.Kind.EXPORT).stream()
            .filter(j -> j.getStatus() == ChantJob.Status.DONE).toList();
        done.stream().skip(KEEP_EXPORTS_PER_YEAR).forEach(this::expire);
        Set<String> seen = new HashSet<>();
        jobs.findByYearAndKindOrderByIdDesc(year, ChantJob.Kind.SEAMS).stream()
            .filter(j -> j.getStatus() == ChantJob.Status.DONE)
            .filter(j -> !seen.add(j.getProgramIds()))
            .forEach(this::expire);
    }

    private void expire(ChantJob job) {
        storage.deleteQuietly(storage.jobDir(job.getYear(), job.getId()));
        job.expire();
    }

    public List<JobFile> files(ChantJob job) {
        return mapper.readValue(job.getFiles(), new TypeReference<List<JobFile>>() { });
    }

    @Override
    public void destroy() {
        executor.shutdownNow();
    }
}
