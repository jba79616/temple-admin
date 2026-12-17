package tw.temple.admin.scan;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface ScanPageRepository extends JpaRepository<ScanPage, Long> {

    List<ScanPage> findByBatchIdOrderByPageIndexAsc(Long batchId);

    List<ScanPage> findByDraftIdOrderByPageNoAscPageIndexAsc(Long draftId);

    @Modifying
    @Query("update ScanPage p set p.imagePath = null where p.batchId = :batchId")
    int clearImages(Long batchId);
}
