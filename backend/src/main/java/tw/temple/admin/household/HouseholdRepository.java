package tw.temple.admin.household;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * 搜尋參數：{@code q} 是去頭尾空白的原字串（比戶號），{@code pattern} 是 {@code SearchText.likePattern(q)}
 * （比姓名、電話、地址；「台」視同「臺」），{@code addr} 是 false 時不比地址（只打數字時是要找戶號或電話，
 * 不該被門牌號碼帶出一堆戶；見 {@code SearchText.matchesAddress}）。地址比的是縣市＋鄉鎮市區＋街路門牌接起來的整串；
 * 成員地址空白時沿用戶的，所以成員比的是 {@code Member.printCityDistrict() + printAddress()} 那一串。
 */
public interface HouseholdRepository extends JpaRepository<Household, Long> {

    String HOUSEHOLD_ADDRESS = " replace(concat(coalesce(h.city, ''), coalesce(h.district, ''), coalesce(h.address, '')), '台', '臺') ";

    String MEMBER_ADDRESS = " replace(concat("
        + "case when m.city is null and m.district is null then concat(coalesce(h.city, ''), coalesce(h.district, '')) "
        + "else concat(coalesce(m.city, ''), coalesce(m.district, '')) end, "
        + "coalesce(m.address, h.address, '')), '台', '臺') ";

    String LIKE = " like :pattern escape '!' ";

    /** 戶號完全相同的排最前（打戶號按 Enter 開第一筆），其餘照戶號。 */
    String NUMBER_FIRST = " order by case when cast(h.householdNumber as string) = :q then 0 else 1 end, h.householdNumber";

    String MEMBER_MATCH = "replace(m.name, '台', '臺')" + LIKE
        + " or m.phone" + LIKE
        + " or (:addr = true and" + MEMBER_ADDRESS + LIKE + ")";

    /** q 是空字串就不篩；search、戶籍清單、已刪除的戶共用，成員限定是哪些由 members 決定。 */
    String QUERY_FILTER_HEAD = " (:q = ''"
        + " or cast(h.householdNumber as string) = :q"
        + " or h.phone" + LIKE
        + " or (:addr = true and" + HOUSEHOLD_ADDRESS + LIKE + ")"
        + " or exists (select m.id from Member m where m.household = h and ";

    /** 沒刪除的戶，比在籍成員。 */
    String HOUSEHOLD_FILTER = " h.deletedAt is null and" + QUERY_FILTER_HEAD + "m.deletedAt is null and (" + MEMBER_MATCH + ")))";

    /** 已刪除的戶，比跟著整戶刪除的成員。 */
    String DELETED_FILTER = " h.deletedAt is not null and" + QUERY_FILTER_HEAD + "m.deletedWithHousehold = true and (" + MEMBER_MATCH + ")))";

    @Query("select h from Household h where" + HOUSEHOLD_FILTER + NUMBER_FIRST)
    List<Household> search(@Param("q") String q, @Param("pattern") String pattern, @Param("addr") boolean addr, Pageable pageable);

    List<Household> findByLegacyIdIsNotNull();

    List<Household> findByDeletedAtIsNotNull();

    Optional<Household> findByHouseholdNumber(Integer householdNumber);

    /** 刪除、復原、加成員、移入成員先鎖住這一戶，同時操作時不會有在籍成員掛在已刪除的戶。 */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select h from Household h where h.id = :id")
    Optional<Household> findByIdForUpdate(@Param("id") Long id);

    @Query(value = "select h from Household h where h.deletedAt is null order by h.householdNumber",
           countQuery = "select count(h) from Household h where h.deletedAt is null")
    Page<Household> pageAll(Pageable pageable);

    /** 戶籍清單的「已刪除的戶」，最近刪的在前。 */
    @Query(value = "select h from Household h where" + DELETED_FILTER + " order by h.deletedAt desc, h.householdNumber",
           countQuery = "select count(h) from Household h where" + DELETED_FILTER)
    Page<Household> pageDeleted(@Param("q") String q, @Param("pattern") String pattern, @Param("addr") boolean addr, Pageable pageable);

    String REGISTRY_HOUSEHOLD_FILTER = " where (:lit = false or exists (select r.id from AnnualLightRecord r"
        + " where r.household = h and r.year = :year and r.active = true and r.member.deletedAt is null))"
        + " and" + HOUSEHOLD_FILTER;

    /** 戶籍清單的戶檢視：lit 只列該年有燈的戶；q 比戶號、電話、地址與任一在籍成員的姓名、電話、地址。 */
    @Query(value = "select h from Household h " + REGISTRY_HOUSEHOLD_FILTER + NUMBER_FIRST,
           countQuery = "select count(h) from Household h " + REGISTRY_HOUSEHOLD_FILTER)
    Page<Household> pageRegistry(@Param("lit") boolean lit, @Param("year") int year, @Param("q") String q,
                                 @Param("pattern") String pattern, @Param("addr") boolean addr, Pageable pageable);
}
