package tw.temple.admin.duplicate;

import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tw.temple.admin.duplicate.DuplicateDtos.CheckRequest;
import tw.temple.admin.duplicate.DuplicateDtos.DismissRequest;
import tw.temple.admin.duplicate.DuplicateDtos.Group;
import tw.temple.admin.duplicate.DuplicateDtos.Match;
import tw.temple.admin.duplicate.DuplicateDtos.UndoDismissRequest;
import tw.temple.admin.user.CurrentUser;

@RestController
@RequestMapping("/api/duplicates")
public class DuplicateController {

    private final DuplicateService service;
    private final CurrentUser currentUser;

    public DuplicateController(DuplicateService service, CurrentUser currentUser) {
        this.service = service;
        this.currentUser = currentUser;
    }

    @GetMapping
    public List<Group> groups() {
        return service.groups();
    }

    /** 標「不是重複」；回傳這一組的成員，復原時帶回來。 */
    @PostMapping("/dismiss")
    public List<Long> dismiss(@Valid @RequestBody DismissRequest req) {
        return service.dismiss(req.key(), currentUser.get());
    }

    @PostMapping("/undo-dismiss")
    public void undoDismiss(@Valid @RequestBody UndoDismissRequest req) {
        service.undoDismiss(req.memberIds(), currentUser.get());
    }

    /** 新增、修改成員存檔前的提醒。只讀，不擋存檔。 */
    @PostMapping("/check")
    public List<Match> check(@Valid @RequestBody CheckRequest req) {
        return service.check(req);
    }
}
