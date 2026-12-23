package tw.temple.admin.duplicate;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DuplicateDismissalRepository extends JpaRepository<DuplicateDismissal, Long> {

    List<DuplicateDismissal> findByMemberAIdInAndMemberBIdIn(Collection<Long> a, Collection<Long> b);
}
