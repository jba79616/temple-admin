package tw.temple.admin.scan;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** 一頁掃描的辨識結果（V12 scan_pages）。readings 是 {@link ScanDtos.RowResult} 清單的 JSON。 */
@Entity
@Table(name = "scan_pages")
public class ScanPage {

    /**
     * OK 讀到 QR 也找到四角；NO_QR 找到四角、讀不到 QR（要人指定戶）；NO_MARKERS 找不到四角（只能看圖、手動勾）；
     * UNKNOWN_FORM 有 QR 但不是這套系統印的或找不到快照；DUPLICATE 同一批同一戶同一頁又出現一次；IGNORED 人說不是申報單；FAILED 讀檔失敗。
     */
    public enum Status { OK, NO_QR, NO_MARKERS, UNKNOWN_FORM, DUPLICATE, IGNORED, FAILED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "batch_id", nullable = false)
    private Long batchId;

    @Column(name = "page_index", nullable = false)
    private int pageIndex;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    @Column(length = 200)
    private String problem;

    @Column(name = "qr_text", length = 100)
    private String qrText;

    @Column(nullable = false)
    private boolean aligned;

    @Column(nullable = false)
    private boolean manual;

    @Column(name = "form_print_id")
    private Long formPrintId;

    @Column(name = "page_no")
    private Integer pageNo;

    @Column(name = "page_total")
    private Integer pageTotal;

    @Column(name = "draft_id")
    private Long draftId;

    @Column(name = "image_path", length = 200)
    private String imagePath;

    @JdbcTypeCode(SqlTypes.JSON)
    private String readings;

    protected ScanPage() {
    }

    public ScanPage(Long batchId, int pageIndex) {
        this.batchId = batchId;
        this.pageIndex = pageIndex;
        this.status = Status.FAILED;
    }

    public void recognized(Status status, String problem, String qrText, boolean aligned, String imagePath) {
        this.status = status;
        this.problem = problem == null || problem.length() <= 200 ? problem : problem.substring(0, 200);
        this.qrText = qrText == null || qrText.length() <= 100 ? qrText : qrText.substring(0, 100);
        this.aligned = aligned;
        this.imagePath = imagePath;
    }

    public void attach(Long draftId, Long formPrintId, Integer pageNo, Integer pageTotal, String readings) {
        this.draftId = draftId;
        this.formPrintId = formPrintId;
        this.pageNo = pageNo;
        this.pageTotal = pageTotal;
        this.readings = readings;
    }

    public void assignManually(Status status) {
        this.manual = true;
        this.status = status;
        this.problem = null;
    }

    public void ignore() {
        this.status = Status.IGNORED;
        this.draftId = null;
    }

    public void setStatus(Status status) {
        this.status = status;
    }

    public void imageDeleted() {
        this.imagePath = null;
    }

    public Long getId() {
        return id;
    }

    public Long getBatchId() {
        return batchId;
    }

    public int getPageIndex() {
        return pageIndex;
    }

    public Status getStatus() {
        return status;
    }

    public String getProblem() {
        return problem;
    }

    public String getQrText() {
        return qrText;
    }

    public boolean isAligned() {
        return aligned;
    }

    public boolean isManual() {
        return manual;
    }

    public Long getFormPrintId() {
        return formPrintId;
    }

    public Integer getPageNo() {
        return pageNo;
    }

    public Integer getPageTotal() {
        return pageTotal;
    }

    public Long getDraftId() {
        return draftId;
    }

    public String getImagePath() {
        return imagePath;
    }

    public String getReadings() {
        return readings;
    }
}
