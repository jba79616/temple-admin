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
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import org.hibernate.annotations.UpdateTimestamp;
import tw.temple.admin.light.LightCategory;

/** 每格一份樣板：片頭、片尾、段間接法。開新年度時複製進 chant_programs；任何一年改了就跟著更新。 */
@Entity
@Table(name = "chant_templates")
public class ChantTemplate {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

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

    @Version
    private int version;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    protected ChantTemplate() {
    }

    public ChantTemplate(Slot slot) {
        this.lightTypeId = slot.lightTypeId();
        this.category = slot.category();
    }

    public void copyFrom(ChantProgram p) {
        this.introAssetId = p.getIntroAssetId();
        this.outroAssetId = p.getOutroAssetId();
        this.join = p.getJoin().copy();
    }

    public Map<String, Object> snapshot() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("slot", new Slot(lightTypeId, category).key());
        m.put("introAssetId", introAssetId);
        m.put("outroAssetId", outroAssetId);
        m.put("joinMode", join.getMode());
        m.put("gapMs", join.getGapMs());
        m.put("fadeMs", join.getFadeMs());
        m.put("crossfadeMs", join.getCrossfadeMs());
        return m;
    }

    public Long getId() {
        return id;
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
}
