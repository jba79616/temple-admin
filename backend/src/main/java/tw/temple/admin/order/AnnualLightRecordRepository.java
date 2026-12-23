package tw.temple.admin.order;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AnnualLightRecordRepository extends JpaRepository<AnnualLightRecord, Long> {

    Optional<AnnualLightRecord> findByMemberIdAndLightTypeIdAndYear(Long memberId, Long lightTypeId, int year);

    List<AnnualLightRecord> findByHouseholdIdAndYearAndActiveTrue(Long householdId, int year);

    List<AnnualLightRecord> findByMemberIdAndYearAndActiveTrue(Long memberId, int year);

    /** 列印與戶一覽只看在籍成員；已刪除成員的紀錄留著是為了復原，不該印出來。 */
    List<AnnualLightRecord> findByYearAndActiveTrueAndMemberDeletedAtIsNull(int year);

    long countByHouseholdIdAndYearAndActiveTrueAndMemberDeletedAtIsNull(Long householdId, int year);

    List<AnnualLightRecord> findByYearAndMemberIdInAndActiveTrue(int year, Collection<Long> memberIds);

    List<AnnualLightRecord> findByYearAndHouseholdIdInAndActiveTrueAndMemberDeletedAtIsNull(int year, Collection<Long> householdIds);

    record YearCount(int year, long count) {
    }

    /** 這一戶在籍成員從 fromYear 起每年有效的燈；看人不看紀錄掛在哪一戶。 */
    @Query("""
        select new tw.temple.admin.order.AnnualLightRecordRepository$YearCount(r.year, count(r)) from AnnualLightRecord r
        where r.member.household.id = :householdId and r.member.deletedAt is null and r.active = true and r.year >= :fromYear
        group by r.year""")
    List<YearCount> countActiveByYearSince(@Param("householdId") Long householdId, @Param("fromYear") int fromYear);

    /** 補印頁要連取消的燈一起看（列出取消了但單子已經印過的）。 */
    List<AnnualLightRecord> findByYear(int year);
}
