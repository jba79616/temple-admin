package tw.temple.admin.chant;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import tw.temple.admin.light.LightCategory;

public interface ChantProgramRepository extends JpaRepository<ChantProgram, Long> {

    List<ChantProgram> findByYear(int year);

    Optional<ChantProgram> findByYearAndLightTypeIdAndCategory(int year, Long lightTypeId, LightCategory category);

    boolean existsByIntroAssetIdOrOutroAssetId(Long introAssetId, Long outroAssetId);
}
