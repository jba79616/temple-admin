package tw.temple.admin.registry;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.common.SearchText;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.MemberView;
import tw.temple.admin.household.HouseholdRepository;
import tw.temple.admin.household.Member;
import tw.temple.admin.household.MemberRepository;
import tw.temple.admin.household.MemberViews;
import tw.temple.admin.order.AnnualLightRecord;
import tw.temple.admin.order.AnnualLightRecordRepository;
import tw.temple.admin.registry.RegistryDtos.HouseholdRow;
import tw.temple.admin.registry.RegistryDtos.MemberRow;
import tw.temple.admin.registry.RegistryDtos.PageView;
import tw.temple.admin.systemconfig.ConfigService;

@Service
@Transactional(readOnly = true)
public class RegistryService {

    private static final int MAX_SIZE = 200;

    private final MemberRepository members;
    private final HouseholdRepository households;
    private final AnnualLightRecordRepository records;
    private final MemberViews memberViews;
    private final ConfigService config;

    public RegistryService(MemberRepository members, HouseholdRepository households, AnnualLightRecordRepository records,
                           MemberViews memberViews, ConfigService config) {
        this.members = members;
        this.households = households;
        this.records = records;
        this.memberViews = memberViews;
        this.config = config;
    }

    public PageView<MemberRow> members(int page, int size, boolean litOnly, Integer yearParam) {
        return members(page, size, litOnly, yearParam, null);
    }

    /** q：姓名、住址（成員沒填用戶的）、電話、戶號或成員編號，「台」視同「臺」；空白不篩。 */
    public PageView<MemberRow> members(int page, int size, boolean litOnly, Integer yearParam, String q) {
        int year = yearOf(yearParam);
        Pageable pageable = pageable(page, size);
        String query = q == null ? "" : q.trim();
        Page<Member> found = query.isEmpty() && !litOnly ? members.pageActive(pageable)
            : members.pageRegistry(litOnly, year, query, SearchText.likePattern(query),
                SearchText.matchesAddress(query), pageable);
        Map<Character, String> taisui = memberViews.taisuiMap(year);
        List<Long> ids = found.getContent().stream().map(Member::getId).toList();
        Map<Long, List<String>> lanterns = lanternNames(ids.isEmpty() ? List.of() : records.findByYearAndMemberIdInAndActiveTrue(year, ids));
        List<MemberRow> rows = found.getContent().stream()
            .map(m -> toRow(m, taisui, lanterns.getOrDefault(m.getId(), List.of())))
            .toList();
        return new PageView<>(rows, found.getNumber(), found.getSize(), found.getTotalElements(), found.getTotalPages());
    }

    public PageView<HouseholdRow> households(int page, int size, boolean litOnly, Integer yearParam) {
        return households(page, size, litOnly, yearParam, null);
    }

    /** q：戶號、戶電話、戶地址，或任一在籍成員的姓名、電話、住址，「台」視同「臺」；空白不篩。 */
    public PageView<HouseholdRow> households(int page, int size, boolean litOnly, Integer yearParam, String q) {
        int year = yearOf(yearParam);
        Pageable pageable = pageable(page, size);
        String query = q == null ? "" : q.trim();
        Page<Household> found = query.isEmpty() && !litOnly ? households.pageAll(pageable)
            : households.pageRegistry(litOnly, year, query, SearchText.likePattern(query),
                SearchText.matchesAddress(query), pageable);
        List<Long> ids = found.getContent().stream().map(Household::getId).toList();
        return householdPage(found, year,
            ids.isEmpty() ? List.of() : members.findByHouseholdIdInAndDeletedAtIsNullOrderBySortOrderAscIdAsc(ids),
            ids.isEmpty() ? List.of() : records.findByYearAndHouseholdIdInAndActiveTrueAndMemberDeletedAtIsNull(year, ids));
    }

    /** 已刪除的戶，最近刪的在前。q 比的欄位同 {@link #households}，成員比跟著整戶刪除的人；燈數是這些人今年還留著的燈。 */
    public PageView<HouseholdRow> deletedHouseholds(int page, int size, String q) {
        int year = config.currentYear();
        String query = q == null ? "" : q.trim();
        Page<Household> found = households.pageDeleted(query, SearchText.likePattern(query), SearchText.matchesAddress(query), pageable(page, size));
        List<Long> ids = found.getContent().stream().map(Household::getId).toList();
        List<Member> people = ids.isEmpty() ? List.of() : members.findByHouseholdIdInAndDeletedWithHouseholdTrueOrderBySortOrderAscIdAsc(ids);
        List<Long> memberIds = people.stream().map(Member::getId).toList();
        return householdPage(found, year, people, memberIds.isEmpty() ? List.of() : records.findByYearAndMemberIdInAndActiveTrue(year, memberIds));
    }

    private PageView<HouseholdRow> householdPage(Page<Household> found, int year, List<Member> people, List<AnnualLightRecord> lit) {
        Map<Long, List<Member>> membersByHousehold = people.stream().collect(Collectors.groupingBy(m -> m.getHousehold().getId()));
        Map<Long, Long> lanternCounts = lit.stream().collect(Collectors.groupingBy(r -> r.getHousehold().getId(), Collectors.counting()));
        Map<Long, List<String>> lanterns = lanternNames(lit);
        Map<Character, String> taisui = memberViews.taisuiMap(year);
        List<HouseholdRow> rows = found.getContent().stream()
            .map(h -> toRow(h, membersByHousehold.getOrDefault(h.getId(), List.of()), lanternCounts.getOrDefault(h.getId(), 0L), taisui, lanterns))
            .toList();
        return new PageView<>(rows, found.getNumber(), found.getSize(), found.getTotalElements(), found.getTotalPages());
    }

    private int yearOf(Integer yearParam) {
        return yearParam == null ? config.currentYear() : yearParam;
    }

    private Pageable pageable(int page, int size) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_SIZE));
    }

    private Map<Long, List<String>> lanternNames(List<AnnualLightRecord> lit) {
        return lit.stream()
            .sorted(Comparator.comparingInt(r -> r.getLightType().getSortOrder()))
            .collect(Collectors.groupingBy(r -> r.getMember().getId(),
                Collectors.mapping(r -> r.getLightType().getShortName(), Collectors.toList())));
    }

    private MemberRow toRow(Member m, Map<Character, String> taisui, List<String> lanterns) {
        MemberView view = memberViews.toView(m, taisui);
        Household h = m.getHousehold();
        String phone = m.getPhone() != null ? m.getPhone() : h.getPhone();
        return new MemberRow(m.getId(), h.getId(), h.getHouseholdNumber(), m.getName(), m.getGender(), m.isHead(),
            view.birthText(), view.zodiac(), view.taisui(), m.printCityDistrict(), m.printAddress(), phone, lanterns);
    }

    private HouseholdRow toRow(Household h, List<Member> activeMembers, long lanternCount, Map<Character, String> taisui,
                               Map<Long, List<String>> lanterns) {
        Member head = activeMembers.stream().filter(Member::isHead).findFirst().orElse(null);
        MemberView headView = head == null ? null : memberViews.toView(head, taisui);
        String phone = h.getPhone() != null ? h.getPhone() : head == null ? null : head.getPhone();
        List<MemberRow> memberRows = activeMembers.stream()
            .map(m -> toRow(m, taisui, lanterns.getOrDefault(m.getId(), List.of())))
            .toList();
        return new HouseholdRow(h.getId(), h.getHouseholdNumber(), head == null ? null : head.getId(),
            head == null ? null : head.getName(), headView == null ? null : headView.birthText(),
            headView == null ? null : headView.zodiac(), headView == null ? null : headView.taisui(),
            h.cityDistrict(), h.getAddress(), phone, activeMembers.size(), lanternCount, memberRows,
            h.getDeletedAt(), h.getDeleteReason());
    }
}
