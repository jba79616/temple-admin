package tw.temple.admin.household;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MemberRepository extends JpaRepository<Member, Long> {

    List<Member> findByHouseholdIdAndDeletedAtIsNullOrderBySortOrderAscIdAsc(Long householdId);

    Optional<Member> findFirstByHouseholdIdAndHeadTrueAndDeletedAtIsNull(Long householdId);

    List<Member> findByHouseholdIdAndDeletedAtIsNotNullOrderByDeletedAtDescIdAsc(Long householdId);

    int countByHouseholdIdAndDeletedAtIsNull(Long householdId);

    List<Member> findByLegacyIdIsNotNull();

    /** 整戶刪除時一起刪的成員，順序同戶頁。 */
    List<Member> findByHouseholdIdInAndDeletedWithHouseholdTrueOrderBySortOrderAscIdAsc(Collection<Long> householdIds);

    /** 單據、日結這些歷史畫面顯示的戶長：整戶刪除後仍是刪除前的戶長（每戶最多一位）。 */
    @Query("""
        select m from Member m
        where m.household.id in :householdIds and m.head = true and (m.deletedAt is null or m.deletedWithHousehold = true)
        """)
    List<Member> findHeadsIncludingDeletedHouseholds(@Param("householdIds") Collection<Long> householdIds);

    @Query("""
        select m from Member m join fetch m.household h
        where m.deletedAt is null
        order by h.householdNumber, m.sortOrder, m.id
        """)
    List<Member> findAllActiveOrdered();

    List<Member> findByHouseholdIdInAndDeletedAtIsNullOrderBySortOrderAscIdAsc(Collection<Long> householdIds);

    List<Member> findByHouseholdIdInAndHeadTrueAndDeletedAtIsNull(Collection<Long> householdIds);

    @Query(value = "select m from Member m join fetch m.household where m.deletedAt is null order by m.id",
           countQuery = "select count(m) from Member m where m.deletedAt is null")
    Page<Member> pageActive(Pageable pageable);

    String REGISTRY_MEMBER_FILTER = " where m.deletedAt is null"
        + " and (:lit = false or exists (select r.id from AnnualLightRecord r where r.member = m and r.year = :year and r.active = true))"
        + " and (:q = ''"
        + " or cast(h.householdNumber as string) = :q"
        + " or cast(m.id as string) = :q"
        + " or replace(m.name, '台', '臺')" + HouseholdRepository.LIKE
        + " or coalesce(m.phone, h.phone)" + HouseholdRepository.LIKE
        + " or (:addr = true and" + HouseholdRepository.MEMBER_ADDRESS + HouseholdRepository.LIKE + "))";

    /**
     * 戶籍清單的人員檢視：lit 只列該年有燈的人；q 比戶號、成員編號、姓名、電話（成員沒填用戶的）、
     * 住址（成員沒填用戶的），參數意思同 {@link HouseholdRepository#search}。
     */
    @Query(value = "select m from Member m join fetch m.household h " + REGISTRY_MEMBER_FILTER
        + " order by case when cast(h.householdNumber as string) = :q or cast(m.id as string) = :q then 0 else 1 end, m.id",
           countQuery = "select count(m) from Member m join m.household h " + REGISTRY_MEMBER_FILTER)
    Page<Member> pageRegistry(@Param("lit") boolean lit, @Param("year") int year, @Param("q") String q,
                              @Param("pattern") String pattern, @Param("addr") boolean addr, Pageable pageable);

    @Query("select coalesce(max(m.sortOrder), 0) from Member m where m.household.id = :householdId")
    int maxSortOrder(@Param("householdId") Long householdId);
}
