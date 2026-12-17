package tw.temple.admin.chant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import org.hibernate.annotations.CreationTimestamp;

/** 一個上傳的音檔（原始錄音或片頭片尾）。檔案只寫一次；同一個內容（sha256）只存一份。 */
@Entity
@Table(name = "audio_assets")
public class AudioAsset {

    public enum Kind { RECORDING, TEMPLATE }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 10)
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    private Kind kind;

    @Column(nullable = false, length = 200, updatable = false)
    private String path;

    @Column(name = "original_filename", nullable = false, length = 255)
    private String originalFilename;

    @Column(name = "size_bytes", nullable = false)
    private long sizeBytes;

    @Column(nullable = false, length = 64)
    private String sha256;

    @Column(name = "format_name", length = 50)
    private String formatName;

    @Column(length = 50)
    private String codec;

    @Column(name = "sample_rate")
    private Integer sampleRate;

    private Integer channels;

    @Column(name = "duration_ms", nullable = false)
    private long durationMs;

    @Column(name = "recorded_at")
    private OffsetDateTime recordedAt;

    @Column(name = "file_modified_at")
    private OffsetDateTime fileModifiedAt;

    @Column(name = "uploaded_by")
    private Long uploadedBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    protected AudioAsset() {
    }

    public AudioAsset(Kind kind, String path, String originalFilename, long sizeBytes, String sha256, AudioProbe probe,
                      OffsetDateTime fileModifiedAt, Long uploadedBy) {
        this.kind = kind;
        this.path = path;
        this.originalFilename = originalFilename;
        this.sizeBytes = sizeBytes;
        this.sha256 = sha256;
        this.formatName = cut(probe.formatName());
        this.codec = cut(probe.codec());
        this.sampleRate = probe.sampleRate();
        this.channels = probe.channels();
        this.durationMs = probe.durationMs();
        this.recordedAt = probe.recordedAt();
        this.fileModifiedAt = fileModifiedAt;
        this.uploadedBy = uploadedBy;
    }

    private static String cut(String s) {
        return s == null || s.length() <= 50 ? s : s.substring(0, 50);
    }

    public Map<String, Object> snapshot() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("assetId", id);
        m.put("kind", kind);
        m.put("path", path);
        m.put("filename", originalFilename);
        m.put("sizeBytes", sizeBytes);
        m.put("sha256", sha256);
        m.put("durationMs", durationMs);
        m.put("recordedAt", recordedAt == null ? null : recordedAt.toString());
        return m;
    }

    public Long getId() {
        return id;
    }

    public Kind getKind() {
        return kind;
    }

    public String getPath() {
        return path;
    }

    public String getOriginalFilename() {
        return originalFilename;
    }

    public long getSizeBytes() {
        return sizeBytes;
    }

    public String getSha256() {
        return sha256;
    }

    public String getFormatName() {
        return formatName;
    }

    public String getCodec() {
        return codec;
    }

    public Integer getSampleRate() {
        return sampleRate;
    }

    public Integer getChannels() {
        return channels;
    }

    public long getDurationMs() {
        return durationMs;
    }

    public OffsetDateTime getRecordedAt() {
        return recordedAt;
    }

    public OffsetDateTime getFileModifiedAt() {
        return fileModifiedAt;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }
}
