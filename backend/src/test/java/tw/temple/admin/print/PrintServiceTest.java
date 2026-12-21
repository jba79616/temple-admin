package tw.temple.admin.print;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import tw.temple.admin.TestcontainersConfiguration;
import tw.temple.admin.calendar.Ganzhi;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdService;
import tw.temple.admin.household.HouseholdDtos.MemberView;
import tw.temple.admin.household.Member;
import tw.temple.admin.household.MemberRepository;
import tw.temple.admin.light.LightCategory;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.order.AnnualLightRecord;
import tw.temple.admin.order.AnnualLightRecordRepository;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.LightOrder;
import tw.temple.admin.order.OrderDtos.CreateCorrectionRequest;
import tw.temple.admin.order.OrderDtos.CreateOrderRequest;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.order.OrderService;
import tw.temple.admin.order.Settlement;
import tw.temple.admin.print.PrintService.ApplicationForm;
import tw.temple.admin.print.PrintService.BaguaCard;
import tw.temple.admin.print.PrintService.BaguaCards;
import tw.temple.admin.print.PrintService.Card;
import tw.temple.admin.print.PrintService.Cards;
import tw.temple.admin.print.PrintService.ChantList;
import tw.temple.admin.print.PrintService.ChantPerson;
import tw.temple.admin.print.PrintService.ChantSheet;
import tw.temple.admin.print.PrintService.FormHousehold;
import tw.temple.admin.print.PrintService.FormPerson;
import tw.temple.admin.print.PrintService.FormScope;
import tw.temple.admin.print.PrintService.NameList;
import tw.temple.admin.print.PrintService.PrintedCard;
import tw.temple.admin.print.PrintService.Wenshu;
import tw.temple.admin.print.PrintService.WenshuBatch;
import tw.temple.admin.print.PrintService.WenshuSheet;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class PrintServiceTest {

    @Autowired PrintService print;
    @Autowired HouseholdService households;
    @Autowired OrderService orders;
    @Autowired LightTypeRepository lightTypes;
    @Autowired UserRepository users;
    @Autowired ConfigService config;
    @Autowired AnnualLightRecordRepository annualRecords;
    @Autowired MemberRepository memberRepository;

    private static MemberInput member(String name, String ganzhi, Integer month, boolean leap, Integer day, String hour) {
        return new MemberInput(name, "M", null, null, null, null, ganzhi, month, leap, day, hour, null);
    }

    private static FormHousehold find(ApplicationForm form, Household h) {
        return form.households().stream().filter(x -> x.householdNumber().equals(h.getHouseholdNumber())).findFirst().orElseThrow();
    }

    private static List<FormPerson> people(FormHousehold h) {
        return h.blocks().stream().flatMap(b -> b.people().stream()).toList();
    }

    @Test
    void buildsApplicationFormsFromAYearsRecords() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household lit = households.create(new HouseholdInput("新北市", "三重區", "重新路1號", null, null, null,
            member("王申報", "甲戌", 4, true, 2, "子")), admin);
        households.addMember(lit.getId(), member("王沒安", "乙亥", null, false, null, null), admin);
        Household dark = households.create(new HouseholdInput(null, null, null, null, null, null,
            member("李全部", null, null, false, null, null)), admin);
        Long headId = households.detail(lit.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        orders.createCounter(new CreateOrderRequest(year, lit.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(headId, caiku.getId(), ItemAction.ADD, null, null))), admin);

        ApplicationForm all = print.applicationForm(FormScope.ALL, year);
        assertThat(all.title()).isEqualTo("參加安斗申報單");
        assertThat(all.templeRegion()).as("標題照舊系統在廟名前印縣市鄉鎮").isEqualTo("雲林縣元長鄉");
        assertThat(all.baguaTypes()).isEmpty();
        assertThat(all.households()).extracting(FormHousehold::householdNumber)
            .contains(lit.getHouseholdNumber(), dark.getHouseholdNumber());
        FormHousehold litAll = find(all, lit);
        assertThat(people(litAll)).extracting(FormPerson::name).containsExactly("王申報", "王沒安");
        assertThat(litAll.headName()).isEqualTo("王申報");
        assertThat(litAll.blocks()).singleElement().satisfies(b -> assertThat(b.address()).isEqualTo("新北市三重區重新路1號"));
        FormPerson p = people(litAll).get(0);
        assertThat(p.ganzhi()).isEqualTo("甲戌");
        assertThat(p.leap()).isTrue();
        assertThat(p.month()).isEqualTo((short) 4);
        assertThat(p.day()).isEqualTo((short) 2);
        assertThat(p.hour()).isEqualTo("子");

        ApplicationForm litForm = print.applicationForm(FormScope.LIT, year);
        assertThat(litForm.households()).extracting(FormHousehold::householdNumber)
            .contains(lit.getHouseholdNumber()).doesNotContain(dark.getHouseholdNumber());
        assertThat(people(find(litForm, lit))).as("有光明燈的戶印全戶在籍成員").extracting(FormPerson::name)
            .containsExactly("王申報", "王沒安");

        ApplicationForm bagua = print.applicationForm(FormScope.BAGUA, year);
        assertThat(bagua.title()).isEqualTo("八卦轉運斗");
        assertThat(bagua.templeRegion()).isEqualTo("雲林縣元長鄉");
        assertThat(bagua.baguaTypes()).hasSize(22);
        assertThat(bagua.baguaTypes().get(0).code()).isEqualTo("01");
        assertThat(bagua.baguaTypes().get(0).name()).isEqualTo("補財庫");
        assertThat(bagua.baguaTypes().get(21).name()).isEqualTo("制太陰");
        assertThat(people(find(bagua, lit))).as("有安八卦斗的戶印全戶在籍成員").extracting(FormPerson::name)
            .containsExactly("王申報", "王沒安");
        assertThat(bagua.households()).extracting(FormHousehold::householdNumber).doesNotContain(dark.getHouseholdNumber());

        Cards cards = print.cardsByYear(year, null, LightCategory.BAGUA, false);
        assertThat(cards.lightTypeName()).isEqualTo("八卦轉運斗");
        assertThat(cards.cards()).anySatisfy(c -> {
            assertThat(c.name()).isEqualTo("王申報");
            assertThat(c.shortName()).isEqualTo("八卦轉運斗");
            assertThat(c.detail()).isEqualTo("補財庫");
        });
        assertThat(print.cardsByYear(year, guangming.getId(), null, false).cards()).anySatisfy(c -> {
            assertThat(c.name()).isEqualTo("王申報");
            assertThat(c.shortName()).isEqualTo("光明");
            assertThat(c.detail()).isNull();
        });

        NameList list = print.nameList(year, null, LightCategory.BAGUA);
        assertThat(list.title()).isEqualTo("安奉 八卦轉運斗 善信名單");
        assertThat(list.groups()).anySatisfy(g -> {
            assertThat(g.householdNumber()).isEqualTo(lit.getHouseholdNumber());
            assertThat(g.rows()).extracting(r -> r.name()).containsExactly("王申報");
        });
    }

    @Test
    void applicationFormLeavesOutBaguaOnlyHouseholds() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household baguaOnly = households.create(new HouseholdInput("新北市", "三重區", "重新路2號", null, null, null,
            member("周只安斗", "甲戌", 4, false, 2, "子")), admin);
        Long headId = households.detail(baguaOnly.getId(), null).members().get(0).id();
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        orders.createCounter(new CreateOrderRequest(year, baguaOnly.getId(), null, null, null,
            List.of(new ItemInput(headId, caiku.getId(), ItemAction.ADD, null, null))), admin);

        assertThat(print.applicationForm(FormScope.LIT, year).households()).extracting(FormHousehold::householdNumber)
            .doesNotContain(baguaOnly.getHouseholdNumber());
        assertThat(print.applicationForm(FormScope.BAGUA, year).households()).extracting(FormHousehold::householdNumber)
            .contains(baguaOnly.getHouseholdNumber());
    }

    @Test
    void baguaFormPrintsWholeHouseholdsThatLitBaguaThatYear() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput("雲林縣", "元長鄉", "新吉村8號", null, null, null,
            member("鄭戶長", "甲戌", 4, false, 2, "子")), admin);
        households.addMember(h.getId(), new MemberInput("鄭北上", "M", "新北市", "三重區", "仁忠街8號", null, "辛巳", 9, false, 10,
            "辰", null), admin);
        households.addMember(h.getId(), member("鄭同住", "甲寅", 4, false, 17, null), admin);
        households.addMember(h.getId(), member("鄭已刪", "乙亥", null, false, null, null), admin);
        var views = households.detail(h.getId(), null).members();
        Long movedId = views.stream().filter(m -> m.name().equals("鄭北上")).findFirst().orElseThrow().id();
        Long goneId = views.stream().filter(m -> m.name().equals("鄭已刪")).findFirst().orElseThrow().id();
        // 只有排在戶長前面、住外地的那個人安八卦斗
        households.updateMember(movedId, new MemberInput("鄭北上", "M", "新北市", "三重區", "仁忠街8號", null, "辛巳", 9, false, 10,
            "辰", 0), admin);
        households.deleteMember(goneId, "除籍", null, admin);
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(movedId, caiku.getId(), ItemAction.ADD, null, null))), admin);

        Household lampOnly = households.create(new HouseholdInput("新北市", "三重區", "重新路8號", null, null, null,
            member("林光明", "丙子", 1, false, 1, "丑")), admin);
        Long lampHeadId = households.detail(lampOnly.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        orders.createCounter(new CreateOrderRequest(year, lampOnly.getId(), null, null, null,
            List.of(new ItemInput(lampHeadId, guangming.getId(), ItemAction.ADD, null, null))), admin);
        Household none = households.create(new HouseholdInput(null, null, null, null, null, null,
            member("林沒點", null, null, false, null, null)), admin);

        ApplicationForm bagua = print.applicationForm(FormScope.BAGUA, year);
        assertThat(bagua.households()).extracting(FormHousehold::householdNumber).as("沒安八卦斗的戶不印")
            .contains(h.getHouseholdNumber()).doesNotContain(lampOnly.getHouseholdNumber(), none.getHouseholdNumber());
        FormHousehold form = find(bagua, h);
        assertThat(form.headName()).isEqualTo("鄭戶長");
        assertThat(people(form)).extracting(FormPerson::name).as("全戶在籍成員都印，已刪除的不印")
            .containsExactlyInAnyOrder("鄭戶長", "鄭同住", "鄭北上");
        assertThat(form.blocks()).extracting(b -> b.address()).as("依成員住址分區塊，戶長那塊排第一")
            .containsExactly("雲林縣元長鄉新吉村8號", "新北市三重區仁忠街8號");
        assertThat(form.blocks().get(0).people()).extracting(FormPerson::name).containsExactly("鄭戶長", "鄭同住");
        assertThat(print.applicationForm(FormScope.BAGUA, year - 1).households()).extracting(FormHousehold::householdNumber)
            .as("別的年度沒安就不印").doesNotContain(h.getHouseholdNumber());
    }

    @Test
    void applicationFormGroupsMembersByAddressWithTheHeadsBlockFirst() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput("雲林縣", "元長鄉", "新吉村新庄46號", null, null, null,
            member("張戶長", "壬午", 6, false, 21, null)), admin);
        households.addMember(h.getId(), new MemberInput("張北上", "M", "新北市", "三重區", "仁忠街84號3樓", null, "辛巳", 9, false, 10,
            "辰", null), admin);
        households.addMember(h.getId(), member("張同住", "甲寅", 4, false, 17, null), admin);
        households.addMember(h.getId(), new MemberInput("張北上妻", "F", "新北市", "三重區", "仁忠街84號3樓", null, "壬子", 10, false, 5,
            "子", null), admin);
        households.addMember(h.getId(), new MemberInput("張國外", "M", null, null, "上海市打浦路38弄2號", null, null, null, false, null,
            null, null), admin);
        var views = households.detail(h.getId(), null).members();
        Long movedId = views.stream().filter(m -> m.name().equals("張北上")).findFirst().orElseThrow().id();
        // 外地的成員排到戶長前面，戶長那塊仍要排第一
        households.updateMember(movedId, new MemberInput("張北上", "M", "新北市", "三重區", "仁忠街84號3樓", null, "辛巳", 9, false, 10,
            "辰", 0), admin);
        var wenchang = lightTypes.findByName("文昌燈").orElseThrow();
        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(movedId, wenchang.getId(), ItemAction.ADD, null, null))), admin);

        FormHousehold form = find(print.applicationForm(FormScope.LIT, year), h);
        assertThat(form.headName()).isEqualTo("張戶長");
        assertThat(form.blocks()).extracting(b -> b.address())
            .as("只填街路的國外地址不接戶的縣市鄉鎮")
            .containsExactly("雲林縣元長鄉新吉村新庄46號", "新北市三重區仁忠街84號3樓", "上海市打浦路38弄2號");
        assertThat(form.blocks().get(0).people()).extracting(FormPerson::name).containsExactly("張戶長", "張同住");
        assertThat(form.blocks().get(1).people()).extracting(FormPerson::name).containsExactly("張北上", "張北上妻");
    }

    @Test
    void applicationFormPrintsTheFilledDouHeadOtherwiseTheHouseholdHead() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput("雲林縣", "元長鄉", "客厝村1號", null, null, null,
            member("黃立竤", "甲戌", 4, false, 2, "子")), admin);
        Long headId = households.detail(h.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(headId, caiku.getId(), ItemAction.ADD, null, null))), admin);

        assertThat(find(print.applicationForm(FormScope.LIT, year), h).headName()).as("空白印戶長").isEqualTo("黃立竤");

        households.update(h.getId(), new HouseholdInput("雲林縣", "元長鄉", "客厝村1號", null, null, null, null, " 黃蔡淑娟 "), admin);
        assertThat(households.detail(h.getId(), null).douHeadName()).isEqualTo("黃蔡淑娟");
        assertThat(find(print.applicationForm(FormScope.LIT, year), h).headName()).as("有填印填的，可以不是本戶成員").isEqualTo("黃蔡淑娟");
        assertThat(find(print.applicationForm(FormScope.ALL, year), h).headName()).isEqualTo("黃蔡淑娟");
        assertThat(find(print.applicationForm(FormScope.BAGUA, year), h).headName()).isEqualTo("黃蔡淑娟");

        households.update(h.getId(), new HouseholdInput("雲林縣", "元長鄉", "客厝村1號", null, null, null, null, "  "), admin);
        assertThat(households.detail(h.getId(), null).douHeadName()).as("清成空白").isNull();
        assertThat(find(print.applicationForm(FormScope.LIT, year), h).headName()).isEqualTo("黃立竤");
    }

    @Test
    void deletedMembersAreLeftOutOfPrintsAndHouseholdCounts() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput("新北市", "三重區", "重新路9號", null, null, null,
            member("陳在籍", "甲戌", 4, false, 2, "子")), admin);
        households.addMember(h.getId(), member("陳已刪", "乙亥", null, false, null, null), admin);
        var views = households.detail(h.getId(), null).members();
        Long headId = views.get(0).id();
        Long goneId = views.stream().filter(m -> m.name().equals("陳已刪")).findFirst().orElseThrow().id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(goneId, guangming.getId(), ItemAction.ADD, null, null))), admin);

        households.deleteMember(goneId, "重複建檔", null, admin);

        assertThat(print.cardsByYear(year, guangming.getId(), null, false).cards()).extracting(c -> c.name())
            .contains("陳在籍").doesNotContain("陳已刪");
        NameList list = print.nameList(year, guangming.getId(), null);
        assertThat(list.groups()).filteredOn(g -> g.householdNumber().equals(h.getHouseholdNumber())).singleElement()
            .satisfies(g -> assertThat(g.rows()).singleElement().satisfies(r -> {
                assertThat(r.name()).isEqualTo("陳在籍");
                assertThat(List.of(r.birthYear(), r.birthMonth(), r.birthDay(), r.birthHour())).containsExactly("甲戌", "4", "2", "子");
            }));
        assertThat(people(find(print.applicationForm(FormScope.LIT, year), h))).extracting(FormPerson::name).containsExactly("陳在籍");
        assertThat(households.search(String.valueOf(h.getHouseholdNumber()))).singleElement()
            .satisfies(s -> assertThat(s.lanternCount()).isEqualTo(1));
    }

    @Test
    void voidedOrderHasNoCardsToPrint() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput(null, null, null, null, null, null,
            member("周作廢", "丙子", 1, false, 1, "丑")), admin);
        Long headId = households.detail(h.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        LightOrder order = orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null))), admin);
        assertThat(print.cardsByOrder(order.getId()).cards()).extracting(c -> c.name()).containsExactly("周作廢");

        orders.voidOrder(order.getId(), "開錯", admin);

        assertThatThrownBy(() -> print.cardsByOrder(order.getId())).hasMessageContaining("已作廢");
    }

    @Test
    void unprintedCardsDropOutOnceMarkedAndComeBackWhenTheLampIsRelit() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput("台北市", "大同區", "延平北路1號", null, null, null,
            member("吳先印", "甲子", 1, false, 1, "子")), admin);
        households.addMember(h.getId(), member("吳後來", "乙丑", 2, false, 2, "丑"), admin);
        var views = households.detail(h.getId(), null).members();
        Long firstId = views.get(0).id();
        Long laterId = views.get(1).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        LightOrder order = orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(firstId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(laterId, guangming.getId(), ItemAction.ADD, null, null))), admin);
        Cards ofOrder = print.cardsByOrder(order.getId());
        assertThat(ofOrder.excludedCount()).isZero();
        Card first = ofOrder.cards().get(0);
        assertThat(first.name()).isEqualTo("吳先印");

        assertThat(print.markCardsPrinted(List.of(printed(first)), null)).isEqualTo(1);

        assertThat(unprintedNames(year, guangming.getId())).contains("吳後來").doesNotContain("吳先印");
        assertThat(print.cardsByYear(year, guangming.getId(), null, false).cards()).extracting(Card::name).contains("吳先印", "吳後來");
        Cards ofHousehold = print.cardsByHousehold(h.getId(), year);
        assertThat(ofHousehold.householdNumber()).isEqualTo(h.getHouseholdNumber());
        assertThat(ofHousehold.cards()).extracting(Card::name).containsExactly("吳先印", "吳後來");

        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(firstId, guangming.getId(), ItemAction.REMOVE, null, null))), admin);
        assertThat(print.markCardsPrinted(List.of(printed(first)), null)).isZero();
        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(firstId, guangming.getId(), ItemAction.ADD, null, null))), admin);
        assertThat(unprintedNames(year, guangming.getId())).contains("吳先印", "吳後來");
        assertThat(print.markCardsPrinted(List.of(printed(first)), null)).as("開著的舊頁面不能標掉重點後的新卡").isZero();
        assertThat(unprintedNames(year, guangming.getId())).contains("吳先印");
        Cards ofOriginal = print.cardsByOrder(order.getId());
        assertThat(ofOriginal.cards()).as("原單那盞燈已經被別張單重點").extracting(Card::name).containsExactly("吳後來");
        assertThat(ofOriginal.excludedCount()).isEqualTo(1);

        assertThatThrownBy(() -> print.markCardsPrinted(List.of(), null)).hasMessageContaining("沒有要標記的卡片");
    }

    @Test
    void correctionOrderPrintsOnlyTheLampsItAddsAndTheyCanBeMarked() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput("台中市", "西區", "民權路2號", null, null, null,
            member("鄭換燈", "丙寅", 3, false, 3, "寅")), admin);
        Long headId = households.detail(h.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        var wenchang = lightTypes.findByName("文昌燈").orElseThrow();
        LightOrder original = orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null))), admin);

        LightOrder correction = orders.correctOrder(original.getId(), new CreateCorrectionRequest(null, null, null, "改點文昌燈",
            Settlement.CASH, List.of(new ItemInput(headId, guangming.getId(), ItemAction.REMOVE, null, null),
                new ItemInput(headId, wenchang.getId(), ItemAction.ADD, null, null))), admin);

        Cards cards = print.cardsByOrder(correction.getId());
        assertThat(cards.householdNumber()).isEqualTo(h.getHouseholdNumber());
        assertThat(cards.cards()).hasSize(1);
        Card added = cards.cards().get(0);
        assertThat(added.shortName()).isEqualTo(wenchang.getShortName());
        assertThat(cards.excludedCount()).isZero();
        Cards ofOriginal = print.cardsByOrder(original.getId());
        assertThat(ofOriginal.cards()).as("原單的光明燈已被更正單取消").isEmpty();
        assertThat(ofOriginal.excludedCount()).isEqualTo(1);

        assertThat(print.markCardsPrinted(List.of(printed(added)), null)).isEqualTo(1);
        assertThat(unprintedNames(year, wenchang.getId())).doesNotContain("鄭換燈");
    }

    @Test
    void orderCardsLeaveOutDeletedMembersAndDropTheHouseholdNumberAcrossHouseholds() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household mine = households.create(new HouseholdInput("台南市", "東區", "勝利路3號", null, null, null,
            member("許本戶", "丁卯", 4, false, 4, "卯")), admin);
        households.addMember(mine.getId(), member("許後刪", "戊辰", 5, false, 5, "辰"), admin);
        Household other = households.create(new HouseholdInput("台南市", "北區", "公園路4號", null, null, null,
            member("葉別戶", "己巳", 6, false, 6, "巳")), admin);
        var mineMembers = households.detail(mine.getId(), null).members();
        Long headId = mineMembers.get(0).id();
        Long laterId = mineMembers.get(1).id();
        Long otherId = households.detail(other.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        var wenchang = lightTypes.findByName("文昌燈").orElseThrow();
        LightOrder original = orders.createCounter(new CreateOrderRequest(year, mine.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(laterId, guangming.getId(), ItemAction.ADD, null, null))), admin);

        LightOrder crossHousehold = orders.correctOrder(original.getId(), new CreateCorrectionRequest(null, null, null, "補點文昌燈",
            Settlement.CASH, List.of(new ItemInput(headId, wenchang.getId(), ItemAction.ADD, null, null),
                new ItemInput(otherId, wenchang.getId(), ItemAction.ADD, null, null))), admin);
        Cards cross = print.cardsByOrder(crossHousehold.getId());
        assertThat(cross.cards()).extracting(Card::name).containsExactly("許本戶", "葉別戶");
        assertThat(cross.householdNumber()).as("卡片分屬兩戶，不能標成其中一戶").isNull();

        households.deleteMember(laterId, "過世", null, admin);
        Cards ofOriginal = print.cardsByOrder(original.getId());
        assertThat(ofOriginal.cards()).extracting(Card::name).containsExactly("許本戶");
        assertThat(ofOriginal.excludedCount()).isEqualTo(1);
        assertThat(ofOriginal.householdNumber()).isEqualTo(mine.getHouseholdNumber());
    }

    @Test
    void orderCardsAreHeadedWithTheHouseholdTheCardsActuallyBelongTo() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household a = households.create(new HouseholdInput("新竹市", "東區", "光復路5號", null, null, null,
            member("蔡甲戶", "庚午", 7, false, 7, "午")), admin);
        households.addMember(a.getId(), member("蔡搬走", "辛未", 8, false, 8, "未"), admin);
        Household b = households.create(new HouseholdInput("新竹市", "北區", "中正路6號", null, null, null,
            member("潘乙戶", "壬申", 9, false, 9, "申")), admin);
        var aMembers = households.detail(a.getId(), null).members();
        Long aHeadId = aMembers.get(0).id();
        Long moverId = aMembers.get(1).id();
        Long bHeadId = households.detail(b.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        var wenchang = lightTypes.findByName("文昌燈").orElseThrow();
        LightOrder original = orders.createCounter(new CreateOrderRequest(year, a.getId(), null, null, null,
            List.of(new ItemInput(aHeadId, guangming.getId(), ItemAction.ADD, null, null))), admin);

        LightOrder onlyOther = orders.correctOrder(original.getId(), new CreateCorrectionRequest(null, null, null, "幫乙戶補點",
            Settlement.CASH, List.of(new ItemInput(bHeadId, wenchang.getId(), ItemAction.ADD, null, null))), admin);
        Cards ofCorrection = print.cardsByOrder(onlyOther.getId());
        assertThat(ofCorrection.cards()).extracting(Card::name).containsExactly("潘乙戶");
        assertThat(ofCorrection.householdNumber()).as("更正單掛在甲戶，卡片全是乙戶的").isEqualTo(b.getHouseholdNumber());

        LightOrder moverOrder = orders.createCounter(new CreateOrderRequest(year, a.getId(), null, null, null,
            List.of(new ItemInput(moverId, guangming.getId(), ItemAction.ADD, null, null))), admin);
        households.moveMember(moverId, b.getId(), admin);
        Cards afterMove = print.cardsByOrder(moverOrder.getId());
        assertThat(afterMove.cards()).extracting(Card::name).containsExactly("蔡搬走");
        assertThat(afterMove.householdNumber()).as("成員搬到乙戶，當年的燈跟著搬").isEqualTo(b.getHouseholdNumber());

        orders.createCounter(new CreateOrderRequest(year, b.getId(), null, null, null,
            List.of(new ItemInput(moverId, guangming.getId(), ItemAction.REMOVE, null, null))), admin);
        Cards nothingLeft = print.cardsByOrder(moverOrder.getId());
        assertThat(nothingLeft.cards()).isEmpty();
        assertThat(nothingLeft.householdNumber()).as("沒有卡可印時用單據的戶").isEqualTo(a.getHouseholdNumber());
    }

    private static PrintedCard printed(Card card) {
        return new PrintedCard(card.recordId(), card.orderItemId());
    }

    private List<String> unprintedNames(int year, Long lightTypeId) {
        return print.cardsByYear(year, lightTypeId, null, true).cards().stream().map(Card::name).toList();
    }

    @Test
    void wenshuPrintsOneSheetPerBaguaLampOfAHousehold() {
        User admin = users.findByUsername("admin").orElseThrow();
        Household h = households.create(new HouseholdInput("雲林縣", "元長鄉", "內寮村好收路5-6號", null, null, null,
            member("林戶長", "壬辰", 12, false, 9, "子")), admin);
        households.addMember(h.getId(), new MemberInput("林女兒", "F", "臺北市", "大安區", "復興南路一段1號", null, "乙亥", 6, true, 30,
            null, null), admin);
        households.addMember(h.getId(), member("林沒安斗", null, null, false, null, null), admin);
        households.addMember(h.getId(), member("林已刪", null, null, false, null, null), admin);
        var views = households.detail(h.getId(), null).members();
        Long headId = idOf(views, "林戶長");
        Long daughterId = idOf(views, "林女兒");
        Long goneId = idOf(views, "林已刪");
        var jianfeng = lightTypes.findByName("制劍鋒").orElseThrow();
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        var taiyin = lightTypes.findByName("制太陰").orElseThrow();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        orders.createCounter(new CreateOrderRequest(2026, h.getId(), null, null, null,
            List.of(new ItemInput(daughterId, taiyin.getId(), ItemAction.ADD, null, null),
                new ItemInput(daughterId, caiku.getId(), ItemAction.ADD, null, null),
                new ItemInput(daughterId, jianfeng.getId(), ItemAction.ADD, null, null),
                new ItemInput(headId, jianfeng.getId(), ItemAction.ADD, null, null),
                new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(goneId, caiku.getId(), ItemAction.ADD, null, null))), admin);
        households.deleteMember(goneId, "重複建檔", null, admin);

        String lanternYear = config.get(ConfigService.CURRENT_YEAR);
        config.update(ConfigService.CURRENT_YEAR, "2026", admin);
        Wenshu all;
        try {
            all = print.wenshu(h.getId(), null);
        } finally {
            config.update(ConfigService.CURRENT_YEAR, lanternYear, admin);
        }
        assertThat(all.householdNumber()).isEqualTo(h.getHouseholdNumber());
        assertThat(all.year()).as("沒指定年度用安燈年度").isEqualTo(2026);
        assertThat(all.ganzhiYear()).isEqualTo("丙午");
        assertThat(all.prayerMonth()).isEqualTo(config.get(ConfigService.PRAYER_MONTH));
        assertThat(all.templeName()).isEqualTo(config.get(ConfigService.TEMPLE_NAME));
        assertThat(all.templeAddress()).isEqualTo(config.get(ConfigService.TEMPLE_ADDRESS));
        assertThat(all.sheets()).as("一盞八卦斗一張，照成員順序再照斗型順序；光明燈、沒安斗的人、已刪除成員都不印")
            .extracting(s -> s.name() + "/" + s.baguaName())
            .containsExactly("林戶長/制劍鋒", "林女兒/補財庫", "林女兒/制劍鋒", "林女兒/制太陰");
        assertThat(all.sheets()).extracting(WenshuSheet::recordId).doesNotHaveDuplicates();
        WenshuSheet head = all.sheets().get(0);
        assertThat(head.memberId()).isEqualTo(headId);
        assertThat(head.gender()).isEqualTo("M");
        assertThat(head.cityDistrict()).isEqualTo("雲林縣元長鄉");
        assertThat(head.address()).isEqualTo("內寮村好收路5-6號");
        assertThat(head.ganzhi()).isEqualTo("壬辰");
        assertThat(head.month()).isEqualTo((short) 12);
        assertThat(head.day()).isEqualTo((short) 9);
        assertThat(head.hour()).isEqualTo("子");
        WenshuSheet daughter = all.sheets().get(1);
        assertThat(daughter.memberId()).isEqualTo(daughterId);
        assertThat(daughter.gender()).isEqualTo("F");
        assertThat(daughter.cityDistrict()).isEqualTo("臺北市大安區");
        assertThat(daughter.leap()).isTrue();
        assertThat(daughter.hour()).isNull();
        assertThat(all.sheets()).extracting(WenshuSheet::householdNumber).containsOnly(h.getHouseholdNumber());

        Wenshu otherYear = print.wenshu(h.getId(), 2027);
        assertThat(otherYear.year()).isEqualTo(2027);
        assertThat(otherYear.ganzhiYear()).isEqualTo("丁未");
        assertThat(otherYear.sheets()).as("別年沒安斗就沒有文疏").isEmpty();
        assertThatThrownBy(() -> print.wenshu(-1L, null)).isInstanceOf(ApiException.class).hasMessageContaining("找不到戶");
    }

    @Test
    void wenshuByScopePrintsEveryBaguaLampOfTheYearAndLegacyLampsWithoutAName() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household bagua = households.create(new HouseholdInput(null, null, null, null, null, null,
            member("郭安斗", "甲子", 1, false, 1, "子")), admin);
        households.addMember(bagua.getId(), member("郭沒安", null, null, false, null, null), admin);
        Household lit = households.create(new HouseholdInput(null, null, null, null, null, null,
            member("黃光明", null, null, false, null, null)), admin);
        Household old = households.create(new HouseholdInput(null, null, null, null, null, null,
            member("許舊斗", null, null, false, null, null)), admin);
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        var legacy = lightTypes.findAll().stream().filter(t -> "bagua".equals(t.getLegacyCode())).findFirst().orElseThrow();
        Long baguaHeadId = households.detail(bagua.getId(), null).members().get(0).id();
        Long litHeadId = households.detail(lit.getId(), null).members().get(0).id();
        Long oldHeadId = households.detail(old.getId(), null).members().get(0).id();
        orders.createCounter(new CreateOrderRequest(year, bagua.getId(), null, null, null,
            List.of(new ItemInput(baguaHeadId, caiku.getId(), ItemAction.ADD, null, null))), admin);
        orders.createCounter(new CreateOrderRequest(year, lit.getId(), null, null, null,
            List.of(new ItemInput(litHeadId, guangming.getId(), ItemAction.ADD, null, null))), admin);
        // 舊系統匯入的斗放在沒人用的年度，免得沒有單據明細的紀錄混進別的測試的整年安燈卡
        int legacyYear = 1990;
        Member oldHead = memberRepository.findById(oldHeadId).orElseThrow();
        annualRecords.save(new AnnualLightRecord(legacyYear, oldHead, legacy, old, 500, null));

        Wenshu all = print.wenshuByScope(FormScope.BAGUA, year, null, null);
        assertThat(all.householdNumber()).isNull();
        assertThat(all.year()).isEqualTo(year);
        assertThat(all.ganzhiYear()).isEqualTo(Ganzhi.ofYear(year));
        assertThat(namesOf(all)).as("只印安斗的那位，同戶沒安斗的不印").contains("郭安斗").doesNotContain("郭沒安", "黃光明", "許舊斗");
        assertThat(all.sheets()).filteredOn(p -> p.name().equals("郭安斗")).singleElement()
            .satisfies(p -> assertThat(p.baguaName()).isEqualTo("補財庫"));
        assertThat(print.wenshuByScope(FormScope.BAGUA, legacyYear, null, null).sheets()).singleElement()
            .satisfies(p -> assertThat(p.name()).isEqualTo("許舊斗"))
            .satisfies(p -> assertThat(p.baguaName()).as("舊資料不知道分型，紅字留白手寫").isNull());
        assertThat(print.wenshuBatches(FormScope.BAGUA, year).stream().mapToInt(WenshuBatch::sheets).sum()).as("批次和整批印同一個範圍")
            .isEqualTo(all.sheets().size());
        assertThat(namesOf(print.wenshuByScope(FormScope.BAGUA, year - 50, null, null))).doesNotContain("郭安斗");
        assertThat(namesOf(print.wenshuByScope(FormScope.BAGUA, year, bagua.getHouseholdNumber(), lit.getHouseholdNumber())))
            .as("戶號區間只縮小範圍").containsExactly("郭安斗");

        for (FormScope scope : List.of(FormScope.LIT, FormScope.ALL)) {
            assertThatThrownBy(() -> print.wenshuByScope(scope, year, null, null)).isInstanceOf(ApiException.class)
                .hasMessageContaining("一盞八卦斗印一張");
            assertThatThrownBy(() -> print.wenshuBatches(scope, year)).isInstanceOf(ApiException.class);
        }
    }

    @Test
    void wenshuSplitsTheBaguaHouseholdsIntoBatchesByHouseholdNumber() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        var taiyin = lightTypes.findByName("制太陰").orElseThrow();
        List<Household> made = new ArrayList<>();
        for (String name : List.of("批一戶長", "批二戶長", "批三戶長")) {
            Household h = households.create(new HouseholdInput(null, null, null, null, null, null,
                member(name, null, null, false, null, null)), admin);
            Long id = households.detail(h.getId(), null).members().get(0).id();
            orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
                List.of(new ItemInput(id, caiku.getId(), ItemAction.ADD, null, null),
                    new ItemInput(id, taiyin.getId(), ItemAction.ADD, null, null))), admin);
            made.add(h);
        }

        Wenshu all = print.wenshuByScope(FormScope.BAGUA, year, null, null);
        int everyHousehold = all.sheets().stream().map(WenshuSheet::householdNumber).collect(Collectors.toSet()).size();
        List<WenshuBatch> batches = print.wenshuBatches(FormScope.BAGUA, year, 2);
        assertThat(batches).hasSize((everyHousehold + 1) / 2);
        assertThat(batches.subList(0, batches.size() - 1)).extracting(WenshuBatch::households).containsOnly(2);
        assertThat(batches.stream().mapToInt(WenshuBatch::households).sum()).isEqualTo(everyHousehold);
        assertThat(batches.stream().mapToInt(WenshuBatch::sheets).sum()).as("張數是盞數").isEqualTo(all.sheets().size());
        for (int i = 1; i < batches.size(); i++) {
            assertThat(batches.get(i).fromNumber()).as("批次依戶號排、不重疊").isGreaterThan(batches.get(i - 1).toNumber());
        }
        assertThat(batches.getLast().toNumber()).isEqualTo(made.get(2).getHouseholdNumber());

        Wenshu firstTwo = print.wenshuByScope(FormScope.BAGUA, year, made.get(0).getHouseholdNumber(), made.get(1).getHouseholdNumber());
        assertThat(namesOf(firstTwo)).containsExactly("批一戶長", "批一戶長", "批二戶長", "批二戶長");
        assertThat(print.wenshuBatches(FormScope.BAGUA, year - 50)).isEmpty();
        assertThatThrownBy(() -> print.wenshuBatches(FormScope.BAGUA, year, 0)).isInstanceOf(IllegalArgumentException.class);
    }

    private static Long idOf(List<MemberView> views, String name) {
        return views.stream().filter(m -> m.name().equals(name)).findFirst().orElseThrow().id();
    }

    @Test
    void baguaCardsPrintOneCardPerMemberAndTypeWithBirthAndTheFormAddress() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household h = households.create(new HouseholdInput("嘉義縣", "新港鄉", "福德路140巷57號", null, null, null,
            member("陳小卡", "辛酉", 3, true, 1, "辰")), admin);
        households.addMember(h.getId(), new MemberInput("林自己住", "F", "新北市", "土城區", "學府路一段68巷8弄2號3樓", null,
            null, null, false, null, null, null), admin);
        households.addMember(h.getId(), new MemberInput("李國外", "M", null, null, "308-1219 Johnson St.", null,
            "甲子", 12, false, 30, null, null), admin);
        households.addMember(h.getId(), member("王只點燈", "乙丑", 1, false, 1, "子"), admin);
        var views = households.detail(h.getId(), null).members();
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        var taiyin = lightTypes.findByName("制太陰").orElseThrow();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        LightOrder order = orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(views.get(0).id(), taiyin.getId(), ItemAction.ADD, null, null),
                new ItemInput(views.get(0).id(), caiku.getId(), ItemAction.ADD, null, null),
                new ItemInput(views.get(1).id(), caiku.getId(), ItemAction.ADD, null, null),
                new ItemInput(views.get(2).id(), taiyin.getId(), ItemAction.ADD, null, null),
                new ItemInput(views.get(3).id(), guangming.getId(), ItemAction.ADD, null, null))), admin);

        BaguaCards ofHousehold = print.baguaCardsByHousehold(h.getId(), year);
        assertThat(ofHousehold.householdNumber()).isEqualTo(h.getHouseholdNumber());
        assertThat(ofHousehold.cards()).as("一人一項一張、照成員順序再照斗型順序，只點光明燈的人不印")
            .extracting(c -> c.name() + "/" + c.typeName())
            .containsExactly("陳小卡/補財庫", "陳小卡/制太陰", "林自己住/補財庫", "李國外/制太陰");
        assertThat(ofHousehold.cards()).as("帶成員性別，前端男女分開印（男女用不同顏色的紙）")
            .extracting(BaguaCard::gender).containsExactly("M", "M", "F", "M");
        BaguaCard head = ofHousehold.cards().get(0);
        assertThat(head.cityDistrict() + head.street()).as("成員住址空白沿用戶住址").isEqualTo("嘉義縣新港鄉福德路140巷57號");
        assertThat(head.cityDistrict()).as("縣市鄉鎮與街路分開，前端在中間換行").isEqualTo("嘉義縣新港鄉");
        assertThat(head.ganzhi()).isEqualTo("辛酉");
        assertThat(head.leap()).isTrue();
        assertThat(head.month()).isEqualTo((short) 3);
        assertThat(head.day()).isEqualTo((short) 1);
        assertThat(head.hour()).isEqualTo("辰");
        BaguaCard own = ofHousehold.cards().get(2);
        assertThat(own.cityDistrict()).isEqualTo("新北市土城區");
        assertThat(own.street()).isEqualTo("學府路一段68巷8弄2號3樓");
        assertThat(own.ganzhi()).as("生辰空白原樣傳，前端印「吉」").isNull();
        assertThat(own.month()).isNull();
        assertThat(own.hour()).isNull();
        assertThat(ofHousehold.cards().get(3).cityDistrict()).as("成員只填街路就只印街路，跟申報單一樣").isEmpty();
        assertThat(ofHousehold.cards().get(3).street()).isEqualTo("308-1219 Johnson St.");

        assertThat(print.baguaCardsByYear(year).cards()).extracting(BaguaCard::recordId)
            .containsSubsequence(ofHousehold.cards().stream().map(BaguaCard::recordId).toList());
        assertThat(print.baguaCardsByYear(year).cards()).extracting(BaguaCard::name).doesNotContain("王只點燈");

        BaguaCards ofOrder = print.baguaCardsByOrder(order.getId());
        assertThat(ofOrder.cards()).hasSize(4);
        assertThat(ofOrder.excludedCount()).as("光明燈不算在八卦小卡的未列入").isZero();
        assertThat(ofOrder.householdNumber()).isEqualTo(h.getHouseholdNumber());

        orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(views.get(2).id(), taiyin.getId(), ItemAction.REMOVE, null, null))), admin);
        BaguaCards afterRemove = print.baguaCardsByOrder(order.getId());
        assertThat(afterRemove.cards()).extracting(BaguaCard::name).containsExactly("陳小卡", "陳小卡", "林自己住");
        assertThat(afterRemove.excludedCount()).isEqualTo(1);
        assertThat(print.baguaCardsByHousehold(h.getId(), year).cards()).extracting(BaguaCard::name).doesNotContain("李國外");

        LightOrder wrong = orders.createCounter(new CreateOrderRequest(year, h.getId(), null, null, null,
            List.of(new ItemInput(views.get(3).id(), caiku.getId(), ItemAction.ADD, null, null))), admin);
        assertThat(print.baguaCardsByOrder(wrong.getId()).cards()).extracting(BaguaCard::name).containsExactly("王只點燈");
        orders.voidOrder(wrong.getId(), "開錯", admin);
        assertThatThrownBy(() -> print.baguaCardsByOrder(wrong.getId())).hasMessageContaining("已作廢的單不能印八卦小卡");
    }

    private static List<String> chantNames(ChantList list, String title, Household... mine) {
        List<Integer> numbers = java.util.Arrays.stream(mine).map(Household::getHouseholdNumber).toList();
        return list.sheets().stream().filter(s -> s.title().equals(title)).findFirst().orElseThrow().people().stream()
            .filter(p -> numbers.contains(p.householdNumber())).map(ChantPerson::name).toList();
    }

    @Test
    void chantListHasASheetPerLampWithEachPersonOnceInSurnameStrokeOrder() {
        User admin = users.findByUsername("admin").orElseThrow();
        int year = config.currentYear();
        Household first = households.create(new HouseholdInput("雲林縣", "元長鄉", "頌經路1號", null, null, null,
            member("周戶長", "壬午", 9, true, 9, "未")), admin);
        Household later = households.create(new HouseholdInput("雲林縣", "元長鄉", "頌經路2號", null, null, null,
            member("周後戶", "丙子", 1, false, 1, "丑")), admin);
        households.addMember(first.getId(), member("丁沒生辰", null, 3, false, null, "子"), admin);
        households.addMember(first.getId(), member("周已刪", "乙亥", 1, false, 1, "子"), admin);
        households.addMember(first.getId(), member("周取消", "乙亥", 1, false, 1, "子"), admin);
        var views = households.detail(first.getId(), null).members();
        Long headId = views.get(0).id();
        Long blankId = views.get(1).id();
        Long goneId = views.get(2).id();
        Long cancelId = views.get(3).id();
        Long laterId = households.detail(later.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        var taisui = lightTypes.findByName("太歲燈").orElseThrow();
        var caiku = lightTypes.findByName("補財庫").orElseThrow();
        var taiyin = lightTypes.findByName("制太陰").orElseThrow();
        orders.createCounter(new CreateOrderRequest(year, later.getId(), null, null, null,
            List.of(new ItemInput(laterId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(laterId, caiku.getId(), ItemAction.ADD, null, null))), admin);
        orders.createCounter(new CreateOrderRequest(year, first.getId(), null, null, null,
            List.of(new ItemInput(blankId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(headId, taisui.getId(), ItemAction.ADD, null, null),
                new ItemInput(headId, taiyin.getId(), ItemAction.ADD, null, null),
                new ItemInput(headId, caiku.getId(), ItemAction.ADD, null, null),
                new ItemInput(blankId, caiku.getId(), ItemAction.ADD, null, null),
                new ItemInput(goneId, guangming.getId(), ItemAction.ADD, null, null),
                new ItemInput(cancelId, guangming.getId(), ItemAction.ADD, null, null))), admin);
        orders.createCounter(new CreateOrderRequest(year, first.getId(), null, null, null,
            List.of(new ItemInput(cancelId, guangming.getId(), ItemAction.REMOVE, null, null))), admin);
        households.deleteMember(goneId, "重複建檔", null, admin);

        ChantList list = print.chantList(year);
        assertThat(list.sheets()).extracting(ChantSheet::title).as("照範本的四張工作表").containsExactly("光明", "文昌", "太歲", "八卦");
        assertThat(list.sheets()).extracting(ChantSheet::name).as("封面用燈種全名，八卦用系統裡的「八卦轉運斗」")
            .containsExactly("光明燈", "文昌燈", "太歲燈", "八卦轉運斗");
        assertThat(chantNames(list, "光明", first, later)).as("依姓氏筆畫（丁 2 畫、周 8 畫，同姓再比名字：戶 4 畫、後 9 畫），不是戶號；取消的燈與刪除的成員不列")
            .containsExactly("丁沒生辰", "周戶長", "周後戶");
        assertThat(chantNames(list, "太歲", first, later)).containsExactly("周戶長");
        assertThat(chantNames(list, "文昌", first, later)).isEmpty();
        assertThat(chantNames(list, "八卦", first, later)).as("安兩盞八卦斗的人只列一次").containsExactly("丁沒生辰", "周戶長", "周後戶");
        for (ChantSheet sheet : list.sheets()) {
            assertThat(sheet.people()).extracting(ChantPerson::number).as("每張從 1 起連號")
                .containsExactlyElementsOf(java.util.stream.IntStream.rangeClosed(1, sheet.people().size()).boxed().toList());
        }
        ChantPerson head = list.sheets().get(0).people().stream().filter(p -> p.name().equals("周戶長")).findFirst().orElseThrow();
        assertThat(head.ganzhi()).isEqualTo("壬午");
        assertThat(head.leap()).isTrue();
        assertThat(head.month()).isEqualTo((short) 9);
        assertThat(head.day()).isEqualTo((short) 9);
        assertThat(head.hour()).isEqualTo("未");
        assertThat(head.gender()).isEqualTo("M");
        assertThat(head.birthIncomplete()).isFalse();
        ChantPerson blank = list.sheets().get(0).people().stream().filter(p -> p.name().equals("丁沒生辰")).findFirst().orElseThrow();
        assertThat(blank.ganzhi()).as("空值原樣傳，前端留白").isNull();
        assertThat(blank.birthIncomplete()).isTrue();
        assertThat(chantNames(print.chantList(year - 1), "光明", first, later)).as("別的年度沒安就不列").isEmpty();
    }

    private static List<String> namesOf(Wenshu wenshu) {
        return wenshu.sheets().stream().map(WenshuSheet::name).toList();
    }
}
