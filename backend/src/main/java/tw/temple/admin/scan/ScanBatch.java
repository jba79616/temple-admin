package tw.temple.admin.scan;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import org.hibernate.annotations.CreationTimestamp;

/** 一次上傳（V12 scan_batches）。 */
@Entity
@Table(name = "scan_batches")
public class ScanBatch {

    public enum Status { PROCESSING, READY, FAILED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "file_names", nullable = false, length = 500)
    private String fileNames;

    @Column(name = "form_date", nullable = false)
    private LocalDate formDate;

    @Column(name = "page_count", nullable = false)
    private int pageCount;

    @Column(name = "processed_pages", nullable = false)
    private int processedPages;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    @Column(length = 500)
    private String error;

    @Column(name = "files_deleted_at")
    private OffsetDateTime filesDeletedAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @Column(name = "created_by")
    private Long createdBy;

    protected ScanBatch() {
    }

    public ScanBatch(String fileNames, LocalDate formDate, Long createdBy) {
        this.fileNames = fileNames.length() > 500 ? fileNames.substring(0, 497) + "…" : fileNames;
        this.formDate = formDate;
        this.createdBy = createdBy;
        this.status = Status.PROCESSING;
    }

    public void setPageCount(int pageCount) {
        this.pageCount = pageCount;
    }

    public void pageDone() {
        processedPages++;
    }

    public void finish() {
        status = Status.READY;
    }

    public void fail(String message) {
        status = Status.FAILED;
        error = message == null ? "辨識失敗" : message.length() > 500 ? message.substring(0, 500) : message;
    }

    public void filesDeleted(OffsetDateTime at) {
        filesDeletedAt = at;
    }

    public void setFormDate(LocalDate formDate) {
        this.formDate = formDate;
    }

    public Long getId() {
        return id;
    }

    public String getFileNames() {
        return fileNames;
    }

    public LocalDate getFormDate() {
        return formDate;
    }

    public int getPageCount() {
        return pageCount;
    }

    public int getProcessedPages() {
        return processedPages;
    }

    public Status getStatus() {
        return status;
    }

    public String getError() {
        return error;
    }

    public OffsetDateTime getFilesDeletedAt() {
        return filesDeletedAt;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }

    public Long getCreatedBy() {
        return createdBy;
    }
}
