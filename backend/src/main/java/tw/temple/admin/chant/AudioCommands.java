package tw.temple.admin.chant;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.StringJoiner;
import tw.temple.admin.chant.EditList.Range;

/**
 * 所有 ffmpeg / ffprobe 的參數都在這裡（不含執行檔本身，執行檔由 {@link AudioTool} 決定）。
 * 音訊處理全部交給 ffmpeg，Java 這邊只組參數、讀結果；要調音質、響度、淡入淡出長度，都改這個類別的常數。
 */
public final class AudioCommands {

    /** 成品：MP3 128k CBR、44.1 kHz 立體聲，舊音響、車用音響都能播；ID3v2.3（部分舊播放器不認 v2.4）。 */
    public static final int SAMPLE_RATE = 44_100;
    public static final String EXPORT_BITRATE = "128k";
    /** 試聽檔：96k 單聲道 MP3，手機也聽得順；可以重建。 */
    public static final String PREVIEW_BITRATE = "96k";
    /** loudnorm 的真峰值上限與響度範圍；目標響度（預設 -16 LUFS）存在每一燈的 chant_programs.target_lufs。 */
    public static final double TRUE_PEAK = -1.5;
    public static final double LOUDNESS_RANGE = 11;
    /** 刪除點兩邊各淡 15 毫秒，避免「啪」一聲。 */
    public static final long CUT_FADE_MS = 15;
    /** 波形：每秒 50 點（8 kHz 下每 160 個取樣取一個峰值）。 */
    public static final int PEAKS_PER_SECOND = 50;
    private static final int PEAKS_RATE = 8_000;

    private AudioCommands() {
    }

    /** 一個要接進成品的片段：原始檔上要留的區間（已套剪輯清單），量好的響度，頭尾要不要淡入淡出。 */
    public record Piece(Path file, List<Range> ranges, Loudness loudness, boolean fadeIn, boolean fadeOut) {
        public long lengthMs() {
            return ranges.stream().mapToLong(Range::length).sum();
        }
    }

    /** 段與段的接法。GAP：每段頭尾淡入淡出 fadeMs，中間空 gapMs；CROSSFADE：前一段淡出同時下一段淡入，重疊 crossfadeMs。 */
    public record Join(JoinMode mode, long gapMs, long fadeMs, long crossfadeMs) {
    }

    public record Tags(String title, String album, String artist, int track) {
    }

    public static List<String> probe(Path file) {
        return List.of("-v", "error", "-print_format", "json", "-show_format", "-show_streams", file.toString());
    }

    public static List<String> preview(Path source, Path out) {
        return List.of("-nostdin", "-y", "-v", "error", "-i", source.toString(), "-vn", "-ac", "1", "-ar", String.valueOf(SAMPLE_RATE),
            "-c:a", "libmp3lame", "-b:a", PREVIEW_BITRATE, "-f", "mp3", out.toString());
    }

    /** 波形資料：ffmpeg 每 1/50 秒算一次峰值（dBFS），印到 stdout，一行一個 lavfi.astats.Overall.Peak_level=…。 */
    public static List<String> peaks(Path source) {
        int frame = PEAKS_RATE / PEAKS_PER_SECOND;
        String filter = "aresample=" + PEAKS_RATE + ",asetnsamples=n=" + frame + ":p=0,"
            + "astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=Peak_level,"
            + "ametadata=mode=print:key=lavfi.astats.Overall.Peak_level:file=-";
        return List.of("-nostdin", "-v", "error", "-i", source.toString(), "-vn", "-ac", "1", "-af", filter, "-f", "null", "-");
    }

    /** loudnorm 第一階段：只量不輸出，結果（JSON）印在 stderr，交給 {@link Loudness#parse}。 */
    public static List<String> measure(Path source, List<Range> ranges, double targetLufs) {
        List<String> args = new ArrayList<>(List.of("-nostdin", "-v", "info", "-nostats", "-progress", "pipe:1"));
        long seek = inputArgs(args, source, ranges);
        String graph = keepChain(0, ranges, seek, "e0") + ";[e0]" + loudnorm(targetLufs, null) + "[out]";
        args.addAll(List.of("-filter_complex", graph, "-map", "[out]", "-f", "null", "-"));
        return args;
    }

    /**
     * 成品：每個 group 裡的片段照 join 接起來（各自先用量好的數字做第二階段 loudnorm），group 之間再空 separatorMs。
     * 匯出時只有一個 group；試聽接縫時每個接縫一個 group（前一段的尾巴＋下一段的開頭）。
     */
    public static List<String> render(List<List<Piece>> groups, Join join, long separatorMs, double targetLufs, Tags tags, Path out) {
        List<String> args = new ArrayList<>(List.of("-nostdin", "-y", "-v", "error", "-nostats", "-progress", "pipe:1"));
        StringJoiner graph = new StringJoiner(";");
        List<String> groupLabels = new ArrayList<>();
        int input = 0;
        for (int g = 0; g < groups.size(); g++) {
            List<String> pieceLabels = new ArrayList<>();
            for (Piece piece : groups.get(g)) {
                long seek = inputArgs(args, piece.file(), piece.ranges());
                graph.add(keepChain(input, piece.ranges(), seek, "e" + input));
                graph.add("[e" + input + "]" + loudnorm(targetLufs, piece.loudness()) + "," + uniform() + pieceFades(piece, join) + "[p" + input + "]");
                pieceLabels.add("p" + input);
                input++;
            }
            String label = "g" + g;
            joinPieces(graph, pieceLabels, groups.get(g), join, label);
            groupLabels.add(label);
        }
        concatWithSilence(graph, groupLabels, separatorMs, "out");
        args.addAll(List.of("-filter_complex", graph.toString(), "-map", "[out]",
            "-c:a", "libmp3lame", "-b:a", EXPORT_BITRATE, "-ar", String.valueOf(SAMPLE_RATE), "-ac", "2", "-id3v2_version", "3"));
        if (tags != null) {
            addTag(args, "title", tags.title());
            addTag(args, "album", tags.album());
            addTag(args, "artist", tags.artist());
            addTag(args, "track", String.valueOf(tags.track()));
        }
        args.addAll(List.of("-f", "mp3", out.toString()));
        return args;
    }

    /** 剪過的一小段（例如刪除點前後各 5 秒），給編輯畫面試聽；不調音量，只照清單接起來。 */
    public static List<String> clip(Path source, List<Range> ranges, Path out) {
        List<String> args = new ArrayList<>(List.of("-nostdin", "-y", "-v", "error"));
        long seek = inputArgs(args, source, ranges);
        String graph = keepChain(0, ranges, seek, "out");
        args.addAll(List.of("-filter_complex", graph, "-map", "[out]", "-ac", "1", "-ar", String.valueOf(SAMPLE_RATE),
            "-c:a", "libmp3lame", "-b:a", PREVIEW_BITRATE, "-f", "mp3", out.toString()));
        return args;
    }

    /** 成品長度：GAP 是各段加上間隔；CROSSFADE 每個接縫重疊一次。跟 {@link #joinPieces} 用同一個重疊長度。 */
    public static long joinedLengthMs(List<Long> lengths, Join join) {
        long sum = lengths.stream().mapToLong(Long::longValue).sum();
        if (lengths.size() < 2) {
            return sum;
        }
        if (join.mode() == JoinMode.GAP) {
            return sum + join.gapMs() * (lengths.size() - 1);
        }
        long overlap = 0;
        for (int i = 1; i < lengths.size(); i++) {
            overlap += crossfadeMs(join, lengths.get(i - 1), lengths.get(i));
        }
        return sum - overlap;
    }

    /** 交叉淡化不能比任一邊的一半長，太短的段才不會被吃掉。 */
    static long crossfadeMs(Join join, long left, long right) {
        return Math.min(join.crossfadeMs(), Math.min(left, right) / 2);
    }

    /** 輸入只解碼需要的那一截：-ss 跳到第一個保留區間、-t 到最後一個保留區間的結尾。回傳跳過的毫秒數。 */
    private static long inputArgs(List<String> args, Path file, List<Range> ranges) {
        long seek = ranges.getFirst().startMs();
        long end = ranges.getLast().endMs();
        if (seek > 0) {
            args.addAll(List.of("-ss", sec(seek)));
        }
        args.addAll(List.of("-t", sec(end - seek), "-i", file.toString()));
        return seek;
    }

    /** 從第 index 個輸入取出各保留區間接起來；刪除點兩邊各淡 CUT_FADE_MS。 */
    private static String keepChain(int index, List<Range> ranges, long seek, String outLabel) {
        String in = "[" + index + ":a]";
        if (ranges.size() == 1) {
            return in + trim(ranges.getFirst(), seek) + "[" + outLabel + "]";
        }
        StringJoiner chain = new StringJoiner(";");
        StringBuilder split = new StringBuilder(in + "asplit=" + ranges.size());
        StringBuilder concat = new StringBuilder();
        for (int j = 0; j < ranges.size(); j++) {
            String s = "s" + index + "_" + j;
            split.append("[").append(s).append("]");
            Range r = ranges.get(j);
            StringBuilder part = new StringBuilder("[" + s + "]" + trim(r, seek));
            long fade = Math.min(CUT_FADE_MS, r.length() / 2);
            if (j > 0) {
                part.append(",afade=t=in:d=").append(sec(fade));
            }
            if (j < ranges.size() - 1) {
                part.append(",afade=t=out:st=").append(sec(r.length() - fade)).append(":d=").append(sec(fade));
            }
            String k = "k" + index + "_" + j;
            chain.add(part + "[" + k + "]");
            concat.append("[").append(k).append("]");
        }
        return split + ";" + chain + ";" + concat + "concat=n=" + ranges.size() + ":v=0:a=1[" + outLabel + "]";
    }

    private static String trim(Range r, long seek) {
        return "atrim=start=" + sec(r.startMs() - seek) + ":end=" + sec(r.endMs() - seek) + ",asetpts=PTS-STARTPTS";
    }

    /** measured 是 null 時是第一階段（量測）；否則是第二階段，用量到的數字整段等比例調整（linear=true，不會忽大忽小）。 */
    private static String loudnorm(double targetLufs, Loudness measured) {
        String base = "loudnorm=I=" + num(targetLufs) + ":TP=" + num(TRUE_PEAK) + ":LRA=" + num(LOUDNESS_RANGE);
        if (measured == null) {
            return base + ":print_format=json";
        }
        return base + ":measured_I=" + measured.inputI() + ":measured_TP=" + measured.inputTp() + ":measured_LRA=" + measured.inputLra()
            + ":measured_thresh=" + measured.inputThresh() + ":offset=" + measured.targetOffset() + ":linear=true:print_format=none";
    }

    /** loudnorm 內部升到 192 kHz，接起來之前統一成 44.1 kHz 立體聲。 */
    private static String uniform() {
        return "aresample=" + SAMPLE_RATE + ",aformat=sample_rates=" + SAMPLE_RATE + ":channel_layouts=stereo";
    }

    private static String pieceFades(Piece piece, Join join) {
        if (join.mode() != JoinMode.GAP || join.fadeMs() <= 0) {
            return "";
        }
        long fade = Math.min(join.fadeMs(), piece.lengthMs() / 2);
        StringBuilder sb = new StringBuilder();
        if (piece.fadeIn()) {
            sb.append(",afade=t=in:d=").append(sec(fade));
        }
        if (piece.fadeOut()) {
            sb.append(",afade=t=out:st=").append(sec(piece.lengthMs() - fade)).append(":d=").append(sec(fade));
        }
        return sb.toString();
    }

    private static void joinPieces(StringJoiner graph, List<String> labels, List<Piece> pieces, Join join, String out) {
        if (join.mode() == JoinMode.GAP) {
            concatWithSilence(graph, labels, join.gapMs(), out);
            return;
        }
        String current = labels.getFirst();
        long currentLength = pieces.getFirst().lengthMs();
        for (int i = 1; i < labels.size(); i++) {
            long next = pieces.get(i).lengthMs();
            long d = crossfadeMs(join, currentLength, next);
            String label = i == labels.size() - 1 ? out : out + "x" + i;
            graph.add("[" + current + "][" + labels.get(i) + "]acrossfade=d=" + sec(d) + ":c1=tri:c2=tri[" + label + "]");
            current = label;
            currentLength = currentLength + next - d;
        }
        if (labels.size() == 1) {
            graph.add("[" + current + "]anull[" + out + "]");
        }
    }

    private static void concatWithSilence(StringJoiner graph, List<String> labels, long silenceMs, String out) {
        if (labels.size() == 1) {
            graph.add("[" + labels.getFirst() + "]anull[" + out + "]");
            return;
        }
        StringBuilder concat = new StringBuilder();
        int parts = 0;
        for (int i = 0; i < labels.size(); i++) {
            if (i > 0 && silenceMs > 0) {
                String gap = out + "gap" + i;
                graph.add("anullsrc=r=" + SAMPLE_RATE + ":cl=stereo,atrim=duration=" + sec(silenceMs) + "," + uniform() + "[" + gap + "]");
                concat.append("[").append(gap).append("]");
                parts++;
            }
            concat.append("[").append(labels.get(i)).append("]");
            parts++;
        }
        graph.add(concat + "concat=n=" + parts + ":v=0:a=1[" + out + "]");
    }

    private static void addTag(List<String> args, String key, String value) {
        if (value != null && !value.isBlank()) {
            args.addAll(List.of("-metadata", key + "=" + value));
        }
    }

    static String sec(long ms) {
        return String.format(Locale.ROOT, "%.3f", ms / 1000.0);
    }

    private static String num(double v) {
        return String.format(Locale.ROOT, "%.1f", v);
    }
}
