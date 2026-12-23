package tw.temple.admin.duplicate;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/** 這兩位標過「不是重複」；memberAId 一定小於 memberBId。 */
@Entity
@Table(name = "duplicate_dismissals")
public class DuplicateDismissal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "member_a_id", nullable = false, updatable = false)
    private Long memberAId;

    @Column(name = "member_b_id", nullable = false, updatable = false)
    private Long memberBId;

    @Column(name = "fingerprint_a", nullable = false, length = 64)
    private String fingerprintA;

    @Column(name = "fingerprint_b", nullable = false, length = 64)
    private String fingerprintB;

    @Column(name = "dismissed_by")
    private Long dismissedBy;

    @Column(name = "dismissed_at", nullable = false)
    private OffsetDateTime dismissedAt;

    protected DuplicateDismissal() {
    }

    DuplicateDismissal(Long memberAId, Long memberBId) {
        this.memberAId = memberAId;
        this.memberBId = memberBId;
    }

    void mark(String fingerprintA, String fingerprintB, Long by, OffsetDateTime at) {
        this.fingerprintA = fingerprintA;
        this.fingerprintB = fingerprintB;
        this.dismissedBy = by;
        this.dismissedAt = at;
    }

    boolean matches(String currentA, String currentB) {
        return fingerprintA.equals(currentA) && fingerprintB.equals(currentB);
    }

    public Long getId() {
        return id;
    }

    public Long getMemberAId() {
        return memberAId;
    }

    public Long getMemberBId() {
        return memberBId;
    }

    Map<String, Object> snapshot() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("memberAId", memberAId);
        map.put("memberBId", memberBId);
        map.put("dismissedAt", dismissedAt.toString());
        return map;
    }
}
