package tw.temple.admin.chant;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 用 ProcessBuilder 執行 ffmpeg / ffprobe。參數由 {@link AudioCommands} 組好；這裡只管執行檔路徑、讀輸出、失敗時丟例外。
 * 執行檔預設在 PATH 上（Docker 映像已裝），不用 Docker 時可以用 TEMPLE_FFMPEG / TEMPLE_FFPROBE 指定。
 */
@Component
public class AudioTool {

    private static final Logger log = LoggerFactory.getLogger(AudioTool.class);
    private static final int STDERR_KEEP = 64 * 1024;
    private static final long TIMEOUT_HOURS = 3;

    public static class AudioToolException extends RuntimeException {
        private final boolean missing;

        public AudioToolException(String message) {
            this(message, false);
        }

        AudioToolException(String message, boolean missing) {
            super(message);
            this.missing = missing;
        }

        /** 根本找不到 ffmpeg / ffprobe（不是檔案的問題）。 */
        public boolean missing() {
            return missing;
        }
    }

    private final String ffmpeg;
    private final String ffprobe;

    public AudioTool(@Value("${temple.audio.ffmpeg:ffmpeg}") String ffmpeg, @Value("${temple.audio.ffprobe:ffprobe}") String ffprobe) {
        this.ffmpeg = ffmpeg;
        this.ffprobe = ffprobe;
    }

    /** ffmpeg 的版本字串；找不到 ffmpeg 回 null。 */
    public String version() {
        try {
            StringBuilder out = new StringBuilder();
            run(ffmpeg, List.of("-hide_banner", "-version"), line -> {
                if (out.isEmpty()) {
                    out.append(line);
                }
            });
            return out.toString();
        } catch (AudioToolException e) {
            return null;
        }
    }

    /** 執行 ffmpeg；stdout 一行一行交給 onLine（-progress pipe:1 或波形資料），回傳 stderr（最後 64 KB）。 */
    public String ffmpeg(List<String> args, Consumer<String> onLine) {
        return run(ffmpeg, args, onLine);
    }

    public String ffprobe(List<String> args) {
        StringBuilder out = new StringBuilder();
        run(ffprobe, args, line -> out.append(line).append('\n'));
        return out.toString();
    }

    private String run(String binary, List<String> args, Consumer<String> onLine) {
        List<String> command = new ArrayList<>();
        command.add(binary);
        command.addAll(args);
        Process process;
        try {
            process = new ProcessBuilder(command).start();
        } catch (IOException e) {
            throw new AudioToolException("找不到 " + binary + "，請確認伺服器已安裝 ffmpeg", true);
        }
        StringBuilder stderr = new StringBuilder();
        Thread errReader = Thread.ofVirtual().start(() -> drain(process.getErrorStream(), stderr));
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (onLine != null) {
                    onLine.accept(line);
                }
            }
            if (!process.waitFor(TIMEOUT_HOURS, TimeUnit.HOURS)) {
                process.destroyForcibly();
                throw new AudioToolException(binary + " 執行逾時");
            }
            errReader.join();
        } catch (IOException e) {
            process.destroyForcibly();
            throw new AudioToolException(binary + " 輸出讀取失敗：" + e.getMessage());
        } catch (InterruptedException e) {
            process.destroyForcibly();
            Thread.currentThread().interrupt();
            throw new AudioToolException(binary + " 被中斷");
        } catch (RuntimeException e) {
            process.destroyForcibly();
            throw e;
        }
        String err;
        synchronized (stderr) {
            err = stderr.toString();
        }
        if (process.exitValue() != 0) {
            String last = err.strip().lines().reduce((a, b) -> b).orElse("");
            log.warn("{} 失敗（exit {}）：{}\n{}", binary, process.exitValue(), String.join(" ", command), err);
            throw new AudioToolException(binary + " 處理失敗：" + last);
        }
        return err;
    }

    private static void drain(InputStream in, StringBuilder sink) {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                synchronized (sink) {
                    sink.append(line).append('\n');
                    if (sink.length() > STDERR_KEEP * 2) {
                        sink.delete(0, sink.length() - STDERR_KEEP);
                    }
                }
            }
        } catch (IOException e) {
            log.debug("讀 stderr 失敗", e);
        }
    }
}
