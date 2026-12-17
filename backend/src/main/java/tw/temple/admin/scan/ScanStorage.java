package tw.temple.admin.scan;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Comparator;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import tw.temple.admin.common.ApiException;

/**
 * 掃描檔資料夾（TEMPLE_SCAN_DIR）：上傳的 PDF／圖檔和每頁的影像，含信眾個資，不進 DB，保留天數到了整批刪掉。
 * 跟頌經錄音（TEMPLE_AUDIO_DIR）分開放：錄音要長期保存、要備份；掃描檔是暫存，不用備份、到期就刪。
 * 結構：batches/&lt;批號&gt;/source-1.pdf、page-0001.png。DB 只記相對路徑。
 */
@Component
public class ScanStorage {

    private static final Logger log = LoggerFactory.getLogger(ScanStorage.class);

    private final Path root;

    public ScanStorage(@Value("${temple.scan.dir}") String dir) {
        this.root = Path.of(dir).toAbsolutePath().normalize();
    }

    @EventListener(ApplicationReadyEvent.class)
    void checkWritable() {
        String problem = problem();
        if (problem != null) {
            log.warn(problem);
        } else {
            log.info("掃描檔資料夾 {}", root);
        }
    }

    /** 資料夾不能寫的原因；能寫回 null */
    public String problem() {
        try {
            Files.createDirectories(root.resolve("batches"));
            Path probe = Files.createTempFile(root, ".probe", "");
            Files.delete(probe);
            return null;
        } catch (IOException | SecurityException e) {
            return "掃描檔資料夾 " + root + " 無法寫入（" + e.getClass().getSimpleName() + "），請檢查 TEMPLE_SCAN_DIR 與資料夾權限";
        }
    }

    public Path root() {
        return root;
    }

    public String save(Long batchId, String name, InputStream in) {
        String rel = "batches/" + batchId + "/" + name;
        Path target = resolve(rel);
        try {
            Files.createDirectories(target.getParent());
            Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return rel;
    }

    public String save(Long batchId, String name, byte[] bytes) {
        String rel = "batches/" + batchId + "/" + name;
        Path target = resolve(rel);
        try {
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return rel;
    }

    /** 相對路徑轉成資料夾裡的檔案；不能跑到資料夾外面 */
    public Path resolve(String rel) {
        Path p = root.resolve(rel).normalize();
        if (!p.startsWith(root)) {
            throw ApiException.badRequest("檔案路徑不正確");
        }
        return p;
    }

    public boolean exists(String rel) {
        return rel != null && Files.isRegularFile(resolve(rel));
    }

    /** 整批的檔案刪掉（資料夾不在也沒關係） */
    public void deleteBatch(Long batchId) {
        Path dir = resolve("batches/" + batchId);
        if (!Files.exists(dir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> {
                try {
                    Files.deleteIfExists(p);
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            });
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
