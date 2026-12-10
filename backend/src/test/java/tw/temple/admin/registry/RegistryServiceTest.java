package tw.temple.admin.registry;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import tw.temple.admin.TestcontainersConfiguration;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdService;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.order.ItemAction;
import tw.temple.admin.order.OrderDtos.CreateOrderRequest;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.order.OrderService;
import tw.temple.admin.registry.RegistryDtos.HouseholdRow;
import tw.temple.admin.registry.RegistryDtos.MemberRow;
import tw.temple.admin.registry.RegistryDtos.PageView;
import tw.temple.admin.user.User;
import tw.temple.admin.user.UserRepository;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class RegistryServiceTest {

    @Autowired RegistryService registry;
    @Autowired HouseholdService households;
    @Autowired OrderService orders;
    @Autowired LightTypeRepository lightTypes;
    @Autowired UserRepository users;

    private static MemberInput member(String name) {
        return new MemberInput(name, "M", null, null, null, null, "甲戌", 9, false, 9, null, null);
    }

    @Test
    void listsMembersAndHouseholdsWithThisYearsLanterns() {
        User admin = users.findByUsername("admin").orElseThrow();
        Household lit = households.create(new HouseholdInput("新北市", "三重區", "重新路1號", "02-1111-2222", null, null, member("王有燈")), admin);
        Household dark = households.create(new HouseholdInput(null, null, null, null, null, null, member("李沒燈")), admin);
        Long headId = households.detail(lit.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        orders.createCounter(new CreateOrderRequest(null, lit.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null))), admin);

        PageView<MemberRow> all = registry.members(0, 200, false, null);
        assertThat(all.items()).extracting(MemberRow::name).contains("王有燈", "李沒燈");
        assertThat(all.items()).isSortedAccordingTo((a, b) -> a.id().compareTo(b.id()));
        MemberRow row = all.items().stream().filter(r -> r.id().equals(headId)).findFirst().orElseThrow();
        assertThat(row.lanterns()).containsExactly("光明");
        assertThat(row.cityDistrict()).isEqualTo("新北市三重區");
        assertThat(row.address()).isEqualTo("重新路1號");
        assertThat(row.phone()).isEqualTo("02-1111-2222");
        assertThat(row.birthText()).isEqualTo("甲戌年 9月 9日 吉時 生");
        assertThat(row.zodiac()).isEqualTo("狗");

        PageView<MemberRow> litOnly = registry.members(0, 200, true, null);
        assertThat(litOnly.items()).extracting(MemberRow::name).contains("王有燈").doesNotContain("李沒燈");

        PageView<HouseholdRow> allHouseholds = registry.households(0, 200, false, null);
        assertThat(allHouseholds.items()).extracting(HouseholdRow::id).contains(lit.getId(), dark.getId());
        PageView<HouseholdRow> litHouseholds = registry.households(0, 200, true, null);
        assertThat(litHouseholds.items()).extracting(HouseholdRow::id).contains(lit.getId()).doesNotContain(dark.getId());
        HouseholdRow hr = litHouseholds.items().stream().filter(r -> r.id().equals(lit.getId())).findFirst().orElseThrow();
        assertThat(hr.headName()).isEqualTo("王有燈");
        assertThat(hr.memberCount()).isEqualTo(1);
        assertThat(hr.lanternCount()).isEqualTo(1);
        assertThat(hr.members()).extracting(MemberRow::name).containsExactly("王有燈");
        assertThat(hr.members().get(0).lanterns()).containsExactly("光明");

        PageView<MemberRow> small = registry.members(0, 1, false, null);
        assertThat(small.items()).hasSize(1);
        assertThat(small.size()).isEqualTo(1);
        assertThat(small.totalPages()).isGreaterThanOrEqualTo(2);
    }

    @Test
    void deletedMembersLanternsAreNotCountedInRegistry() {
        User admin = users.findByUsername("admin").orElseThrow();
        Household h = households.create(new HouseholdInput("新北市", "三重區", "重新路2號", null, null, null, member("陳刪後")), admin);
        Long headId = households.detail(h.getId(), null).members().get(0).id();
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        orders.createCounter(new CreateOrderRequest(null, h.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null))), admin);
        households.deleteMember(headId, "搬走", null, admin);

        PageView<HouseholdRow> all = registry.households(0, 200, false, null);
        HouseholdRow row = all.items().stream().filter(r -> r.id().equals(h.getId())).findFirst().orElseThrow();
        assertThat(row.lanternCount()).isZero();
        assertThat(registry.households(0, 200, true, null).items()).extracting(HouseholdRow::id).doesNotContain(h.getId());
    }

    @Test
    void searchesByNameAddressPhoneAndNumberInBothViews() {
        User admin = users.findByUsername("admin").orElseThrow();
        Household h = households.create(new HouseholdInput("台南市", "東區", "清單搜路7號", "06-7777-1234", null, null,
            member("清單搜戶長"), null, List.of(
                new MemberInput("清單搜外住", "F", "高雄市", "苓雅區", "清單外街135號", "0988-000-111", null, null, null, null, null, null),
                member("清單搜三"))), admin);
        Household other = households.create(new HouseholdInput("臺南市", "北區", "別路1號", null, null, null, member("清單別戶")), admin);
        var guangming = lightTypes.findByName("光明燈").orElseThrow();
        Long headId = households.detail(h.getId(), null).members().get(0).id();
        orders.createCounter(new CreateOrderRequest(null, h.getId(), null, null, null,
            List.of(new ItemInput(headId, guangming.getId(), ItemAction.ADD, null, null))), admin);

        // 人員檢視：姓名、住址（成員沒填用戶的）、電話（成員沒填用戶的）、戶號
        assertThat(registry.members(0, 200, false, null, "清單搜").items()).extracting(MemberRow::name)
            .containsExactly("清單搜戶長", "清單搜外住", "清單搜三");
        assertThat(registry.members(0, 200, false, null, "臺南市東區清單搜路").items()).extracting(MemberRow::name)
            .containsExactly("清單搜戶長", "清單搜三");
        assertThat(registry.members(0, 200, false, null, "清單外街").items()).extracting(MemberRow::name).containsExactly("清單搜外住");
        assertThat(registry.members(0, 200, false, null, "06-7777").items()).extracting(MemberRow::name)
            .containsExactly("清單搜戶長", "清單搜三");
        assertThat(registry.members(0, 200, false, null, "0988 000").items()).extracting(MemberRow::name).containsExactly("清單搜外住");
        // 戶號完全相同的排最前（電話含這幾個數字的也會列出，排在後面）；只打數字不比門牌
        assertThat(registry.members(0, 200, false, null, String.valueOf(h.getHouseholdNumber())).items().subList(0, 3))
            .extracting(MemberRow::householdId).containsOnly(h.getId());
        assertThat(registry.members(0, 200, false, null, "135").items()).extracting(MemberRow::name).doesNotContain("清單搜外住");
        // 搭配「只看今年有安燈的」與分頁
        assertThat(registry.members(0, 200, true, null, "清單搜").items()).extracting(MemberRow::name).containsExactly("清單搜戶長");
        PageView<MemberRow> firstPage = registry.members(0, 2, false, null, "清單搜");
        assertThat(firstPage.total()).isEqualTo(3);
        assertThat(firstPage.totalPages()).isEqualTo(2);
        assertThat(registry.members(1, 2, false, null, "清單搜").items()).extracting(MemberRow::name).containsExactly("清單搜三");

        // 戶檢視：成員的姓名或住址符合也列出整戶（含全部成員），台／臺一樣
        PageView<HouseholdRow> byMemberAddress = registry.households(0, 200, false, null, "高雄市苓雅區清單外");
        assertThat(byMemberAddress.items()).extracting(HouseholdRow::id).containsExactly(h.getId());
        assertThat(byMemberAddress.items().get(0).members()).hasSize(3);
        assertThat(registry.households(0, 200, false, null, "台南市").items()).extracting(HouseholdRow::id)
            .contains(h.getId(), other.getId());
        assertThat(registry.households(0, 200, false, null, "清單搜三").items()).extracting(HouseholdRow::id).containsExactly(h.getId());
        assertThat(registry.households(0, 200, false, null, "06-7777-1234").items()).extracting(HouseholdRow::id).containsExactly(h.getId());
        assertThat(registry.households(0, 200, false, null, "0988-000").items()).extracting(HouseholdRow::id).containsExactly(h.getId());
        assertThat(registry.households(0, 200, false, null, String.valueOf(other.getHouseholdNumber())).items().get(0).id())
            .isEqualTo(other.getId());
        assertThat(registry.households(0, 200, true, null, "清單").items()).extracting(HouseholdRow::id).containsExactly(h.getId());
        assertThat(registry.households(0, 200, false, null, "清單完全沒有").total()).isZero();
    }
}
