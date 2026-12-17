package tw.temple.admin.scan;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ScanDraftRepository extends JpaRepository<ScanDraft, Long> {

    Optional<ScanDraft> findByBatchIdAndYearAndHouseholdId(Long batchId, int year, Long householdId);

    List<ScanDraft> findByBatchId(Long batchId);

    List<ScanDraft> findByYearAndHouseholdIdAndIdNot(int year, Long householdId, Long id);
}
