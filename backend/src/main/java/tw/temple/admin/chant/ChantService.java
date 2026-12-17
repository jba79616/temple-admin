package tw.temple.admin.chant;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tw.temple.admin.audit.AuditService;
import tw.temple.admin.chant.ChantDtos.AssetView;
import tw.temple.admin.chant.ChantDtos.FileView;
import tw.temple.admin.chant.ChantDtos.JobView;
import tw.temple.admin.chant.ChantDtos.SegmentView;
import tw.temple.admin.chant.ChantDtos.SettingsInput;
import tw.temple.admin.chant.ChantDtos.SlotView;
import tw.temple.admin.chant.ChantDtos.UploadResult;
import tw.temple.admin.chant.ChantDtos.YearView;
import tw.temple.admin.chant.ChantSlots.SlotInfo;
import tw.temple.admin.chant.ChantUploads.Received;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.user.User;

/**
 * 頌經錄音：每年每格的片頭、各段、片尾、排序、剪輯清單與接法。所有異動寫 audit_logs；排序、剪輯、設定、刪除帶樂觀鎖 version。
 * 音檔處理都在 {@link ChantJobs} / {@link ChantRenderer}（ffmpeg），這裡只管資料。
 */
@Service
public class ChantService {

    public static final int MIN_YEAR = 1990;
    public static final int MAX_YEAR = 2200;
    private static final String STALE = "這筆資料剛被別人改過，請重新整理後再操作";

    public enum Part { INTRO, OUTRO }

    private final ChantSlots slots;
    private final ChantProgramRepository programs;
    private final ChantTemplateRepository templates;
    private final ChantSegmentRepository segments;
    private final AudioAssetRepository assets;
    private final ChantJobRepository jobRepo;
    private final ChantJobs jobs;
    private final AudioStorage storage;
    private final AuditService audit;
    private final ObjectMapper mapper;
    private final TempleClock clock;

    public ChantService(ChantSlots slots, ChantProgramRepository programs, ChantTemplateRepository templates, ChantSegmentRepository segments,
                        AudioAssetRepository assets, ChantJobRepository jobRepo, ChantJobs jobs, AudioStorage storage, AuditService audit,
                        ObjectMapper mapper, TempleClock clock) {
        this.slots = slots;
        this.programs = programs;
        this.templates = templates;
        this.segments = segments;
        this.assets = assets;
        this.jobRepo = jobRepo;
        this.jobs = jobs;
        this.storage = storage;
        this.audit = audit;
        this.mapper = mapper;
        this.clock = clock;
    }

    // ---- 讀 ----

    @Transactional(readOnly = true)
    public YearView year(int year) {
        requireYear(year);
        List<ChantJob> exports = jobRepo.findByYearAndKindOrderByIdDesc(year, ChantJob.Kind.EXPORT);
        List<ChantJob> seams = jobRepo.findByYearAndKindOrderByIdDesc(year, ChantJob.Kind.SEAMS);
        List<SlotView> views = slots.of(year).stream().map(info -> slotView(year, info, exports, seams)).toList();
        return new YearView(year, views, exports.stream().limit(5).map(this::jobView).toList(), storage.root().toString(), storage.problem(),
            jobs.ffmpegVersion());
    }

    @Transactional(readOnly = true)
    public SlotView slot(int year, Slot slot) {
        return slotView(year, slots.find(year, slot), jobRepo.findByYearAndKindOrderByIdDesc(year, ChantJob.Kind.EXPORT),
            jobRepo.findByYearAndKindOrderByIdDesc(year, ChantJob.Kind.SEAMS));
    }

    @Transactional(readOnly = true)
    public AudioAsset asset(long id) {
        return assets.findById(id).orElseThrow(() -> ApiException.notFound("找不到這個音檔"));
    }

    @Transactional(readOnly = true)
    public ChantSegment segment(long id) {
        return segments.findById(id).orElseThrow(() -> ApiException.notFound("找不到這一段，可能已經被刪除"));
    }

    @Transactional(readOnly = true)
    public EditList editOf(ChantSegment segment) {
        return mapper.readValue(segment.getEdit(), EditList.class);
    }

    @Transactional(readOnly = true)
    public JobView job(long id) {
        return jobView(jobEntity(id));
    }

    @Transactional(readOnly = true)
    public ChantJob jobEntity(long id) {
        return jobRepo.findById(id).orElseThrow(() -> ApiException.notFound("找不到這次匯出"));
    }

    // ---- 上傳 ----

    /** 上傳一段錄音到某年某格。同一個檔（sha256）在這一格已經有了就不重複加入，回傳 duplicate；用在別的年度或燈種只提示。 */
    @Transactional
    public UploadResult addRecording(int year, Slot slot, Received file, User actor) {
        requireYear(year);
        slots.find(year, slot);
        ChantProgram program = ensureProgram(year, slot);
        Optional<AudioAsset> existing = assets.findBySha256(file.sha256());
        AudioAsset asset = existing.orElseGet(() -> saveAsset(file, AudioAsset.Kind.RECORDING, AudioStorage.originalsFolder(year), actor));
        if (existing.isPresent()) {
            storage.deleteQuietly(file.temp());
            Optional<ChantSegment> same = segments.findByProgramIdAndAssetId(program.getId(), asset.getId());
            if (same.isPresent()) {
                int n = segments.findByProgramIdOrderByPositionAscIdAsc(program.getId()).indexOf(same.get()) + 1;
                return new UploadResult(slot(year, slot), same.get().getId(), true,
                    "「" + file.filename() + "」跟第 " + n + " 段（" + asset.getOriginalFilename() + "）是同一個檔，已經上傳過了，沒有重複加入");
            }
        }
        List<ChantSegment> list = new ArrayList<>(segments.findByProgramIdOrderByPositionAscIdAsc(program.getId()));
        ChantSegment segment = segments.save(new ChantSegment(program.getId(), asset.getId(), list.size() + 1, actor.getId()));
        list.add(segment);
        if (!program.isManualOrder()) {
            sortByRecording(list);
        }
        audit.record("chant_segments", segment.getId(), "INSERT", null, segmentSnapshot(program, segment, asset), actor);
        afterCommit(() -> jobs.ensurePreview(asset));
        String notice = existing.isPresent() ? alsoUsedIn(asset, program) : null;
        return new UploadResult(slot(year, slot), segment.getId(), false, notice);
    }

    /** 換片頭或片尾；同時存成這一格的樣板，明年開新年度自動帶入。 */
    @Transactional
    public SlotView setPart(int year, Slot slot, Part part, Received file, User actor) {
        requireYear(year);
        slots.find(year, slot);
        ChantProgram program = ensureProgram(year, slot);
        Optional<AudioAsset> existing = assets.findBySha256(file.sha256());
        AudioAsset asset = existing.orElseGet(() -> saveAsset(file, AudioAsset.Kind.TEMPLATE, AudioStorage.TEMPLATES_FOLDER, actor));
        if (existing.isPresent()) {
            storage.deleteQuietly(file.temp());
        }
        Map<String, Object> before = program.snapshot();
        if (part == Part.INTRO) {
            program.setIntroAssetId(asset.getId());
        } else {
            program.setOutroAssetId(asset.getId());
        }
        saveProgramAndTemplate(program, before, actor);
        afterCommit(() -> jobs.ensurePreview(asset));
        return slot(year, slot);
    }

    @Transactional
    public SlotView clearPart(int year, Slot slot, Part part, int version, User actor) {
        ChantProgram program = existingProgram(year, slot);
        requireVersion(program, version);
        Map<String, Object> before = program.snapshot();
        if (part == Part.INTRO) {
            program.setIntroAssetId(null);
        } else {
            program.setOutroAssetId(null);
        }
        saveProgramAndTemplate(program, before, actor);
        return slot(year, slot);
    }

    // ---- 排序、設定、剪輯、刪除 ----

    @Transactional
    public SlotView settings(int year, Slot slot, SettingsInput input, User actor) {
        requireYear(year);
        slots.find(year, slot);
        ChantProgram program = ensureProgram(year, slot);
        requireVersion(program, input.version());
        Map<String, Object> before = program.snapshot();
        program.setJoin(new JoinSettings(input.joinMode(), input.gapMs(), input.fadeMs(), input.crossfadeMs()));
        saveProgramAndTemplate(program, before, actor);
        return slot(year, slot);
    }

    /** 手動排序（↑↓）：之後新上傳的接在最後，不再自動排。segmentIds 要剛好是這一格現有的段。 */
    @Transactional
    public SlotView reorder(int year, Slot slot, int version, List<Long> segmentIds, User actor) {
        ChantProgram program = existingProgram(year, slot);
        requireVersion(program, version);
        List<ChantSegment> list = segments.findByProgramIdOrderByPositionAscIdAsc(program.getId());
        Map<Long, ChantSegment> byId = list.stream().collect(Collectors.toMap(ChantSegment::getId, Function.identity()));
        if (segmentIds.size() != list.size() || !byId.keySet().equals(new HashSet<>(segmentIds))) {
            throw ApiException.conflict(STALE);
        }
        List<Long> before = list.stream().map(ChantSegment::getId).toList();
        for (int i = 0; i < segmentIds.size(); i++) {
            byId.get(segmentIds.get(i)).setPosition(i + 1);
        }
        program.setManualOrder(true);
        program.touch();
        audit.record("chant_programs", program.getId(), "UPDATE", Map.of("order", before), Map.of("order", segmentIds, "manualOrder", true), actor);
        return slot(year, slot);
    }

    /** 回到自動排序（錄音時間 → 檔名數字 → 修改時間）。 */
    @Transactional
    public SlotView autoOrder(int year, Slot slot, int version, User actor) {
        ChantProgram program = existingProgram(year, slot);
        requireVersion(program, version);
        List<ChantSegment> list = new ArrayList<>(segments.findByProgramIdOrderByPositionAscIdAsc(program.getId()));
        List<Long> before = list.stream().map(ChantSegment::getId).toList();
        sortByRecording(list);
        program.setManualOrder(false);
        program.touch();
        List<Long> after = list.stream().sorted(Comparator.comparingInt(ChantSegment::getPosition)).map(ChantSegment::getId).toList();
        audit.record("chant_programs", program.getId(), "UPDATE", Map.of("order", before), Map.of("order", after, "manualOrder", false), actor);
        return slot(year, slot);
    }

    /** 存剪輯清單（非破壞式，原始檔不動）。空清單就是回到原始錄音。 */
    @Transactional
    public SlotView edit(long segmentId, int version, EditList edit, User actor) {
        ChantSegment segment = segment(segmentId);
        ChantProgram program = programs.findById(segment.getProgramId()).orElseThrow();
        requireVersion(program, version);
        AudioAsset asset = asset(segment.getAssetId());
        EditList normalized;
        try {
            normalized = edit.normalized(asset.getDurationMs());
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest(e.getMessage());
        }
        String before = segment.getEdit();
        String after = mapper.writeValueAsString(normalized.unedited() ? EditList.NONE : normalized);
        segment.setEdit(after);
        program.touch();
        audit.record("chant_segments", segment.getId(), "UPDATE", Map.of("edit", mapper.readTree(before)), Map.of("edit", mapper.readTree(after)), actor);
        return slot(program.getYear(), program.slot());
    }

    /**
     * 刪掉一段（只有管理員）。原始檔沒有別的年度、燈種或片頭片尾在用時，連檔案一起刪掉（交易成功後才刪檔）。
     */
    @Transactional
    public SlotView delete(long segmentId, int version, User actor) {
        ChantSegment segment = segment(segmentId);
        ChantProgram program = programs.findById(segment.getProgramId()).orElseThrow();
        requireVersion(program, version);
        AudioAsset asset = asset(segment.getAssetId());
        Map<String, Object> before = segmentSnapshot(program, segment, asset);
        segments.delete(segment);
        segments.flush();
        List<ChantSegment> rest = segments.findByProgramIdOrderByPositionAscIdAsc(program.getId());
        for (int i = 0; i < rest.size(); i++) {
            rest.get(i).setPosition(i + 1);
        }
        program.touch();
        boolean orphan = segments.countByAssetId(asset.getId()) == 0
            && !programs.existsByIntroAssetIdOrOutroAssetId(asset.getId(), asset.getId())
            && !templates.existsByIntroAssetIdOrOutroAssetId(asset.getId(), asset.getId());
        before.put("fileDeleted", orphan);
        audit.record("chant_segments", segment.getId(), "DELETE", before, null, actor);
        if (orphan) {
            audit.record("audio_assets", asset.getId(), "DELETE", asset.snapshot(), null, actor);
            assets.delete(asset);
            Path file = storage.resolve(asset.getPath());
            long id = asset.getId();
            afterCommit(() -> {
                storage.deleteQuietly(file);
                storage.deleteQuietly(storage.preview(id));
                storage.deleteQuietly(storage.peaks(id));
            });
        }
        return slot(program.getYear(), program.slot());
    }

    // ---- 匯出與試聽接縫 ----

    /** 建一個匯出工作；slotKeys 是 null 時匯出這一年所有有錄音的格。交易成功後才排進佇列。 */
    @Transactional
    public JobView startExport(int year, List<String> slotKeys, boolean numericNames, User actor) {
        requireYear(year);
        List<SlotInfo> infos = slots.of(year);
        List<Long> ids = new ArrayList<>();
        for (SlotInfo info : infos) {
            if (slotKeys != null && !slotKeys.contains(info.slot().key())) {
                continue;
            }
            Optional<ChantProgram> p = programs.findByYearAndLightTypeIdAndCategory(year, info.slot().lightTypeId(), info.slot().category());
            boolean hasRecordings = p.isPresent() && !segments.findByProgramIdOrderByPositionAscIdAsc(p.get().getId()).isEmpty();
            if (hasRecordings) {
                ids.add(p.get().getId());
            } else if (slotKeys != null) {
                throw ApiException.badRequest(info.name() + "還沒有錄音，不能匯出");
            }
        }
        if (ids.isEmpty()) {
            throw ApiException.badRequest("這一年還沒有任何錄音，不能匯出");
        }
        return startJob(ChantJob.Kind.EXPORT, year, ids, numericNames, slotKeys == null, actor);
    }

    @Transactional
    public JobView startSeams(int year, Slot slot, User actor) {
        ChantProgram program = existingProgram(year, slot);
        int pieces = segments.findByProgramIdOrderByPositionAscIdAsc(program.getId()).size()
            + (program.getIntroAssetId() == null ? 0 : 1) + (program.getOutroAssetId() == null ? 0 : 1);
        if (pieces < 2) {
            throw ApiException.badRequest("至少要有兩段（含片頭片尾）才有接縫可以聽");
        }
        return startJob(ChantJob.Kind.SEAMS, year, List.of(program.getId()), false, false, actor);
    }

    private JobView startJob(ChantJob.Kind kind, int year, List<Long> programIds, boolean numericNames, boolean allLamps, User actor) {
        ChantJob job = jobRepo.save(new ChantJob(kind, year, mapper.writeValueAsString(programIds), numericNames, allLamps, actor.getId()));
        audit.record("chant_jobs", job.getId(), "INSERT", null,
            Map.of("kind", kind, "year", year, "programIds", programIds, "numericNames", numericNames, "allLamps", allLamps), actor);
        long id = job.getId();
        afterCommit(() -> jobs.submit(id));
        return jobView(job);
    }

    // ---- 內部 ----

    private ChantProgram ensureProgram(int year, Slot slot) {
        return programs.findByYearAndLightTypeIdAndCategory(year, slot.lightTypeId(), slot.category())
            .orElseGet(() -> programs.saveAndFlush(new ChantProgram(year, slot,
                templates.findByLightTypeIdAndCategory(slot.lightTypeId(), slot.category()).orElse(null))));
    }

    private ChantProgram existingProgram(int year, Slot slot) {
        requireYear(year);
        return programs.findByYearAndLightTypeIdAndCategory(year, slot.lightTypeId(), slot.category())
            .orElseThrow(() -> ApiException.notFound("這一年這種燈還沒有錄音"));
    }

    /** 片頭、片尾、接法改了：這一年的設定與這一格的樣板一起更新。 */
    private void saveProgramAndTemplate(ChantProgram program, Map<String, Object> before, User actor) {
        program.touch();
        audit.record("chant_programs", program.getId(), "UPDATE", before, program.snapshot(), actor);
        Slot slot = program.slot();
        ChantTemplate template = templates.findByLightTypeIdAndCategory(slot.lightTypeId(), slot.category())
            .orElseGet(() -> templates.save(new ChantTemplate(slot)));
        Map<String, Object> templateBefore = template.snapshot();
        template.copyFrom(program);
        templates.flush();
        audit.record("chant_templates", template.getId(), "UPDATE", templateBefore, template.snapshot(), actor);
    }

    private AudioAsset saveAsset(Received file, AudioAsset.Kind kind, String folder, User actor) {
        String path = storage.keep(file.temp(), folder, AudioStorage.extensionOf(file.filename()));
        Path kept = storage.resolve(path);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    if (status != STATUS_COMMITTED) {
                        storage.deleteQuietly(kept);
                    }
                }
            });
        }
        OffsetDateTime modified = file.lastModified() == null ? null
            : Instant.ofEpochMilli(file.lastModified()).atZone(clock.zone()).toOffsetDateTime();
        return assets.save(new AudioAsset(kind, path, file.filename(), file.size(), file.sha256(), file.probe(), modified, actor.getId()));
    }

    private void sortByRecording(List<ChantSegment> list) {
        Map<Long, AudioAsset> byId = assets.findAllById(list.stream().map(ChantSegment::getAssetId).toList()).stream()
            .collect(Collectors.toMap(AudioAsset::getId, Function.identity()));
        list.sort(Comparator.comparing(s -> byId.get(s.getAssetId()), RecordingOrder.ASSETS));
        for (int i = 0; i < list.size(); i++) {
            list.get(i).setPosition(i + 1);
        }
    }

    private String alsoUsedIn(AudioAsset asset, ChantProgram current) {
        List<String> where = new ArrayList<>();
        for (ChantSegment s : segments.findByAssetId(asset.getId())) {
            if (s.getProgramId().equals(current.getId())) {
                continue;
            }
            programs.findById(s.getProgramId()).ifPresent(p -> where.add(
                "民國" + ExportNames.rocYear(p.getYear()) + "年" + slots.of(p.getYear()).stream().filter(i -> i.slot().equals(p.slot()))
                    .map(SlotInfo::name).findFirst().orElse("")));
        }
        return where.isEmpty() ? null : "「" + asset.getOriginalFilename() + "」也用在" + String.join("、", where) + "，請確認沒有傳錯";
    }

    private Map<String, Object> segmentSnapshot(ChantProgram program, ChantSegment segment, AudioAsset asset) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("year", program.getYear());
        m.put("slot", program.slot().key());
        m.put("position", segment.getPosition());
        m.put("edit", mapper.readTree(segment.getEdit()));
        m.putAll(asset.snapshot());
        return m;
    }

    private static void requireVersion(ChantProgram program, Integer version) {
        if (version == null || version != program.getVersion()) {
            throw ApiException.conflict(STALE);
        }
    }

    private static void requireYear(int year) {
        if (year < MIN_YEAR || year > MAX_YEAR) {
            throw ApiException.badRequest("年度超出範圍");
        }
    }

    private static void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private SlotView slotView(int year, SlotInfo info, List<ChantJob> exports, List<ChantJob> seams) {
        Slot slot = info.slot();
        Optional<ChantProgram> found = programs.findByYearAndLightTypeIdAndCategory(year, slot.lightTypeId(), slot.category());
        if (found.isEmpty()) {
            ChantTemplate t = templates.findByLightTypeIdAndCategory(slot.lightTypeId(), slot.category()).orElse(null);
            JoinSettings join = t == null ? JoinSettings.defaults() : t.getJoin();
            AssetView intro = t == null ? null : assetView(t.getIntroAssetId());
            AssetView outro = t == null ? null : assetView(t.getOutroAssetId());
            long total = AudioCommands.joinedLengthMs(Stream.of(intro, outro).filter(Objects::nonNull)
                .map(AssetView::durationMs).toList(), join.toJoin());
            return new SlotView(slot.key(), info.name(), info.number(), null, 0, join.getMode(), join.getGapMs(), join.getFadeMs(),
                join.getCrossfadeMs(), ChantProgram.DEFAULT_TARGET_LUFS.doubleValue(), false, intro, outro, List.of(), total, null, null);
        }
        ChantProgram p = found.get();
        List<SegmentView> segs = new ArrayList<>();
        List<Long> lengths = new ArrayList<>();
        AssetView intro = assetView(p.getIntroAssetId());
        AssetView outro = assetView(p.getOutroAssetId());
        if (intro != null) {
            lengths.add(intro.durationMs());
        }
        for (ChantSegment s : segments.findByProgramIdOrderByPositionAscIdAsc(p.getId())) {
            AssetView a = assetView(s.getAssetId());
            EditList edit = editOf(s);
            long edited = edit.editedDurationMs(a.durationMs());
            segs.add(new SegmentView(s.getId(), s.getPosition(), a, edit, edited, edit.joinPointsMs(a.durationMs())));
            lengths.add(edited);
        }
        if (outro != null) {
            lengths.add(outro.durationMs());
        }
        JobView lastExport = exports.stream().filter(j -> containsProgram(j, p.getId())).findFirst().map(this::jobView).orElse(null);
        JobView lastSeams = seams.stream().filter(j -> programIds(j).equals(List.of(p.getId()))).findFirst().map(this::jobView).orElse(null);
        JoinSettings join = p.getJoin();
        return new SlotView(slot.key(), info.name(), info.number(), p.getId(), p.getVersion(), join.getMode(), join.getGapMs(), join.getFadeMs(),
            join.getCrossfadeMs(), p.getTargetLufs().doubleValue(), p.isManualOrder(), intro, outro, segs,
            AudioCommands.joinedLengthMs(lengths, join.toJoin()), lastExport, lastSeams);
    }

    private boolean containsProgram(ChantJob job, long programId) {
        return programIds(job).contains(programId);
    }

    private List<Long> programIds(ChantJob job) {
        return mapper.readValue(job.getProgramIds(), new TypeReference<List<Long>>() { });
    }

    private AssetView assetView(Long id) {
        if (id == null) {
            return null;
        }
        AudioAsset a = assets.findById(id).orElse(null);
        if (a == null) {
            return null;
        }
        boolean missing = !Files.exists(storage.resolve(a.getPath()));
        if (!missing) {
            jobs.ensurePreview(a);
        }
        return new AssetView(a.getId(), a.getOriginalFilename(), a.getDurationMs(), a.getSizeBytes(), a.getCodec(), a.getSampleRate(),
            a.getChannels(), a.getRecordedAt(), a.getFileModifiedAt(), jobs.previewReady(a.getId()), missing);
    }

    JobView jobView(ChantJob j) {
        List<ChantJobs.JobFile> files = jobs.files(j);
        List<FileView> views = new ArrayList<>();
        for (int i = 0; i < files.size(); i++) {
            ChantJobs.JobFile f = files.get(i);
            views.add(new FileView(i, f.name(), f.sizeBytes(), f.durationMs(), f.slot(), f.marks()));
        }
        List<String> slotKeys = programIds(j).stream().map(programs::findById).flatMap(Optional::stream).map(p -> p.slot().key()).toList();
        return new JobView(j.getId(), j.getKind(), j.getYear(), j.getStatus(), jobs.progressOf(j.getId()), j.getMessage(), j.isNumericNames(),
            j.isAllLamps(), slotKeys, views, j.getCreatedAt(), j.getFinishedAt());
    }
}
