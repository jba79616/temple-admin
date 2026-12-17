package tw.temple.admin.scan;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;

/** 一批裡一戶的草稿（V12 scan_drafts）：確認存檔才開單，略過的可以再打開。 */
@Entity
@Table(name = "scan_drafts")
public class ScanDraft {

    public enum Status { PENDING, CONFIRMED, SKIPPED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "batch_id", nullable = false)
    private Long batchId;

    @Column(nullable = false)
    private int year;

    @Column(name = "household_id", nullable = false)
    private Long householdId;

    @Column(name = "form_print_id")
    private Long formPrintId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.PENDING;

    @Column(name = "order_id")
    private Long orderId;

    @Column(name = "confirmed_at")
    private OffsetDateTime confirmedAt;

    @Column(name = "confirmed_by")
    private Long confirmedBy;

    protected ScanDraft() {
    }

    public ScanDraft(Long batchId, int year, Long householdId, Long formPrintId) {
        this.batchId = batchId;
        this.year = year;
        this.householdId = householdId;
        this.formPrintId = formPrintId;
    }

    public void confirm(Long orderId, Long userId, OffsetDateTime at) {
        this.status = Status.CONFIRMED;
        this.orderId = orderId;
        this.confirmedBy = userId;
        this.confirmedAt = at;
    }

    public void skip() {
        status = Status.SKIPPED;
    }

    public void reopen() {
        status = Status.PENDING;
    }

    public void setFormPrintId(Long formPrintId) {
        this.formPrintId = formPrintId;
    }

    public Long getId() {
        return id;
    }

    public Long getBatchId() {
        return batchId;
    }

    public int getYear() {
        return year;
    }

    public Long getHouseholdId() {
        return householdId;
    }

    public Long getFormPrintId() {
        return formPrintId;
    }

    public Status getStatus() {
        return status;
    }

    public Long getOrderId() {
        return orderId;
    }

    public OffsetDateTime getConfirmedAt() {
        return confirmedAt;
    }
}
