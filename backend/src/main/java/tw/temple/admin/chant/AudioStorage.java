package tw.temple.admin.chant;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 音檔資料夾（TEMPLE_AUDIO_DIR）。DB 只記相對路徑；檔名一律用 UUID，原檔名記在 DB。
 * <pre>
 * originals/{year}/{uuid}.{ext}   原始錄音，只寫一次、不修改（寫完設成唯讀）
 * templates/{uuid}.{ext}          片頭片尾，同上
 * previews/{assetId}.mp3          試聽檔，可重建
 * peaks/{assetId}.json            波形資料，可重建
 * exports/{year}/{jobId}/…        匯出的 MP3、ZIP 與試聽接縫，可重算
 * tmp/                            上傳中、處理中的暫存檔
 * </pre>
 * 寫檔都先寫在同一個資料夾的暫存檔再 rename，寫到一半不會留下壞檔。
 */
@Component
public class AudioStorage {

    private static final Logger log = LoggerFactory.getLogger(AudioStorage.class);
    private static final Pattern EXTENSION = Pattern.compile("[a-z0-9]{1,8}");

    private final Path root;

    public AudioStorage(@Value("${temple.audio.dir}") String dir) {
        this.root = Path.of(dir).toAbsolutePath().normalize();
    }

    public Path root() {
        return root;
    }

    /** 資料夾能不能寫；不能寫時回傳給畫面看的原因，能寫回 null。 */
    public String problem() {
        try {
            Files.createDirectories(root.resolve("tmp"));
            Path probe = Files.createTempFile(root.resolve("tmp"), "probe", ".tmp");
            Files.delete(probe);
            return null;
        } catch (IOException | UncheckedIOException e) {
            return "音檔資料夾 " + root + " 無法寫入（" + e.getClass().getSimpleName() + "），請檢查 TEMPLE_AUDIO_DIR 與資料夾權限";
        }
    }

    public Path newTempFile(String suffix) {
        try {
            Path dir = Files.createDirectories(root.resolve("tmp"));
            return dir.resolve(UUID.randomUUID() + suffix);
        } catch (IOException e) {
            throw new UncheckedIOException("音檔資料夾無法寫入：" + root, e);
        }
    }

    /** 把上傳好的暫存檔搬進 originals/{year}/ 或 templates/，設成唯讀，回傳相對路徑。 */
    public String keep(Path temp, String folder, String extension) {
        String rel = folder + "/" + UUID.randomUUID() + "." + extension;
        Path target = resolve(rel);
        try {
            Files.createDirectories(target.getParent());
            move(temp, target);
            if (!target.toFile().setWritable(false, false)) {
                log.debug("無法把 {} 設成唯讀", target);
            }
            return rel;
        } catch (IOException e) {
            throw new UncheckedIOException("音檔存檔失敗：" + target, e);
        }
    }

    public static String originalsFolder(int year) {
        return "originals/" + year;
    }

    public static final String TEMPLATES_FOLDER = "templates";

    public Path preview(long assetId) {
        return root.resolve("previews").resolve(assetId + ".mp3");
    }

    public Path peaks(long assetId) {
        return root.resolve("peaks").resolve(assetId + ".json");
    }

    public Path jobDir(int year, long jobId) {
        return root.resolve("exports").resolve(String.valueOf(year)).resolve(String.valueOf(jobId));
    }

    /** DB 裡的相對路徑轉成實際路徑；不讓 .. 跑出資料夾。 */
    public Path resolve(String relative) {
        Path p = root.resolve(relative).normalize();
        if (!p.startsWith(root)) {
            throw new IllegalArgumentException("路徑不在音檔資料夾裡：" + relative);
        }
        return p;
    }

    /** 先寫到同資料夾的暫存檔，寫完才 rename 成 target。 */
    public void writeAtomically(Path target, IoWriter writer) {
        try {
            Files.createDirectories(target.getParent());
            Path part = target.resolveSibling(target.getFileName() + "." + UUID.randomUUID() + ".part");
            try {
                writer.write(part);
                move(part, target);
            } finally {
                Files.deleteIfExists(part);
            }
        } catch (IOException e) {
            throw new UncheckedIOException("寫入失敗：" + target, e);
        }
    }

    @FunctionalInterface
    public interface IoWriter {
        void write(Path part) throws IOException;
    }

    public void deleteQuietly(Path p) {
        if (p == null) {
            return;
        }
        try {
            if (Files.isDirectory(p)) {
                try (Stream<Path> walk = Files.walk(p)) {
                    walk.sorted(Comparator.reverseOrder()).forEach(x -> x.toFile().delete());
                }
            } else {
                Files.deleteIfExists(p);
            }
        } catch (IOException e) {
            log.warn("刪除 {} 失敗", p, e);
        }
    }

    /** 清掉一天以上的暫存檔（上傳到一半斷線、伺服器重啟留下的）。 */
    public void cleanTemp() {
        Path tmp = root.resolve("tmp");
        if (!Files.isDirectory(tmp)) {
            return;
        }
        Instant cutoff = Instant.now().minus(Duration.ofDays(1));
        try (Stream<Path> files = Files.list(tmp)) {
            files.filter(f -> {
                try {
                    return Files.getLastModifiedTime(f).toInstant().isBefore(cutoff);
                } catch (IOException e) {
                    return false;
                }
            }).forEach(this::deleteQuietly);
        } catch (IOException e) {
            log.warn("清理暫存檔失敗", e);
        }
    }

    /** 原檔名的副檔名（小寫）；沒有或怪的用 bin。只用來讓資料夾裡的檔案看得出格式。 */
    public static String extensionOf(String filename) {
        int dot = filename.lastIndexOf('.');
        String ext = dot < 0 ? "" : filename.substring(dot + 1).toLowerCase(Locale.ROOT);
        return EXTENSION.matcher(ext).matches() ? ext : "bin";
    }

    private static void move(Path from, Path to) throws IOException {
        try {
            Files.move(from, to, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(from, to, StandardCopyOption.REPLACE_EXISTING);
        } catch (FileAlreadyExistsException e) {
            Files.move(from, to, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
