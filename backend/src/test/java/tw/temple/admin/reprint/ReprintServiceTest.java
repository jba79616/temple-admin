package tw.temple.admin.reprint;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import tw.temple.admin.TestcontainersConfiguration;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdService;
import tw.temple.admin.light.LightType;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.order.AnnualLightRecord;
import tw.temple.admin.order.AnnualLightRecordRepository;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.LightOrder;
import tw.temple.admin.order.OrderDtos.CreateOrderRequest;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.order.OrderService;
import tw.temple.admin.print.PrintService;
import tw.temple.admin.print.PrintService.Card;
import tw.temple.admin.print.PrintService.ChantList;
import tw.temple.admin.print.PrintService.ChantPerson;
import tw.temple.admin.print.PrintService.NameList;
import tw.temple.admin.print.PrintService.PrintedCard;
import tw.temple.admin.reprint.PrintMarks.Source;
import tw.temple.admin.reprint.PrintMarks.Status;
import tw.temple.admin.reprint.ReprintService.BatchPrint;
import tw.temple.admin.reprint.ReprintService.BatchView;
import tw.temple.admin.reprint.ReprintService.CreateRequest;
import tw.temple.admin.reprint.ReprintService.Filter;
import tw.temple.admin.reprint.ReprintService.KindSummary;
import tw.temple.admin.reprint.ReprintService.Mode;
import tw.temple.admin.reprint.ReprintService.Summary;
import tw.temple.admin.reprint.ReprintService.UnitView;
import tw.temple.admin.reprint.ReprintService.WithdrawalView;
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

/** 每個測試用自己的年度，彼此（和其他測試類別）的燈不會混在一起。 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ReprintServiceTest {

    @Autowired ReprintService reprint;
    @Autowired PrintMarks marks;
    @Autowired PrintService print;
    @Autowired HouseholdService households;
    @Autowired OrderService orders;
    @Autowired LightTypeRepository lightTypes;
    @Autowired AnnualLightRecordRepository records;
    @Autowired UserRepository users;

    private static final Filter UNPRINTED = new Filter(Mode.UNPRINTED, null, null, null);

    private User admin() {
        return users.findByUsername("admin").orElseThrow();
    }

    private LightType type(String name) {
        return lightTypes.findByName(name).orElseThrow();
    }

    private static MemberInput member(String name) {
        return new MemberInput(name, "M", null, null, null, null, "甲子", 1, false, 1, "子", null);
    }

    /** 建一戶，第一個名字是戶長；回傳成員 id，順序同 names。 */
    private List<Long> household(String... names) {
        Household h = households.create(new HouseholdInput("雲林縣", "元長鄉", "補印路1號", null, null, null, member(names[0])), admin());
        for (int i = 1; i < names.length; i++) {
            households.addMember(h.getId(), member(names[i]), admin());
        }
        return households.detail(h.getId(), null).members().stream().map(m -> m.id()).toList();
    }

    private Long householdIdOf(Long memberId) {
        return households.getMember(memberId).getHousehold().getId();
    }

    private LightOrder light(int year, LocalDate registeredOn, ItemAction action, Long memberId, String... typeNames) {
        List<ItemInput> items = java.util.Arrays.stream(typeNames).map(t -> new ItemInput(memberId, type(t).getId(), action, null, null)).toList();
        return orders.createCounter(new CreateOrderRequest(year, householdIdOf(memberId), registeredOn, null, null, items), admin());
    }

    private static int unprinted(Summary s, PrintKind kind) {
        return s.kinds().stream().filter(k -> k.kind() == kind).mapToInt(KindSummary::unprinted).sum();
    }

    private BatchView create(int year, Filter filter, PrintKind... kinds) {
        return reprint.create(new CreateRequest(year, List.of(kinds), filter, Map.of()), admin()).getFirst();
    }

    private List<ChantPerson> chantPeople(long batchId, String sheetTitle) {
        BatchPrint b = reprint.forPrint(batchId, PrintKind.CHANT);
        ChantList list = print.chantListOf(b.year(), b.records(), b.numbers());
        return list.sheets().stream().filter(s -> s.title().equals(sheetTitle)).findFirst().orElseThrow().people();
    }

    @Test
    void countsWhatIsStillUnprintedPerKindAndOnlyAPrintedBatchCounts() {
        int year = 2091;
        List<Long> ids = household("王補甲", "王補乙");
        light(year, null, ItemAction.ADD, ids.get(0), "光明燈", "補財庫");
        light(year, null, ItemAction.ADD, ids.get(1), "文昌燈");

        Summary before = reprint.summary(year, UNPRINTED);
        assertThat(unprinted(before, PrintKind.CARD)).isEqualTo(3);
        assertThat(unprinted(before, PrintKind.BAGUA_CARD)).isEqualTo(1);
        assertThat(unprinted(before, PrintKind.WENSHU)).isEqualTo(1);
        assertThat(unprinted(before, PrintKind.NAME_LIST)).as("光明王補甲、文昌王補乙、八卦王補甲").isEqualTo(3);
        assertThat(unprinted(before, PrintKind.CHANT)).isEqualTo(3);

        List<BatchView> created = reprint.create(new CreateRequest(year, List.of(PrintKind.values()), UNPRINTED, Map.of()), admin());
        assertThat(created).extracting(BatchView::kind).containsExactly(PrintKind.values());
        assertThat(created).allMatch(b -> b.status() == Status.PENDING && b.source() == Source.REPRINT);
        assertThat(unprinted(reprint.summary(year, UNPRINTED), PrintKind.CARD)).as("還沒按印好了不算印過").isEqualTo(3);

        BatchView cards = created.getFirst();
        BatchPrint toPrint = reprint.forPrint(cards.id(), PrintKind.CARD);
        assertThat(print.cardsOf(year, toPrint.records(), toPrint.excluded()).cards()).extracting(Card::name)
            .containsExactly("王補甲", "王補甲", "王補乙");
        assertThatThrownBy(() -> reprint.forPrint(cards.id(), PrintKind.CHANT)).hasMessageContaining("這一批是安燈卡");

        BatchView done = reprint.confirm(cards.id(), admin());
        assertThat(done.status()).isEqualTo(Status.PRINTED);
        assertThat(done.newCount()).isEqualTo(3);
        assertThat(unprinted(reprint.summary(year, UNPRINTED), PrintKind.CARD)).isZero();
        assertThat(print.cardsByYear(year, type("光明燈").getId(), null, true).cards()).as("整年列印頁的「只印還沒印過的」用同一份紀錄").isEmpty();
        assertThatThrownBy(() -> reprint.confirm(cards.id(), admin())).hasMessageContaining("已經標記過");

        BatchView undone = reprint.undo(cards.id(), admin());
        assertThat(undone.status()).isEqualTo(Status.UNDONE);
        assertThat(unprinted(reprint.summary(year, UNPRINTED), PrintKind.CARD)).as("卡紙：取消已印標記，回到還沒印").isEqualTo(3);

        BatchView baguaCards = created.get(1);
        reprint.discard(baguaCards.id());
        assertThat(reprint.summary(year, UNPRINTED).batches()).extracting(BatchView::id).doesNotContain(baguaCards.id());

        NameList guangming = print.nameListsOf(year, reprint.forPrint(created.get(3).id(), PrintKind.NAME_LIST).records()).getFirst();
        assertThat(guangming.lightTypeName()).isEqualTo("光明燈");
        assertThat(print.nameListsOf(year, reprint.forPrint(created.get(3).id(), PrintKind.NAME_LIST).records()))
            .extracting(NameList::lightTypeName).containsExactly("光明燈", "文昌燈", "八卦轉運斗");

        Card first = print.cardsByYear(year, type("光明燈").getId(), null, true).cards().getFirst();
        assertThat(print.markCardsPrinted(List.of(new PrintedCard(first.recordId(), first.orderItemId())), admin().getId())).isEqualTo(1);
        assertThat(unprinted(reprint.summary(year, UNPRINTED), PrintKind.CARD)).as("整年列印頁按「已印好」也算").isEqualTo(2);
        assertThat(reprint.summary(year, UNPRINTED).batches()).anyMatch(b -> b.source() == Source.PAGE && b.kind() == PrintKind.CARD);
    }

    @Test
    void chantNumbersContinueFromTheOriginalListAndReprintsKeepTheirNumbers() {
        int year = 2092;
        List<Long> first = household("林名冊", "王名冊", "白名冊");
        for (Long id : first) {
            light(year, null, ItemAction.ADD, id, "光明燈");
        }
        BatchView whole = reprint.markAll(year, PrintKind.CHANT, admin());
        assertThat(whole.source()).isEqualTo(Source.ALL);
        assertThat(whole.undoBlocked()).isNotNull();
        String guangming = String.valueOf(type("光明燈").getId());
        assertThat(marks.chantLast(year, guangming)).isEqualTo(3);
        assertThat(reprint.units(year, PrintKind.CHANT, new Filter(Mode.HOUSEHOLD, null, null,
                List.of(households.getMember(first.get(0)).getHousehold().getHouseholdNumber()))))
            .as("整份名冊照姓氏筆畫記號：王 4、白 5、林 8").extracting(UnitView::name, UnitView::chantNumber)
            .containsExactly(tuple("林名冊", 3), tuple("王名冊", 1),
                tuple("白名冊", 2));

        List<Long> later = household("龔後來", "丁後來");
        for (Long id : later) {
            light(year, null, ItemAction.ADD, id, "光明燈");
        }
        BatchView supplement = create(year, UNPRINTED, PrintKind.CHANT);
        BatchView racing = create(year, UNPRINTED, PrintKind.CHANT);
        assertThat(supplement.chantFrom()).isEqualTo(4);
        assertThat(supplement.chantTo()).isEqualTo(5);
        assertThat(chantPeople(supplement.id(), "光明")).as("補印這批照姓氏筆畫接著編：丁 2 畫在前、龔 22 畫在後")
            .extracting(ChantPerson::number, ChantPerson::name)
            .containsExactly(tuple(4, "丁後來"), tuple(5, "龔後來"));

        reprint.confirm(supplement.id(), admin());
        assertThat(marks.chantLast(year, guangming)).isEqualTo(5);
        assertThatThrownBy(() -> reprint.confirm(racing.id(), admin())).as("另一批也從 4 號編，會重複")
            .hasMessageContaining("已經編到第 5 號");
        reprint.discard(racing.id());

        BatchView reprintOld = create(year, new Filter(Mode.HOUSEHOLD, null, null,
            List.of(households.getMember(first.get(0)).getHousehold().getHouseholdNumber())), PrintKind.CHANT);
        assertThat(reprintOld.newCount()).as("重印已經在名冊上的人，不另外記").isZero();
        assertThat(chantPeople(reprintOld.id(), "光明")).extracting(ChantPerson::number).containsExactly(1, 2, 3);
        reprint.confirm(reprintOld.id(), admin());
        assertThat(marks.chantLast(year, guangming)).isEqualTo(5);

        List<Long> third = household("石第三");
        light(year, null, ItemAction.ADD, third.get(0), "光明燈");
        BatchView next = create(year, UNPRINTED, PrintKind.CHANT);
        assertThat(next.chantFrom()).isEqualTo(6);
        reprint.confirm(next.id(), admin());
        assertThatThrownBy(() -> reprint.undo(supplement.id(), admin())).as("名冊只能從最後一批取消").hasMessageContaining("最後一批");
        reprint.undo(next.id(), admin());
        assertThat(marks.chantLast(year, guangming)).isEqualTo(5);
        reprint.undo(supplement.id(), admin());
        assertThat(marks.chantLast(year, guangming)).isEqualTo(3);
        assertThat(unprinted(reprint.summary(year, UNPRINTED), PrintKind.CHANT)).isEqualTo(3);
    }

    @Test
    void cancelledLampsThatWerePrintedAreListedForWithdrawalAndRelightingReprintsTheCard() {
        int year = 2093;
        List<Long> ids = household("張抽掉", "張八卦");
        Long cancelled = ids.get(0);
        light(year, null, ItemAction.ADD, cancelled, "光明燈");
        light(year, null, ItemAction.ADD, ids.get(1), "補財庫", "制天狗");
        for (PrintKind kind : PrintKind.values()) {
            reprint.markAll(year, kind, admin());
        }
        assertThat(reprint.summary(year, UNPRINTED).withdrawals()).isEmpty();

        light(year, null, ItemAction.REMOVE, cancelled, "光明燈");
        light(year, null, ItemAction.REMOVE, ids.get(1), "制天狗");
        List<WithdrawalView> withdrawals = reprint.summary(year, UNPRINTED).withdrawals();
        assertThat(withdrawals).as("八卦斗還有一盞，名冊、疏文照舊念；取消的那盞小卡、文疏、安燈卡要抽")
            .extracting(WithdrawalView::kind, WithdrawalView::name)
            .containsExactlyInAnyOrder(
                tuple(PrintKind.CARD, "張抽掉"), tuple(PrintKind.NAME_LIST, "張抽掉"),
                tuple(PrintKind.CHANT, "張抽掉"), tuple(PrintKind.CARD, "張八卦"),
                tuple(PrintKind.BAGUA_CARD, "張八卦"), tuple(PrintKind.WENSHU, "張八卦"));
        WithdrawalView chant = withdrawals.stream().filter(w -> w.kind() == PrintKind.CHANT).findFirst().orElseThrow();
        assertThat(chant.chantNumber()).isNotNull();
        assertThat(chant.reason()).isEqualTo("這份的燈都取消了");

        WithdrawalView card = withdrawals.stream().filter(w -> w.kind() == PrintKind.CARD && w.name().equals("張抽掉")).findFirst().orElseThrow();
        assertThat(reprint.withdraw(card.itemIds(), admin())).isEqualTo(1);
        assertThat(reprint.summary(year, UNPRINTED).withdrawals()).noneMatch(w -> w.kind() == PrintKind.CARD && w.name().equals("張抽掉"));

        light(year, null, ItemAction.ADD, cancelled, "光明燈");
        Summary relit = reprint.summary(year, UNPRINTED);
        assertThat(unprinted(relit, PrintKind.CARD)).as("重點的燈是新卡要再印（跟原本 card_printed_at 一樣）").isEqualTo(1);
        assertThat(unprinted(relit, PrintKind.CHANT)).as("名冊沒抽掉，人還在名冊上，不用補").isZero();
        assertThat(relit.withdrawals()).noneMatch(w -> w.name().equals("張抽掉"));

        AnnualLightRecord baguaRecord = records.findByMemberIdAndLightTypeIdAndYear(ids.get(1), type("補財庫").getId(), year).orElseThrow();
        baguaRecord.activate(999, baguaRecord.getHousehold(), baguaRecord.getLastOrderItem());
        records.save(baguaRecord);
        assertThat(unprinted(reprint.summary(year, UNPRINTED), PrintKind.BAGUA_CARD)).as("重建狀態表只修單價，不算重點").isZero();
    }

    @Test
    void findsPeopleByRegistrationDateOrHouseholdNumberWhetherPrintedOrNot() {
        int year = 2094;
        List<Long> early = household("趙一月");
        List<Long> late = household("錢三月");
        light(year, LocalDate.of(2026, 1, 10), ItemAction.ADD, early.get(0), "太歲燈");
        light(year, LocalDate.of(2026, 3, 5), ItemAction.ADD, late.get(0), "太歲燈");
        reprint.markAll(year, PrintKind.CARD, admin());

        Filter january = new Filter(Mode.REGISTERED, LocalDate.of(2026, 1, 1), LocalDate.of(2026, 1, 31), null);
        List<UnitView> found = reprint.units(year, PrintKind.CARD, january);
        assertThat(found).extracting(UnitView::name).containsExactly("趙一月");
        assertThat(found.getFirst().printedAt()).as("印過的也找得到（重印印壞的卡）").isNotNull();
        assertThat(found.getFirst().registeredOn()).isEqualTo(LocalDate.of(2026, 1, 10));
        Summary s = reprint.summary(year, january);
        assertThat(s.kinds()).filteredOn(k -> k.kind() == PrintKind.CARD).singleElement()
            .satisfies(k -> {
                assertThat(k.matched()).isEqualTo(1);
                assertThat(k.unprinted()).isZero();
            });

        BatchView again = create(year, january, PrintKind.CARD);
        assertThat(again.count()).isEqualTo(1);
        assertThat(again.newCount()).isZero();
        assertThat(again.description()).isEqualTo("登記日期 115/01/01～115/01/31");

        Integer lateNumber = households.getMember(late.get(0)).getHousehold().getHouseholdNumber();
        assertThat(reprint.units(year, PrintKind.CARD, new Filter(Mode.HOUSEHOLD, null, null, List.of(lateNumber))))
            .extracting(UnitView::name).containsExactly("錢三月");
        assertThat(reprint.create(new CreateRequest(year, List.of(PrintKind.CARD, PrintKind.CHANT), new Filter(Mode.HOUSEHOLD, null, null,
                List.of(lateNumber)), Map.of(PrintKind.CHANT, List.of(PrintKind.sheetOf(records.findByYear(year).stream()
                .filter(r -> r.getMember().getId().equals(late.get(0))).findFirst().orElseThrow()) + ":" + late.get(0)))), admin()))
            .as("剔除的人不印；剔光了的種類不產生").extracting(BatchView::kind).containsExactly(PrintKind.CARD);

        assertThatThrownBy(() -> new Filter(Mode.REGISTERED, LocalDate.of(2026, 2, 1), LocalDate.of(2026, 1, 1), null))
            .hasMessageContaining("起日不能晚於迄日");
        assertThatThrownBy(() -> reprint.markAll(year, PrintKind.CARD, admin())).hasMessageContaining("沒有還沒印的");
    }

    @Test
    void deletedMembersArePulledOutOnlyWhenDeletedAfterPrinting() {
        int year = 2095;
        List<Long> ids = household("孫戶長", "孫過世");
        light(year, null, ItemAction.ADD, ids.get(1), "文昌燈");
        reprint.markAll(year, PrintKind.CARD, admin());
        households.deleteMember(ids.get(1), "過世", null, admin());
        assertThat(reprint.summary(year, UNPRINTED).withdrawals()).singleElement()
            .satisfies(w -> {
                assertThat(w.name()).isEqualTo("孫過世");
                assertThat(w.reason()).isEqualTo("成員已刪除");
            });
        assertThat(unprinted(reprint.summary(year, UNPRINTED), PrintKind.CARD)).isZero();
    }
}
