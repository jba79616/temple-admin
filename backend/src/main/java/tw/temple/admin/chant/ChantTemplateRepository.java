package tw.temple.admin.chant;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import tw.temple.admin.light.LightCategory;

public interface ChantTemplateRepository extends JpaRepository<ChantTemplate, Long> {

    /** lightTypeId 是 null（八卦斗）時 Spring Data 會產生 IS NULL。 */
    Optional<ChantTemplate> findByLightTypeIdAndCategory(Long lightTypeId, LightCategory category);

    boolean existsByIntroAssetIdOrOutroAssetId(Long introAssetId, Long outroAssetId);
}
