package tw.temple.admin.duplicate;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.audit.AuditService;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.duplicate.DuplicateDtos.CheckPerson;
import tw.temple.admin.duplicate.DuplicateDtos.CheckRequest;
import tw.temple.admin.duplicate.DuplicateDtos.Group;
import tw.temple.admin.duplicate.DuplicateDtos.Level;
import tw.temple.admin.duplicate.DuplicateDtos.Match;
import tw.temple.admin.duplicate.DuplicateDtos.Person;
import tw.temple.admin.duplicate.DuplicateDtos.Reason;
import tw.temple.admin.duplicate.DuplicateDtos.ReasonKind;
import tw.temple.admin.duplicate.DuplicateDtos.YearLanterns;
import tw.temple.admin.household.Member;
import tw.temple.admin.household.MemberRepository;
import tw.temple.admin.order.AnnualLightRecord;
import tw.temple.admin.order.AnnualLightRecordRepository;
import tw.temple.admin.systemconfig.ConfigService;
import tw.temple.admin.user.User;

/**
 * 疑似重複的在籍成員。同姓名＋同生辰（年月日）是「很可能」，同姓名＋同住址是「可能」，跨戶、同戶都算；
 * 兩兩比對後把連得起來的併成一組。標過「不是重複」而且兩人資料都沒改的那一對不算。只列出來，不自動合併。
 */
@Service
@Transactional
public class DuplicateService {

    /** 一位成員與他的比對鍵；birth、address 是 null 代表沒得比。 */
    private record Candidate(Member member, String name, String birth, String address, String fingerprint) {

        static Candidate of(Member m) {
            return new Candidate(m, DuplicateKeys.name(m.getName()), DuplicateKeys.birth(m), DuplicateKeys.address(m),
                DuplicateKeys.fingerprint(m));
        }

        Long id() {
            return member.getId();
        }

        boolean duplicates(Candidate other) {
            return name.equals(other.name) && (birth != null && birth.equals(other.birth) || address != null && address.equals(other.address));
        }
    }

    /** a 一定小於 b */
    private record Pair(Long a, Long b) {

        static Pair of(Long x, Long y) {
            return x < y ? new Pair(x, y) : new Pair(y, x);
        }
    }

    private final MemberRepository members;
    private final DuplicateDismissalRepository dismissals;
    private final AnnualLightRecordRepository records;
    private final ConfigService config;
    private final AuditService audit;
    private final TempleClock clock;

    public DuplicateService(MemberRepository members, DuplicateDismissalRepository dismissals, AnnualLightRecordRepository records,
                            ConfigService config, AuditService audit, TempleClock clock) {
        this.members = members;
        this.dismissals = dismissals;
        this.records = records;
        this.config = config;
        this.audit = audit;
        this.clock = clock;
    }

    /** 很可能的在前，其餘照組裡最小的戶號。 */
    @Transactional(readOnly = true)
    public List<Group> groups() {
        List<List<Candidate>> found = find();
        Map<Long, Person> people = people(found.stream().flatMap(List::stream).map(Candidate::member).toList());
        return found.stream()
            .map(g -> {
                List<Reason> reasons = reasons(g);
                Level level = reasons.stream().anyMatch(r -> r.kind() == ReasonKind.BIRTH) ? Level.LIKELY : Level.POSSIBLE;
                return new Group(keyOf(g), level, reasons, g.stream().map(c -> people.get(c.id())).toList());
            })
            .sorted(Comparator.comparing(Group::level).thenComparing(g -> g.people().getFirst().householdNumber()))
            .toList();
    }

    /** 整組兩兩標成不是重複。回傳組裡的成員，復原時帶回來。 */
    public List<Long> dismiss(String key, User actor) {
        List<Candidate> group = find().stream().filter(g -> keyOf(g).equals(key)).findFirst()
            .orElseThrow(() -> ApiException.conflict("這一組的資料剛剛有變動，請重新整理後再看一次"));
        List<Long> ids = group.stream().map(Candidate::id).toList();
        Map<Pair, DuplicateDismissal> existing = existing(ids);
        for (Candidate x : group) {
            for (Candidate y : group) {
                if (x.id() >= y.id()) {
                    continue;
                }
                DuplicateDismissal d = existing.get(new Pair(x.id(), y.id()));
                if (d != null && d.matches(x.fingerprint(), y.fingerprint())) {
                    continue;
                }
                var before = d == null ? null : d.snapshot();
                if (d == null) {
                    d = new DuplicateDismissal(x.id(), y.id());
                }
                d.mark(x.fingerprint(), y.fingerprint(), actor.getId(), clock.now());
                DuplicateDismissal saved = dismissals.save(d);
                audit.record("duplicate_dismissals", saved.getId(), before == null ? "INSERT" : "UPDATE", before, saved.snapshot(), actor);
            }
        }
        return ids;
    }

    /** 按錯時復原：這幾位之間的「不是重複」全部拿掉，重新列出來。 */
    public void undoDismiss(List<Long> memberIds, User actor) {
        for (DuplicateDismissal d : existing(memberIds).values()) {
            audit.record("duplicate_dismissals", d.getId(), "DELETE", d.snapshot(), null, actor);
            dismissals.delete(d);
        }
    }

    /**
     * 新增或修改成員存檔前的提醒：已經在籍、同姓名同生辰（年月日）的人。只提醒，存檔那邊不擋。
     * 修改時姓名與生辰都沒動、又標過「不是重複」的不再提醒。
     */
    @Transactional(readOnly = true)
    public List<Match> check(CheckRequest req) {
        List<Candidate> all = members.findAllActiveOrdered().stream().map(Candidate::of).toList();
        Candidate self = all.stream().filter(c -> c.id().equals(req.memberId())).findFirst().orElse(null);
        Map<CheckPerson, List<Member>> found = new LinkedHashMap<>();
        for (CheckPerson p : req.people()) {
            String name = DuplicateKeys.name(p.name());
            String birth = DuplicateKeys.birth(p.birthGanzhi(), p.birthMonth(), Boolean.TRUE.equals(p.birthMonthIsLeap()), p.birthDay());
            if (name.isEmpty() || birth == null) {
                continue;
            }
            List<Candidate> same = all.stream()
                .filter(c -> c != self && c.name().equals(name) && birth.equals(c.birth()))
                .toList();
            if (self != null && self.name().equals(name) && birth.equals(self.birth())) {
                List<Candidate> withSelf = new ArrayList<>(same);
                withSelf.add(self);
                Set<Pair> dismissed = dismissedPairs(withSelf);
                same = same.stream().filter(c -> !dismissed.contains(Pair.of(c.id(), self.id()))).toList();
            }
            if (!same.isEmpty()) {
                found.put(p, same.stream().map(Candidate::member).toList());
            }
        }
        Map<Long, Person> people = people(found.values().stream().flatMap(List::stream).distinct().toList());
        return found.entrySet().stream()
            .map(e -> new Match(e.getKey().name().trim(), e.getValue().stream().map(m -> people.get(m.getId())).toList()))
            .toList();
    }

    /** 疑似重複的各組，組內照戶號、戶內順序。 */
    private List<List<Candidate>> find() {
        Map<String, List<Candidate>> byName = members.findAllActiveOrdered().stream().map(Candidate::of)
            .collect(Collectors.groupingBy(Candidate::name, LinkedHashMap::new, Collectors.toList()));
        List<List<Candidate>> sameName = byName.values().stream().filter(g -> g.size() > 1).toList();
        Set<Pair> dismissed = dismissedPairs(sameName.stream().flatMap(List::stream).toList());
        return sameName.stream().flatMap(g -> connected(g, dismissed).stream()).toList();
    }

    private static List<List<Candidate>> connected(List<Candidate> sameName, Set<Pair> dismissed) {
        List<List<Candidate>> groups = new ArrayList<>();
        Set<Candidate> seen = new HashSet<>();
        for (Candidate start : sameName) {
            if (!seen.add(start)) {
                continue;
            }
            Set<Candidate> group = new LinkedHashSet<>(List.of(start));
            List<Candidate> queue = new ArrayList<>(List.of(start));
            while (!queue.isEmpty()) {
                Candidate c = queue.removeLast();
                for (Candidate other : sameName) {
                    if (!seen.contains(other) && c.duplicates(other) && !dismissed.contains(Pair.of(c.id(), other.id()))) {
                        seen.add(other);
                        group.add(other);
                        queue.add(other);
                    }
                }
            }
            if (group.size() > 1) {
                groups.add(sameName.stream().filter(group::contains).toList());
            }
        }
        return groups;
    }

    private Set<Pair> dismissedPairs(List<Candidate> candidates) {
        Map<Long, String> fingerprints = candidates.stream().collect(Collectors.toMap(Candidate::id, Candidate::fingerprint));
        return existing(fingerprints.keySet()).entrySet().stream()
            .filter(e -> e.getValue().matches(fingerprints.get(e.getKey().a()), fingerprints.get(e.getKey().b())))
            .map(Map.Entry::getKey)
            .collect(Collectors.toSet());
    }

    private Map<Pair, DuplicateDismissal> existing(Collection<Long> ids) {
        return ids.isEmpty() ? Map.of() : dismissals.findByMemberAIdInAndMemberBIdIn(ids, ids).stream()
            .collect(Collectors.toMap(d -> new Pair(d.getMemberAId(), d.getMemberBId()), Function.identity()));
    }

    private static List<Reason> reasons(List<Candidate> group) {
        List<Reason> reasons = new ArrayList<>(sharing(group, Candidate::birth, ReasonKind.BIRTH));
        reasons.addAll(sharing(group, Candidate::address, ReasonKind.ADDRESS));
        return reasons;
    }

    private static List<Reason> sharing(List<Candidate> group, Function<Candidate, String> key, ReasonKind kind) {
        return group.stream().filter(c -> key.apply(c) != null)
            .collect(Collectors.groupingBy(key, LinkedHashMap::new, Collectors.mapping(Candidate::id, Collectors.toList())))
            .values().stream().filter(ids -> ids.size() > 1).map(ids -> new Reason(kind, ids)).toList();
    }

    private static String keyOf(List<Candidate> group) {
        return DuplicateKeys.hash(group.stream().map(c -> c.id() + ":" + c.fingerprint()).sorted().collect(Collectors.joining(",")));
    }

    private Map<Long, Person> people(List<Member> found) {
        if (found.isEmpty()) {
            return Map.of();
        }
        List<Long> ids = found.stream().map(Member::getId).toList();
        Map<Long, String> heads = members.findByHouseholdIdInAndHeadTrueAndDeletedAtIsNull(
                found.stream().map(m -> m.getHousehold().getId()).distinct().toList()).stream()
            .collect(Collectors.toMap(m -> m.getHousehold().getId(), Member::getName));
        int current = config.currentYear();
        // 年底系統年度已經換成明年時，日曆上今年的燈還在點，也要列出來才知道該留哪一筆
        List<Integer> years = IntStream.rangeClosed(Math.min(current, clock.today().getYear()), current).boxed()
            .sorted(Comparator.reverseOrder()).toList();
        Map<Integer, Map<Long, List<String>>> lit = new HashMap<>();
        for (int year : years) {
            lit.put(year, records.findByYearAndMemberIdInAndActiveTrue(year, ids).stream()
                .sorted(Comparator.comparingInt((AnnualLightRecord r) -> r.getLightType().getSortOrder()))
                .collect(Collectors.groupingBy(r -> r.getMember().getId(),
                    Collectors.mapping(r -> r.getLightType().getShortName(), Collectors.toList()))));
        }
        return found.stream().collect(Collectors.toMap(Member::getId, m -> new Person(m.getId(), m.getHousehold().getId(),
            m.getHousehold().getHouseholdNumber(), heads.get(m.getHousehold().getId()), m.getName(), m.getGender(), m.isHead(),
            m.printCityDistrict(), m.printAddress(), Objects.requireNonNullElse(m.getPhone(), Objects.requireNonNullElse(m.getHousehold().getPhone(), "")),
            m.birthText(), years.stream().map(y -> new YearLanterns(y, lit.get(y).getOrDefault(m.getId(), List.of()))).toList())));
    }
}
