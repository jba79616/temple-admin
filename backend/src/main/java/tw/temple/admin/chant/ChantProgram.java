package tw.temple.admin.chant;

import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;
import tw.temple.admin.light.LightCategory;

/**
 * 一年一格的頌經：片頭、各段（chant_segments）、片尾，加上接法與目標響度。
 * version 是樂觀鎖：排序、剪輯、設定都要帶畫面上的 version，被別人改過就 409。
 * bgm_asset_id、bgm_gain_db 是第二步（背景音樂）預留的欄位，這一版不對應。
 */
@Entity
@Table(name = "chant_programs")
public class ChantProgram {

    public static final BigDecimal DEFAULT_TARGET_LUFS = new BigDecimal("-16.0");

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private int year;

    @Column(name = "light_type_id")
    private Long lightTypeId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private LightCategory category;

    @Column(name = "intro_asset_id")
    private Long introAssetId;

    @Column(name = "outro_asset_id")
    private Long outroAssetId;

    @Embedded
    private JoinSettings join = JoinSettings.defaults();

    @Column(name = "target_lufs", nullable = false, precision = 4, scale = 1)
    private BigDecimal targetLufs = DEFAULT_TARGET_LUFS;

    @Column(name = "manual_order", nullable = false)
    private boolean manualOrder;

    @Version
    private int version;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    protected ChantProgram() {
    }

    /** 開新的一年：片頭、片尾、接法從樣板帶入（沒有樣板就用預設）。 */
    public ChantProgram(int year, Slot slot, ChantTemplate template) {
        this.year = year;
        this.lightTypeId = slot.lightTypeId();
        this.category = slot.category();
        if (template != null) {
            this.introAssetId = template.getIntroAssetId();
            this.outroAssetId = template.getOutroAssetId();
            this.join = template.getJoin().copy();
        }
    }

    /** 讓 @Version 加一（排序、剪輯改的是段落，也要讓別人手上的畫面變舊）。 */
    public void touch() {
        this.updatedAt = OffsetDateTime.now();
    }

    public void setIntroAssetId(Long introAssetId) {
        this.introAssetId = introAssetId;
    }

    public void setOutroAssetId(Long outroAssetId) {
        this.outroAssetId = outroAssetId;
    }

    public void setJoin(JoinSettings join) {
        this.join = join;
    }

    public void setManualOrder(boolean manualOrder) {
        this.manualOrder = manualOrder;
    }

    public Slot slot() {
        return new Slot(lightTypeId, category);
    }

    public Map<String, Object> snapshot() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("year", year);
        m.put("slot", slot().key());
        m.put("introAssetId", introAssetId);
        m.put("outroAssetId", outroAssetId);
        m.put("joinMode", join.getMode());
        m.put("gapMs", join.getGapMs());
        m.put("fadeMs", join.getFadeMs());
        m.put("crossfadeMs", join.getCrossfadeMs());
        m.put("manualOrder", manualOrder);
        return m;
    }

    public Long getId() {
        return id;
    }

    public int getYear() {
        return year;
    }

    public Long getIntroAssetId() {
        return introAssetId;
    }

    public Long getOutroAssetId() {
        return outroAssetId;
    }

    public JoinSettings getJoin() {
        return join;
    }

    public BigDecimal getTargetLufs() {
        return targetLufs;
    }

    public boolean isManualOrder() {
        return manualOrder;
    }

    public int getVersion() {
        return version;
    }
}
