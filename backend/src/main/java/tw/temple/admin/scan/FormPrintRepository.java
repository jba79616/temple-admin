package tw.temple.admin.scan;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface FormPrintRepository extends JpaRepository<FormPrint, Long> {

    Optional<FormPrint> findFirstByYearAndHouseholdIdAndContentHashAndLayoutVersionOrderByVersionDesc(int year, Long householdId,
                                                                                                    String contentHash, int layoutVersion);

    Optional<FormPrint> findByYearAndHouseholdNumberAndVersion(int year, int householdNumber, int version);

    @Query("select coalesce(max(f.version), 0) from FormPrint f where f.year = :year and f.householdNumber = :householdNumber")
    int maxVersion(int year, int householdNumber);

    /** 讀不到 QR、手動指定戶時用：這戶最新的一份（年度最大、版本最大） */
    Optional<FormPrint> findFirstByHouseholdIdOrderByYearDescVersionDesc(Long householdId);

    Optional<FormPrint> findFirstByHouseholdIdAndFormKindOrderByYearDescVersionDesc(Long householdId, String formKind);
}
