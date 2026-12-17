package tw.temple.admin.chant;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

/**
 * 測試用的合成音與量測，全部用 ffmpeg 產生（正弦波加一點雜訊），不用任何真的錄音。
 * 找不到 ffmpeg 時直接失敗，不跳過：測試容器要先裝 ffmpeg（見 README「測試」）。
 */
final class Synth {

    private Synth() {
    }

    static void requireFfmpeg() {
        String version = run(List.of("ffmpeg", "-hide_banner", "-version"));
        assertThat(version).as("頌經錄音的測試需要 ffmpeg（apt-get install ffmpeg 或 brew install ffmpeg）").contains("ffmpeg version");
    }

    /** 一段 seconds 秒的合成音：頻率 hz、振幅 volume（0～1）。extra 是額外的 ffmpeg 輸出參數（例如錄音時間的 metadata）。 */
    static Path tone(Path dir, String name, int hz, double seconds, double volume, String... extra) {
        Path out = dir.resolve(name);
        List<String> cmd = new ArrayList<>(List.of("ffmpeg", "-nostdin", "-y", "-v", "error",
            "-f", "lavfi", "-i", "sine=f=" + hz + ":d=" + seconds + ":sample_rate=48000",
            "-f", "lavfi", "-i", "anoisesrc=d=" + seconds + ":a=0.01:r=48000",
            "-filter_complex", String.format(Locale.ROOT, "amix=inputs=2:normalize=0,volume=%.3f", volume), "-ac", "2"));
        cmd.addAll(List.of(extra));
        cmd.add(out.toString());
        run(cmd);
        return out;
    }

    /** 整段或某一截（秒）的 EBU R128 整合響度（LUFS）。 */
    static double lufs(Path file, double from, double length) {
        String out = run(List.of("ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-ss", fmt(from), "-t", fmt(length), "-i", file.toString(),
            "-af", "ebur128", "-f", "null", "-"));
        String value = null;
        for (String line : out.lines().toList()) {
            String t = line.strip();
            if (t.startsWith("I:") && t.endsWith("LUFS")) {
                value = t.substring(2, t.length() - 4).strip();
            }
        }
        assertThat(value).as("ebur128 沒有回報響度：%s", out).isNotNull();
        return Double.parseDouble(value);
    }

    static double lufs(Path file) {
        return lufs(file, 0, 36_000);
    }

    static double seconds(Path file) {
        return Double.parseDouble(run(List.of("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file.toString())).strip());
    }

    static String tag(Path file, String key) {
        return run(List.of("ffprobe", "-v", "error", "-show_entries", "format_tags=" + key, "-of", "default=nw=1:nk=1", file.toString())).strip();
    }

    static String run(List<String> cmd) {
        try {
            Path log = Files.createTempFile("synth", ".log");
            try {
                Process p = new ProcessBuilder(cmd).redirectErrorStream(true).redirectOutput(log.toFile()).start();
                if (!p.waitFor(5, TimeUnit.MINUTES)) {
                    p.destroyForcibly();
                    throw new AssertionError("逾時：" + cmd);
                }
                String out = Files.readString(log, StandardCharsets.UTF_8);
                if (p.exitValue() != 0) {
                    throw new AssertionError(String.join(" ", cmd) + "\n" + out);
                }
                return out;
            } finally {
                Files.deleteIfExists(log);
            }
        } catch (IOException e) {
            throw new AssertionError("無法執行 " + cmd.getFirst() + "：" + e.getMessage(), e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AssertionError(e);
        }
    }

    private static String fmt(double v) {
        return String.format(Locale.ROOT, "%.3f", v);
    }
}
