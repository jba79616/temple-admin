package tw.temple.admin.chant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

/** 一段錄音在某一年某一格裡的位置與剪輯清單（edit，JSON 字串，內容見 {@link EditList}）。 */
@Entity
@Table(name = "chant_segments")
public class ChantSegment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "program_id", nullable = false, updatable = false)
    private Long programId;

    @Column(name = "asset_id", nullable = false, updatable = false)
    private Long assetId;

    @Column(nullable = false)
    private int position;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private String edit = "{}";

    @Column(name = "created_by")
    private Long createdBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    protected ChantSegment() {
    }

    public ChantSegment(Long programId, Long assetId, int position, Long createdBy) {
        this.programId = programId;
        this.assetId = assetId;
        this.position = position;
        this.createdBy = createdBy;
    }

    public void setPosition(int position) {
        this.position = position;
    }

    public void setEdit(String edit) {
        this.edit = edit;
    }

    public Long getId() {
        return id;
    }

    public Long getProgramId() {
        return programId;
    }

    public Long getAssetId() {
        return assetId;
    }

    public int getPosition() {
        return position;
    }

    public String getEdit() {
        return edit;
    }

    public OffsetDateTime getCreatedAt() {
        return createdAt;
    }
}
