package tw.temple.admin.order;

import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    List<Payment> findByOrderIdOrderByIdAsc(Long orderId);

    @Query("select coalesce(sum(p.amount), 0L) from Payment p where p.order.id = :orderId")
    long sumByOrder(@Param("orderId") Long orderId);

    record YearPayments(int year, long count, long amount) {
    }

    /** 這一戶從 fromYear（安燈年度）起、沒作廢的單的收款筆數與合計。 */
    @Query("""
        select new tw.temple.admin.order.PaymentRepository$YearPayments(p.order.year, count(p), sum(p.amount)) from Payment p
        where p.order.household.id = :householdId and p.order.year >= :fromYear
          and p.order.status = tw.temple.admin.order.OrderStatus.ACTIVE
        group by p.order.year""")
    List<YearPayments> sumByYearSince(@Param("householdId") Long householdId, @Param("fromYear") int fromYear);

    @Query("""
        select p from Payment p
        where (cast(:after as LocalDate) is null or p.postedOn > :after) and p.postedOn <= :through
          and p.kind <> tw.temple.admin.order.PaymentKind.IMPORT
        order by p.postedOn, p.id""")
    List<Payment> findPostedBetweenExcludingImport(@Param("after") LocalDate after, @Param("through") LocalDate through);

    @Query("""
        select count(p) from Payment p
        where (cast(:after as LocalDate) is null or p.postedOn > :after) and p.postedOn <= :through
          and p.kind <> tw.temple.admin.order.PaymentKind.IMPORT""")
    long countPostedBetweenExcludingImport(@Param("after") LocalDate after, @Param("through") LocalDate through);

    @Query("""
        select coalesce(sum(p.amount), 0L) from Payment p
        where p.kind = :kind and (cast(:after as LocalDate) is null or p.postedOn > :after) and p.postedOn <= :through""")
    long sumByKindPostedBetween(@Param("kind") PaymentKind kind, @Param("after") LocalDate after, @Param("through") LocalDate through);
}
