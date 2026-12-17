package tw.temple.admin.chant;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.config.TempleClock;

/**
 * 收上傳的音檔：request body 原樣串流寫進音檔資料夾的暫存檔（邊收邊算 sha256），不整個放進記憶體，也不走 multipart
 * （全域 50 MB 的 multipart 上限是給舊資料匯入的，不動它）。收完用 ffprobe 確認是聲音檔並讀出長度、格式和錄音時間。
 * 不在交易裡做，2 GB 的檔不會佔住資料庫連線。
 */
@Component
public class ChantUploads {

    /** 收完的暫存檔；交給 {@link ChantService} 搬進 originals/ 或 templates/。 */
    public record Received(Path temp, String filename, long size, String sha256, AudioProbe probe, Long lastModified) {
    }

    private final AudioStorage storage;
    private final AudioTool tool;
    private final ObjectMapper mapper;
    private final TempleClock clock;
    private final long maxBytes;

    public ChantUploads(AudioStorage storage, AudioTool tool, ObjectMapper mapper, TempleClock clock,
                        @Value("${temple.audio.max-upload-bytes}") long maxBytes) {
        this.storage = storage;
        this.tool = tool;
        this.mapper = mapper;
        this.clock = clock;
        this.maxBytes = maxBytes;
    }

    public Received receive(InputStream body, long contentLength, String filename, Long lastModified) {
        String name = filename == null ? "" : filename.strip();
        if (name.isEmpty() || name.length() > 255) {
            throw ApiException.badRequest("缺少檔名或檔名太長");
        }
        if (contentLength > maxBytes) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "檔案太大，單檔上限 " + maxBytes / (1024 * 1024 * 1024) + " GB");
        }
        String problem = storage.problem();
        if (problem != null) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, problem);
        }
        Path temp = storage.newTempFile(".upload");
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            long size;
            try (InputStream in = new DigestInputStream(body, sha); OutputStream out = Files.newOutputStream(temp)) {
                size = copyLimited(in, out);
            }
            if (size == 0) {
                throw ApiException.badRequest("檔案是空的");
            }
            if (contentLength >= 0 && size != contentLength) {
                throw ApiException.badRequest("上傳沒有完成，請再傳一次");
            }
            AudioProbe probe;
            try {
                probe = AudioProbe.parse(tool.ffprobe(AudioCommands.probe(temp)), mapper, clock.zone());
            } catch (AudioTool.AudioToolException e) {
                if (e.missing()) {
                    throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, e.getMessage());
                }
                throw ApiException.badRequest("「" + name + "」不是能讀的聲音檔（WAV、MP3、M4A 等），可能是壞檔");
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("「" + name + "」" + e.getMessage());
            }
            return new Received(temp, name, size, HexFormat.of().formatHex(sha.digest()), probe, lastModified);
        } catch (IOException e) {
            storage.deleteQuietly(temp);
            throw ApiException.badRequest("上傳中斷，請再傳一次");
        } catch (RuntimeException e) {
            storage.deleteQuietly(temp);
            throw e;
        } catch (NoSuchAlgorithmException e) {
            storage.deleteQuietly(temp);
            throw new IllegalStateException(e);
        }
    }

    private long copyLimited(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[1 << 16];
        long total = 0;
        int n;
        while ((n = in.read(buffer)) >= 0) {
            total += n;
            if (total > maxBytes) {
                throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "檔案太大，單檔上限 " + maxBytes / (1024 * 1024 * 1024) + " GB");
            }
            out.write(buffer, 0, n);
        }
        return total;
    }
}
