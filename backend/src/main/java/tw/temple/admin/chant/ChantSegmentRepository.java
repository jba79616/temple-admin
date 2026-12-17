package tw.temple.admin.chant;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChantSegmentRepository extends JpaRepository<ChantSegment, Long> {

    List<ChantSegment> findByProgramIdOrderByPositionAscIdAsc(Long programId);

    List<ChantSegment> findByProgramIdIn(Collection<Long> programIds);

    Optional<ChantSegment> findByProgramIdAndAssetId(Long programId, Long assetId);

    List<ChantSegment> findByAssetId(Long assetId);

    long countByAssetId(Long assetId);
}
