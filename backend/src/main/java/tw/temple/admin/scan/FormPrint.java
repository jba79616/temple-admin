package tw.temple.admin.scan;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** 一戶一年度一版的申報單版面快照（V12 form_prints）。pages 是 {@link ScanDtos.SnapPage} 的 JSON。 */
@Entity
@Table(name = "form_prints")
public class FormPrint {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private int year;

    @Column(name = "household_id", nullable = false)
    private Long householdId;

    @Column(name = "household_number", nullable = false)
    private int householdNumber;

    @Column(nullable = false)
    private int version;

    @Column(name = "layout_version", nullable = false)
    private int layoutVersion;

    @Column(name = "form_kind", nullable = false, length = 10)
    private String formKind;

    @Column(name = "page_count", nullable = false)
    private int pageCount;

    @Column(name = "content_hash", nullable = false, length = 64)
    private String contentHash;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private String pages;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @Column(name = "created_by")
    private Long createdBy;

    protected FormPrint() {
    }

    public FormPrint(int year, Long householdId, int householdNumber, int version, int layoutVersion, String formKind, int pageCount,
                     String contentHash, String pages, Long createdBy) {
        this.formKind = formKind;
        this.year = year;
        this.householdId = householdId;
        this.householdNumber = householdNumber;
        this.version = version;
        this.layoutVersion = layoutVersion;
        this.pageCount = pageCount;
        this.contentHash = contentHash;
        this.pages = pages;
        this.createdBy = createdBy;
    }

    public Long getId() {
        return id;
    }

    public int getYear() {
        return year;
    }

    public Long getHouseholdId() {
        return householdId;
    }

    public int getHouseholdNumber() {
        return householdNumber;
    }

    public int getVersion() {
        return version;
    }

    public int getLayoutVersion() {
        return layoutVersion;
    }

    public String getFormKind() {
        return formKind;
    }

    public int getPageCount() {
        return pageCount;
    }

    public String getPages() {
        return pages;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }
}
