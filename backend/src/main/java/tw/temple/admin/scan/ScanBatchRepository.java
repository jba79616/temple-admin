package tw.temple.admin.scan;

import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ScanBatchRepository extends JpaRepository<ScanBatch, Long> {

    List<ScanBatch> findAllByOrderByIdDesc();

    List<ScanBatch> findByFilesDeletedAtIsNullAndCreatedAtBefore(OffsetDateTime before);
}
