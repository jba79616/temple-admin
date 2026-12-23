package tw.temple.admin.household;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.audit.AuditService;
import tw.temple.admin.calendar.Ganzhi;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.common.SearchText;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.household.HouseholdDtos.DeletedMemberView;
import tw.temple.admin.household.HouseholdDtos.HouseholdDeletePreview;
import tw.temple.admin.household.HouseholdDtos.HouseholdDetail;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.HouseholdSummary;
import tw.temple.admin.household.HouseholdDtos.LastYearView;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdDtos.MemberView;
import tw.temple.admin.household.HouseholdDtos.RecordView;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.User;

@Service
@Transactional
public class HouseholdService {

    private static final int SEARCH_LIMIT = 50;
    private static final Set<String> GENDERS = Set.of("M", "F");

    private final HouseholdRepository households;
    private final MemberRepository members;
    private final HouseholdLightRecords records;
    private final ConfigService config;
    private final MemberViews memberViews;
    private final AuditService audit;
    private final TempleClock clock;

    public HouseholdService(HouseholdRepository households, MemberRepository members, HouseholdLightRecords records,
                            ConfigService config, MemberViews memberViews, AuditService audit, TempleClock clock) {
        this.households = households;
        this.members = members;
        this.records = records;
        this.config = config;
        this.memberViews = memberViews;
        this.audit = audit;
        this.clock = clock;
    }

    /** 戶號、電話、姓名或地址片段（戶地址與成員自己的地址都比；「台」視同「臺」）。 */
    @Transactional(readOnly = true)
    public List<HouseholdSummary> search(String q) {
        int year = config.currentYear();
        String query = q == null ? "" : q.trim();
        List<Household> found = households.search(query, SearchText.likePattern(query),
            SearchText.matchesAddress(query), PageRequest.of(0, SEARCH_LIMIT));
        if (found.isEmpty()) {
            return List.of();
        }
        Map<Long, List<Member>> byHousehold = members.findByHouseholdIdInAndDeletedAtIsNullOrderBySortOrderAscIdAsc(
                found.stream().map(Household::getId).toList()).stream()
            .collect(Collectors.groupingBy(m -> m.getHousehold().getId()));
        return found.stream()
            .map(h -> {
                List<Member> active = byHousehold.getOrDefault(h.getId(), List.of());
                Member head = active.stream().filter(Member::isHead).findFirst().orElse(null);
                return summarize(h, head, active.size(), year, query.isEmpty() ? null : matchNote(h, active, query));
            })
            .toList();
    }

    /** 戶地址或戶長本人就符合時不用說明；否則指出是哪位成員的姓名或地址符合。 */
    static String matchNote(Household h, List<Member> active, String q) {
        if (!SearchText.matchesAddress(q)) {
            return null;
        }
        if (SearchText.matches(h.cityDistrict() + (h.getAddress() == null ? "" : h.getAddress()), q)) {
            return null;
        }
        for (Member m : active) {
            String address = m.printCityDistrict() + m.printAddress();
            if (SearchText.matches(address, q)) {
                return (m.isHead() ? "戶長 " : "成員 ") + m.getName() + "住 " + address;
            }
        }
        return active.stream()
            .filter(m -> !m.isHead() && SearchText.matches(m.getName(), q))
            .findFirst()
            .map(m -> "成員 " + m.getName())
            .orElse(null);
    }

    /** 搜尋框的戶號比對還混著電話模糊比對、又有筆數上限，要確定拿到那一戶得照戶號直接查。 */
    @Transactional(readOnly = true)
    public HouseholdSummary byNumber(Integer householdNumber) {
        Household h = households.findByHouseholdNumber(householdNumber)
            .orElseThrow(() -> ApiException.notFound("找不到第 " + householdNumber + " 戶"));
        requireNotDeleted(h);
        return summarize(h, config.currentYear());
    }

    @Transactional(readOnly = true)
    public HouseholdSummary summarize(Household h, int year) {
        Member head = members.findFirstByHouseholdIdAndHeadTrueAndDeletedAtIsNull(h.getId()).orElse(null);
        return summarize(h, head, members.countByHouseholdIdAndDeletedAtIsNull(h.getId()), year, null);
    }

    private HouseholdSummary summarize(Household h, Member head, int memberCount, int year, String matchNote) {
        String phone = h.getPhone() != null ? h.getPhone() : (head != null ? head.getPhone() : null);
        return new HouseholdSummary(h.getId(), h.getHouseholdNumber(), head == null ? null : head.getName(), h.cityDistrict(),
            h.getAddress(), memberCount, records.countActive(h.getId(), year), phone, matchNote);
    }

    @Transactional(readOnly = true)
    public HouseholdDetail detail(Long id, Integer yearParam) {
        Household h = get(id);
        int year = yearParam == null ? config.currentYear() : yearParam;
        Map<Character, String> taisui = memberViews.taisuiMap(year);
        List<MemberView> views = members.findByHouseholdIdAndDeletedAtIsNullOrderBySortOrderAscIdAsc(id).stream()
            .map(m -> memberViews.toView(m, taisui))
            .toList();
        List<RecordView> recordViews = records.activeRecords(id, year);
        List<DeletedMemberView> deleted = members.findByHouseholdIdAndDeletedAtIsNotNullOrderByDeletedAtDescIdAsc(id).stream()
            .map(m -> new DeletedMemberView(m.getId(), m.getName(), m.getGender(), m.birthText(), m.getDeletedAt(), m.getDeleteReason(),
                m.isDeletedWithHousehold()))
            .toList();
        String headName = members.findHeadsIncludingDeletedHouseholds(List.of(id)).stream().findFirst().map(Member::getName).orElse(null);
        return new HouseholdDetail(h.getId(), h.getHouseholdNumber(), h.getCity(), h.getDistrict(), h.getAddress(), h.getPhone(),
            h.getContactNote(), h.getNotes(), h.getDouHeadName(), year, views, recordViews, deleted, headName,
            h.getDeletedAt(), h.getDeleteReason());
    }

    /**
     * 戶頁「照去年」的資料：這戶現在在籍成員去年（{@code year} 的前一年）有效的燈。
     * 已刪除的成員不列；成員今年才移進來的，去年在原戶安的也算。前端拿來帶成本次新增，不在這裡寫任何資料。
     */
    @Transactional(readOnly = true)
    public LastYearView lastYear(Long id, Integer yearParam) {
        get(id);
        int lastYear = (yearParam == null ? config.currentYear() : yearParam) - 1;
        List<Long> memberIds = members.findByHouseholdIdAndDeletedAtIsNullOrderBySortOrderAscIdAsc(id).stream().map(Member::getId).toList();
        return new LastYearView(lastYear, records.activeRecordsOfMembers(memberIds, lastYear));
    }

    @Transactional(readOnly = true)
    public Household get(Long id) {
        return households.findById(id).orElseThrow(() -> ApiException.notFound("找不到戶"));
    }

    /** 鎖住這一戶再改；已刪除的戶不能改、不能加人。 */
    private Household lockActive(Long id) {
        Household h = lock(id);
        requireNotDeleted(h);
        return h;
    }

    private Household lock(Long id) {
        return households.findByIdForUpdate(id).orElseThrow(() -> ApiException.notFound("找不到戶"));
    }

    private static void requireNotDeleted(Household h) {
        if (h.isDeleted()) {
            throw ApiException.badRequest("第 " + h.getHouseholdNumber() + " 戶已刪除，要先復原整戶");
        }
    }

    @Transactional(readOnly = true)
    public Member getMember(Long id) {
        return members.findById(id).orElseThrow(() -> ApiException.notFound("找不到成員"));
    }

    @Transactional(readOnly = true)
    public MemberView memberView(Long id) {
        return memberViews.toView(getMember(id), memberViews.taisuiMap(config.currentYear()));
    }

    public Household create(HouseholdInput input, User actor) {
        if (input.head() == null) {
            throw ApiException.badRequest("新增戶時必須填第一位成員作為戶長");
        }
        MemberFields headFields = validated(input.head().toFields());
        List<MemberFields> otherFields = input.others() == null ? List.of()
            : input.others().stream().map(o -> validated(o.toFields())).toList();
        Household saved = households.save(new Household(input.toFields()));
        audit.record("households", saved.getId(), "INSERT", null, saved.snapshot(), actor);
        Member head = members.save(new Member(saved, withSortOrder(headFields, 1), true));
        audit.record("members", head.getId(), "INSERT", null, head.snapshot(), actor);
        int sortOrder = 1;
        for (MemberFields fields : otherFields) {
            Member other = members.save(new Member(saved, withSortOrder(fields, ++sortOrder), false));
            audit.record("members", other.getId(), "INSERT", null, other.snapshot(), actor);
        }
        return saved;
    }

    public Household update(Long id, HouseholdInput input, User actor) {
        Household h = lockActive(id);
        var before = h.snapshot();
        h.update(input.toFields());
        Household saved = households.save(h);
        audit.record("households", saved.getId(), "UPDATE", before, saved.snapshot(), actor);
        return saved;
    }

    public Member addMember(Long householdId, MemberInput input, User actor) {
        Household h = lockActive(householdId);
        MemberFields fields = validated(input.toFields());
        boolean firstMember = members.countByHouseholdIdAndDeletedAtIsNull(householdId) == 0;
        if (fields.sortOrder() == null) {
            fields = withSortOrder(fields, members.maxSortOrder(householdId) + 1);
        }
        Member saved = members.save(new Member(h, fields, firstMember));
        audit.record("members", saved.getId(), "INSERT", null, saved.snapshot(), actor);
        return saved;
    }

    public Member updateMember(Long memberId, MemberInput input, User actor) {
        Member m = getMember(memberId);
        if (m.isDeleted()) {
            throw ApiException.badRequest("成員已刪除");
        }
        MemberFields fields = validated(input.toFields());
        var before = m.snapshot();
        m.update(fields);
        Member saved = members.save(m);
        audit.record("members", saved.getId(), "UPDATE", before, saved.snapshot(), actor);
        return saved;
    }

    public void deleteMember(Long memberId, String reason, Long newHeadId, User actor) {
        Member m = getMember(memberId);
        if (m.isDeleted()) {
            throw ApiException.badRequest("成員已刪除");
        }
        var before = m.snapshot();
        if (m.isHead()) {
            boolean others = members.findByHouseholdIdAndDeletedAtIsNullOrderBySortOrderAscIdAsc(m.getHousehold().getId()).stream()
                .anyMatch(x -> !x.getId().equals(memberId));
            if (others) {
                if (newHeadId == null) {
                    throw ApiException.badRequest("刪除戶長前請先指定新戶長");
                }
                Member newHead = getMember(newHeadId);
                if (newHead.getId().equals(memberId) || !newHead.getHousehold().getId().equals(m.getHousehold().getId())) {
                    throw ApiException.badRequest("新戶長必須是同一戶的其他成員");
                }
                m.markHead(false);
                members.saveAndFlush(m);
                setHead(newHead, actor);
            }
        }
        m.softDelete(reason.trim(), clock.now());
        Member saved = members.save(m);
        audit.record("members", saved.getId(), "DELETE", before, saved.snapshot(), actor);
    }

    @Transactional(readOnly = true)
    public HouseholdDeletePreview deletePreview(Long id) {
        requireNotDeleted(get(id));
        // 年底系統年度已經換成明年時，日曆上今年的燈還在點，也要提醒
        int fromYear = Math.min(config.currentYear(), clock.today().getYear());
        return new HouseholdDeletePreview(members.countByHouseholdIdAndDeletedAtIsNull(id), records.activitySince(id, fromYear));
    }

    /**
     * 刪除整戶：戶與在籍成員一起軟刪除，之前就個別刪除的成員不動。燈、單據、收款、日結都留著；
     * 各種清單與列印只看在籍成員、沒刪除的戶，所以不會再出現。帖子的寄／停寄設定不改，名單直接不列已刪除的戶，復原後自然是原本的狀態。
     */
    public void deleteHousehold(Long id, String reason, User actor) {
        Household h = lockActive(id);
        OffsetDateTime now = clock.now();
        String why = reason.trim();
        for (Member m : members.findByHouseholdIdAndDeletedAtIsNullOrderBySortOrderAscIdAsc(id)) {
            var before = m.snapshot();
            m.softDeleteWithHousehold(why, now);
            Member saved = members.save(m);
            audit.record("members", saved.getId(), "DELETE", before, saved.snapshot(), actor);
        }
        var before = h.snapshot();
        h.softDelete(why, now);
        Household saved = households.save(h);
        audit.record("households", saved.getId(), "DELETE", before, saved.snapshot(), actor);
    }

    /** 復原整戶：只復原跟著整戶刪除的成員，戶長與順序跟刪除前一樣。 */
    public void restoreHousehold(Long id, User actor) {
        Household h = lock(id);
        if (!h.isDeleted()) {
            throw ApiException.badRequest("這一戶沒有被刪除");
        }
        var before = h.snapshot();
        h.restore();
        Household saved = households.save(h);
        audit.record("households", saved.getId(), "UPDATE", before, saved.snapshot(), actor);
        for (Member m : members.findByHouseholdIdInAndDeletedWithHouseholdTrueOrderBySortOrderAscIdAsc(List.of(id))) {
            var memberBefore = m.snapshot();
            m.restore();
            Member restored = members.save(m);
            audit.record("members", restored.getId(), "UPDATE", memberBefore, restored.snapshot(), actor);
        }
    }

    public Member restoreMember(Long memberId, User actor) {
        Member m = getMember(memberId);
        if (!m.isDeleted()) {
            throw ApiException.badRequest("這位成員沒有被刪除");
        }
        Long householdId = m.getHousehold().getId();
        lockActive(householdId);
        var before = m.snapshot();
        m.restore();
        m.setSortOrder(members.maxSortOrder(householdId) + 1);
        if (members.findFirstByHouseholdIdAndHeadTrueAndDeletedAtIsNull(householdId).isEmpty()) {
            m.markHead(true);
        }
        Member saved = members.save(m);
        audit.record("members", saved.getId(), "UPDATE", before, saved.snapshot(), actor);
        return saved;
    }

    public Member setHead(Long memberId, User actor) {
        return setHead(getMember(memberId), actor);
    }

    private Member setHead(Member target, User actor) {
        if (target.isDeleted()) {
            throw ApiException.badRequest("已刪除的成員不能當戶長");
        }
        Long householdId = target.getHousehold().getId();
        members.findFirstByHouseholdIdAndHeadTrueAndDeletedAtIsNull(householdId).ifPresent(current -> {
            if (!current.getId().equals(target.getId())) {
                var before = current.snapshot();
                current.markHead(false);
                members.saveAndFlush(current);
                audit.record("members", current.getId(), "UPDATE", before, current.snapshot(), actor);
            }
        });
        var before = target.snapshot();
        target.markHead(true);
        Member saved = members.save(target);
        audit.record("members", saved.getId(), "UPDATE", before, saved.snapshot(), actor);
        return saved;
    }

    public Member moveMember(Long memberId, Long targetHouseholdId, User actor) {
        Member m = getMember(memberId);
        if (m.isDeleted()) {
            throw ApiException.badRequest("成員已刪除");
        }
        Household target = lockActive(targetHouseholdId);
        if (target.getId().equals(m.getHousehold().getId())) {
            throw ApiException.badRequest("成員已在這一戶");
        }
        var before = m.snapshot();
        m.moveTo(target);
        m.setSortOrder(members.maxSortOrder(targetHouseholdId) + 1);
        Member saved = members.save(m);
        records.moveActiveRecordsOfMember(memberId, config.currentYear(), target);
        audit.record("members", saved.getId(), "UPDATE", before, saved.snapshot(), actor);
        return saved;
    }

    private MemberFields validated(MemberFields f) {
        checkGender(f.gender());
        checkGanzhi(f.birthGanzhi());
        checkMonth(f.birthMonth());
        checkDay(f.birthDay());
        checkLeap(f.birthMonthIsLeap(), f.birthMonth());
        checkHourBranch(f.birthHourBranch());
        return f;
    }

    private void checkGender(String gender) {
        if (gender != null && !GENDERS.contains(gender)) {
            throw ApiException.badRequest("性別只能是 M 或 F");
        }
    }

    private void checkGanzhi(String ganzhi) {
        if (ganzhi != null && !Ganzhi.isValid(ganzhi)) {
            throw ApiException.badRequest("干支年不是六十甲子裡的組合");
        }
    }

    private void checkMonth(Integer month) {
        if (month != null && (month < 1 || month > 12)) {
            throw ApiException.badRequest("月份必須是 1 到 12");
        }
    }

    private void checkDay(Integer day) {
        if (day != null && (day < 1 || day > 30)) {
            throw ApiException.badRequest("日期必須是 1 到 30");
        }
    }

    private void checkLeap(boolean leap, Integer month) {
        if (leap && month == null) {
            throw ApiException.badRequest("月份為空時不能標閏月");
        }
    }

    private void checkHourBranch(String branch) {
        if (branch != null && (branch.length() != 1 || Ganzhi.BRANCHES.indexOf(branch) < 0)) {
            throw ApiException.badRequest("時辰必須是十二地支之一");
        }
    }

    private MemberFields withSortOrder(MemberFields f, int sortOrder) {
        return new MemberFields(f.name(), f.gender(), f.city(), f.district(), f.address(), f.phone(), f.birthGanzhi(),
            f.birthMonth(), f.birthMonthIsLeap(), f.birthDay(), f.birthHourBranch(), sortOrder);
    }
}
