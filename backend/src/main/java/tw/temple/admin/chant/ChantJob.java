package tw.temple.admin.chant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 背景工作：匯出 MP3（EXPORT）或試聽接縫（SEAMS）。進度只放記憶體（{@link ChantJobs}），狀態與產出的檔案記在這裡；
 * 伺服器重啟時做到一半的標成失敗。files 是 JSON 陣列，內容見 {@link ChantJobs.JobFile}。
 */
@Entity
@Table(name = "chant_jobs")
public class ChantJob {

    public enum Kind { EXPORT, SEAMS }

    public enum Status { QUEUED, RUNNING, DONE, FAILED, EXPIRED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Kind kind;

    @Column(nullable = false)
    private int year;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "program_ids", nullable = false)
    private String programIds;

    @Column(name = "numeric_names", nullable = false)
    private boolean numericNames;

    @Column(name = "all_lamps", nullable = false)
    private boolean allLamps;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private Status status = Status.QUEUED;

    @Column(length = 500)
    private String message;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private String files = "[]";

    @Column(name = "created_by")
    private Long createdBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @Column(name = "finished_at")
    private OffsetDateTime finishedAt;

    protected ChantJob() {
    }

    public ChantJob(Kind kind, int year, String programIds, boolean numericNames, boolean allLamps, Long createdBy) {
        this.kind = kind;
        this.year = year;
        this.programIds = programIds;
        this.numericNames = numericNames;
        this.allLamps = allLamps;
        this.createdBy = createdBy;
    }

    public void start() {
        this.status = Status.RUNNING;
    }

    public void finish(String files) {
        this.status = Status.DONE;
        this.files = files;
        this.finishedAt = OffsetDateTime.now();
    }

    public void fail(String message) {
        this.status = Status.FAILED;
        this.message = message == null ? "處理失敗" : message.length() > 500 ? message.substring(0, 500) : message;
        this.finishedAt = OffsetDateTime.now();
    }

    /** 太舊的匯出檔刪掉後留下紀錄，畫面不再給下載。 */
    public void expire() {
        this.status = Status.EXPIRED;
        this.files = "[]";
    }

    public Long getId() {
        return id;
    }

    public Kind getKind() {
        return kind;
    }

    public int getYear() {
        return year;
    }

    public String getProgramIds() {
        return programIds;
    }

    public boolean isNumericNames() {
        return numericNames;
    }

    public boolean isAllLamps() {
        return allLamps;
    }

    public Status getStatus() {
        return status;
    }

    public String getMessage() {
        return message;
    }

    public String getFiles() {
        return files;
    }

    public Long getCreatedBy() {
        return createdBy;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }

    public OffsetDateTime getFinishedAt() {
        return finishedAt;
    }
}
