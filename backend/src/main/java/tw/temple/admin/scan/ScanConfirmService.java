package tw.temple.admin.scan;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdService;
import tw.temple.admin.household.Member;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.LightOrder;
import tw.temple.admin.order.OrderDtos.CreateOrderRequest;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.order.OrderService;
import tw.temple.admin.scan.ScanDtos.ConfirmRequest;
import tw.temple.admin.scan.ScanDtos.ConfirmResult;
import tw.temple.admin.scan.ScanDtos.NewMemberInput;
import tw.temple.admin.user.User;

/**
 * 確認畫面按 Enter：跟櫃台一樣，一戶一張單、一筆收款（OrderService.createCounter），日結照舊。
 * 新成員（照手寫打的）先建檔再一起開單，同一個交易，失敗就全部不算。登記日預設單子日期。
 */
@Service
@Transactional
public class ScanConfirmService {

    private final ScanDraftRepository drafts;
    private final ScanBatchRepository batches;
    private final HouseholdService households;
    private final OrderService orders;
    private final TempleClock clock;

    public ScanConfirmService(ScanDraftRepository drafts, ScanBatchRepository batches, HouseholdService households, OrderService orders,
                              TempleClock clock) {
        this.drafts = drafts;
        this.batches = batches;
        this.households = households;
        this.orders = orders;
        this.clock = clock;
    }

    public ConfirmResult confirm(Long draftId, ConfirmRequest req, User actor) {
        ScanDraft d = drafts.findById(draftId).orElseThrow(() -> ApiException.notFound("找不到這一戶的掃描草稿"));
        if (d.getStatus() == ScanDraft.Status.CONFIRMED) {
            throw ApiException.conflict("這一戶已經確認存檔過了" + (d.getOrderId() == null ? "" : "（單號 #" + d.getOrderId() + "）"));
        }
        Household h = households.get(d.getHouseholdId());
        if (h.isDeleted()) {
            throw ApiException.badRequest("第 " + h.getHouseholdNumber() + " 戶已刪除，不能確認存檔；請按略過，或先復原整戶");
        }
        ScanBatch batch = batches.findById(d.getBatchId()).orElseThrow();
        LocalDate registeredOn = req.registeredOn() == null ? batch.getFormDate() : req.registeredOn();
        List<ItemInput> items = new ArrayList<>(req.items());
        List<Long> newIds = new ArrayList<>();
        for (NewMemberInput n : req.newMembers() == null ? List.<NewMemberInput>of() : req.newMembers()) {
            Member m = households.addMember(d.getHouseholdId(), new MemberInput(n.name(), n.gender(), null, null, null, null,
                n.birthGanzhi(), n.birthMonth(), n.birthMonthIsLeap(), n.birthDay(), n.birthHourBranch(), null), actor);
            newIds.add(m.getId());
            for (Long type : n.lightTypeIds() == null ? List.<Long>of() : n.lightTypeIds()) {
                items.add(new ItemInput(m.getId(), type, ItemAction.ADD, null, null));
            }
        }
        if (items.isEmpty()) {
            d.confirm(null, actor.getId(), clock.now());
            return new ConfirmResult(d.getId(), null, 0, newIds);
        }
        LightOrder order = orders.createCounter(new CreateOrderRequest(d.getYear(), d.getHouseholdId(), registeredOn, null,
            "掃描匯入（第 " + batch.getId() + " 批）", items), actor);
        d.confirm(order.getId(), actor.getId(), clock.now());
        return new ConfirmResult(d.getId(), order.getId(), order.getTotalDue(), newIds);
    }
}
