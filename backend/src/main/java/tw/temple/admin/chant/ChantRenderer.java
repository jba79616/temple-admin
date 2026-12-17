package tw.temple.admin.chant;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.function.Consumer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;
import tw.temple.admin.chant.AudioCommands.Join;
import tw.temple.admin.chant.AudioCommands.Piece;
import tw.temple.admin.chant.EditList.Range;

/**
 * 把一燈的片頭、各段、片尾算成成品：每段先套剪輯清單，兩階段 loudnorm 統一音量，再照接法接起來。
 * 第一階段的量測結果存在 audio_loudness（以剪輯清單與目標響度為 key），清單沒改就不用重量。
 */
@Component
public class ChantRenderer {

    /** 試聽接縫：每個接縫前後各 5 秒，接縫與接縫之間空 1.5 秒。 */
    public static final long SEAM_WINDOW_MS = 5_000;
    public static final long SEAM_SEPARATOR_MS = 1_500;

    /** 一個要接進去的來源：片頭、某一段或片尾。 */
    public record Source(long assetId, Path file, long durationMs, EditList edit, String label) {
        public long editedMs() {
            return edit.editedDurationMs(durationMs);
        }
    }

    public record Plan(List<Source> sources, Join join, double targetLufs) {
        public long lengthMs() {
            return AudioCommands.joinedLengthMs(sources.stream().map(Source::editedMs).toList(), join);
        }
    }

    /** 試聽接縫檔裡，第幾毫秒是哪個接縫。 */
    public record Mark(long atMs, String label) {
    }

    private final AudioTool tool;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public ChantRenderer(AudioTool tool, JdbcTemplate jdbc, ObjectMapper mapper) {
        this.tool = tool;
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    /** 還要量測的總長度加上輸出長度，給進度條當分母。 */
    public long workMs(Plan plan, long outputMs) {
        long measure = plan.sources().stream().filter(s -> cached(s, plan.targetLufs()) == null).mapToLong(Source::editedMs).sum();
        return measure + outputMs;
    }

    /** 匯出一燈成 MP3，回傳成品長度（毫秒）。 */
    public long render(Plan plan, AudioCommands.Tags tags, Path out, Consumer<Long> progress) {
        List<Piece> pieces = new ArrayList<>();
        List<Source> sources = plan.sources();
        for (int i = 0; i < sources.size(); i++) {
            Source s = sources.get(i);
            pieces.add(new Piece(s.file(), s.edit().keepRanges(s.durationMs()), loudness(s, plan.targetLufs(), progress), true, true));
        }
        tool.ffmpeg(AudioCommands.render(List.of(pieces), plan.join(), 0, plan.targetLufs(), tags, out), progressReader(progress));
        return plan.lengthMs();
    }

    /** 試聽接縫：每個接縫取前一段最後 5 秒、下一段最前 5 秒，照同樣的接法與音量接起來。 */
    public List<Mark> renderSeams(Plan plan, Path out, Consumer<Long> progress) {
        List<Source> sources = plan.sources();
        List<Loudness> loud = new ArrayList<>();
        for (Source s : sources) {
            loud.add(loudness(s, plan.targetLufs(), progress));
        }
        List<List<Piece>> groups = new ArrayList<>();
        List<Mark> marks = new ArrayList<>();
        long at = 0;
        for (int i = 0; i + 1 < sources.size(); i++) {
            Source a = sources.get(i);
            Source b = sources.get(i + 1);
            long aLen = a.editedMs();
            long bLen = b.editedMs();
            long tail = Math.min(SEAM_WINDOW_MS, aLen);
            long head = Math.min(SEAM_WINDOW_MS, bLen);
            Piece tailPiece = new Piece(a.file(), a.edit().window(a.durationMs(), aLen - tail, aLen), loud.get(i), tail == aLen, true);
            Piece headPiece = new Piece(b.file(), b.edit().window(b.durationMs(), 0, head), loud.get(i + 1), true, head == bLen);
            groups.add(List.of(tailPiece, headPiece));
            if (i > 0) {
                at += SEAM_SEPARATOR_MS;
            }
            long groupLength = AudioCommands.joinedLengthMs(List.of(tail, head), plan.join());
            long seam = plan.join().mode() == JoinMode.GAP ? tail + plan.join().gapMs() / 2 : tail - (tail + head - groupLength) / 2;
            marks.add(new Mark(at + seam, a.label() + " → " + b.label()));
            at += groupLength;
        }
        if (groups.isEmpty()) {
            throw new IllegalStateException("只有一段，沒有接縫可以聽");
        }
        tool.ffmpeg(AudioCommands.render(groups, plan.join(), SEAM_SEPARATOR_MS, plan.targetLufs(), null, out), progressReader(progress));
        return marks;
    }

    /** 剪過的一小段（剪完時間軸上的 fromMs～toMs），給編輯畫面聽刪除點前後。 */
    public void clip(Path file, long durationMs, EditList edit, long fromMs, long toMs, Path out) {
        List<Range> ranges = edit.window(durationMs, Math.max(0, fromMs), Math.min(edit.editedDurationMs(durationMs), toMs));
        if (ranges.isEmpty()) {
            throw new IllegalArgumentException("這個時間點不在剪完的錄音裡");
        }
        tool.ffmpeg(AudioCommands.clip(file, ranges, out), null);
    }

    Loudness loudness(Source s, double targetLufs, Consumer<Long> progress) {
        Loudness hit = cached(s, targetLufs);
        if (hit != null) {
            return hit;
        }
        if (!Files.isReadable(s.file())) {
            throw new IllegalStateException("找不到「" + s.label() + "」的原始檔，可能被移走或刪除了");
        }
        String stderr = tool.ffmpeg(AudioCommands.measure(s.file(), s.edit().keepRanges(s.durationMs()), targetLufs), progressReader(progress));
        Loudness measured;
        try {
            measured = Loudness.parse(stderr, mapper);
        } catch (IllegalStateException e) {
            throw new IllegalStateException("「" + s.label() + "」" + e.getMessage(), e);
        }
        jdbc.update("INSERT INTO audio_loudness (asset_id, edit_key, measured) VALUES (?, ?, ?::jsonb) ON CONFLICT DO NOTHING",
            s.assetId(), key(s, targetLufs), mapper.writeValueAsString(measured));
        return measured;
    }

    private Loudness cached(Source s, double targetLufs) {
        List<String> rows = jdbc.queryForList("SELECT measured::text FROM audio_loudness WHERE asset_id = ? AND edit_key = ?", String.class,
            s.assetId(), key(s, targetLufs));
        return rows.isEmpty() ? null : mapper.readValue(rows.getFirst(), Loudness.class);
    }

    private String key(Source s, double targetLufs) {
        String text = mapper.writeValueAsString(s.edit()) + "|" + targetLufs + "|" + AudioCommands.TRUE_PEAK + "|" + AudioCommands.LOUDNESS_RANGE;
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** ffmpeg -progress pipe:1 每秒印一次 out_time_us；把增加的毫秒數交給 progress。 */
    private static Consumer<String> progressReader(Consumer<Long> progress) {
        long[] last = {0};
        return line -> {
            if (progress == null || !line.startsWith("out_time_us=")) {
                return;
            }
            try {
                long ms = Long.parseLong(line.substring("out_time_us=".length()).trim()) / 1000;
                if (ms > last[0]) {
                    progress.accept(ms - last[0]);
                    last[0] = ms;
                }
            } catch (NumberFormatException e) {
                // N/A：還沒開始輸出
            }
        };
    }
}
