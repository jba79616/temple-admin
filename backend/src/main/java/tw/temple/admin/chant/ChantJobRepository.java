package tw.temple.admin.chant;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChantJobRepository extends JpaRepository<ChantJob, Long> {

    List<ChantJob> findByYearAndKindOrderByIdDesc(int year, ChantJob.Kind kind);

    List<ChantJob> findByStatusIn(Collection<ChantJob.Status> statuses);
}
