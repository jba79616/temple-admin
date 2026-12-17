package tw.temple.admin.chant;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.OffsetDateTime;
import java.util.List;
import tw.temple.admin.chant.ChantRenderer.Mark;

public final class ChantDtos {

    private ChantDtos() {
    }

    /** missing：DB 有紀錄但資料夾裡找不到檔案（例如只還原了 DB）。 */
    public record AssetView(long id, String filename, long durationMs, long sizeBytes, String codec, Integer sampleRate, Integer channels,
                            OffsetDateTime recordedAt, OffsetDateTime fileModifiedAt, boolean previewReady, boolean missing) {
    }

    /** joinPointsMs：剪完的時間軸上每個刪除點的位置，給「聽刪除點前後」。 */
    public record SegmentView(long id, int position, AssetView asset, EditList edit, long editedMs, List<Long> joinPointsMs) {
    }

    public record FileView(int index, String name, long sizeBytes, long durationMs, String slot, List<Mark> marks) {
    }

    public record JobView(long id, ChantJob.Kind kind, int year, ChantJob.Status status, Double progress, String message, boolean numericNames,
                          boolean allLamps, List<String> slots, List<FileView> files, OffsetDateTime createdAt, OffsetDateTime finishedAt) {
    }

    /** 一格（一種燈）的卡片。programId 是 null 表示這一年還沒動過這一格（version 0、設定是樣板的）。 */
    public record SlotView(String slot, String name, int number, Long programId, int version, JoinMode joinMode, int gapMs, int fadeMs,
                           int crossfadeMs, double targetLufs, boolean manualOrder, AssetView intro, AssetView outro,
                           List<SegmentView> segments, long totalMs, JobView lastExport, JobView lastSeams) {
    }

    public record YearView(int year, List<SlotView> slots, List<JobView> exports, String audioDir, String storageProblem, String ffmpeg) {
    }

    public record UploadResult(SlotView slot, Long segmentId, boolean duplicate, String notice) {
    }

    public record VersionInput(@NotNull Integer version) {
    }

    public record OrderInput(@NotNull Integer version, @NotNull List<Long> segmentIds) {
    }

    public record SettingsInput(@NotNull Integer version, @NotNull JoinMode joinMode, @Min(0) @Max(JoinSettings.MAX_MS) int gapMs,
                                @Min(0) @Max(5_000) int fadeMs, @Min(100) @Max(JoinSettings.MAX_MS) int crossfadeMs) {
    }

    public record EditInput(@NotNull Integer version, @NotNull EditList edit) {
    }

    /** edit 是 null 時用存好的剪輯清單。 */
    public record ClipInput(EditList edit, long atMs, long beforeMs, long afterMs) {
    }

    /** slots 是 null 時匯出這一年所有有錄音的燈種。 */
    public record ExportInput(int year, List<String> slots, boolean numericNames) {
    }

    public record SeamsInput(int year, @NotNull String slot) {
    }
}
