package tw.temple.admin.chant;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * 一段錄音的非破壞式剪輯清單：剪頭（trimStartMs）、剪尾（trimEndMs，留到哪裡）、刪除的區間（cuts）。時間都是原始檔上的毫秒。
 * 原始檔不動；試聽與匯出時 {@link AudioCommands} 照 {@link #keepRanges} 從原始檔取出要留的部分接起來。
 * denoise 是第二步（一鍵降噪）預留的欄位，這一版只接受 null。之後的欄位也加在這裡，存在 chant_segments.edit（JSON）。
 */
public record EditList(Long trimStartMs, Long trimEndMs, List<Range> cuts, String denoise) {

    /** 剪完至少要留這麼長，免得整段被剪光。 */
    public static final long MIN_KEPT_MS = 1_000;
    public static final EditList NONE = new EditList(null, null, List.of(), null);

    public record Range(long startMs, long endMs) {
        public long length() {
            return endMs - startMs;
        }
    }

    public EditList {
        cuts = cuts == null ? List.of() : List.copyOf(cuts);
    }

    /** 沒有任何剪輯（不叫 isEmpty，免得 Jackson 把它當成欄位存進 JSON）。 */
    public boolean unedited() {
        return trimStartMs == null && trimEndMs == null && cuts.isEmpty() && denoise == null;
    }

    /**
     * 檢查並整理：剪頭剪尾夾在檔案長度內、刪除區間排序並合併重疊、丟掉落在剪掉範圍外的部分。
     * 剪頭是 0、剪尾是檔尾就存 null，讓「沒剪」只有一種寫法。不合理（剩不到 1 秒、降噪不是 null）丟 IllegalArgumentException。
     */
    public EditList normalized(long durationMs) {
        if (denoise != null) {
            throw new IllegalArgumentException("這一版還不能降噪");
        }
        long start = clamp(trimStartMs == null ? 0 : trimStartMs, durationMs);
        long end = clamp(trimEndMs == null ? durationMs : trimEndMs, durationMs);
        if (end - start < MIN_KEPT_MS) {
            throw new IllegalArgumentException("剪頭剪尾之後至少要留 1 秒");
        }
        List<Range> merged = new ArrayList<>();
        cuts.stream()
            .map(c -> new Range(Math.max(start, Math.min(c.startMs(), c.endMs())), Math.min(end, Math.max(c.startMs(), c.endMs()))))
            .filter(c -> c.length() > 0)
            .sorted(Comparator.comparingLong(Range::startMs))
            .forEach(c -> {
                Range last = merged.isEmpty() ? null : merged.getLast();
                if (last != null && c.startMs() <= last.endMs()) {
                    merged.set(merged.size() - 1, new Range(last.startMs(), Math.max(last.endMs(), c.endMs())));
                } else {
                    merged.add(c);
                }
            });
        EditList result = new EditList(start == 0 ? null : start, end == durationMs ? null : end, merged, null);
        if (result.editedDurationMs(durationMs) < MIN_KEPT_MS) {
            throw new IllegalArgumentException("剪完至少要留 1 秒");
        }
        return result;
    }

    /** 原始檔上要留下來的區間，依時間排序。清單要先 {@link #normalized}。 */
    public List<Range> keepRanges(long durationMs) {
        long start = trimStartMs == null ? 0 : trimStartMs;
        long end = trimEndMs == null ? durationMs : trimEndMs;
        List<Range> keep = new ArrayList<>();
        long cursor = start;
        for (Range cut : cuts) {
            if (cut.startMs() > cursor) {
                keep.add(new Range(cursor, cut.startMs()));
            }
            cursor = Math.max(cursor, cut.endMs());
        }
        if (end > cursor) {
            keep.add(new Range(cursor, end));
        }
        return keep;
    }

    public long editedDurationMs(long durationMs) {
        return keepRanges(durationMs).stream().mapToLong(Range::length).sum();
    }

    /** 剪完的時間軸上，每個刪除點（兩個保留區間接起來的地方）在第幾毫秒；給「聽刪除點前後」用。 */
    public List<Long> joinPointsMs(long durationMs) {
        List<Long> points = new ArrayList<>();
        long at = 0;
        List<Range> keep = keepRanges(durationMs);
        for (int i = 0; i < keep.size() - 1; i++) {
            at += keep.get(i).length();
            points.add(at);
        }
        return points;
    }

    /** 把剪完時間軸上的 [fromMs, toMs) 換回原始檔上的區間（可能跨過刪除點而分成好幾塊）。 */
    public List<Range> window(long durationMs, long fromMs, long toMs) {
        List<Range> out = new ArrayList<>();
        long at = 0;
        for (Range keep : keepRanges(durationMs)) {
            long s = Math.max(fromMs, at);
            long e = Math.min(toMs, at + keep.length());
            if (e > s) {
                out.add(new Range(keep.startMs() + (s - at), keep.startMs() + (e - at)));
            }
            at += keep.length();
        }
        return out;
    }

    private static long clamp(long value, long durationMs) {
        return Math.max(0, Math.min(durationMs, value));
    }
}
