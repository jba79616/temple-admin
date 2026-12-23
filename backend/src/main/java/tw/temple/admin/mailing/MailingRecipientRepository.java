package tw.temple.admin.mailing;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface MailingRecipientRepository extends JpaRepository<MailingRecipient, Long> {

    /** 連到已刪除的戶不列（停寄）；active 不改，復原整戶後就是原本的寄／停寄。 */
    @Query("select r from MailingRecipient r left join fetch r.household h where h.id is null or h.deletedAt is null order by r.id")
    List<MailingRecipient> findAllOrdered();

    Optional<MailingRecipient> findByHouseholdId(Long householdId);

    boolean existsByHouseholdIsNullAndRecipientNameAndAddress(String recipientName, String address);
}
