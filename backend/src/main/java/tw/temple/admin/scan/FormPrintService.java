package tw.temple.admin.scan;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdRepository;
import tw.temple.admin.household.Member;
import tw.temple.admin.household.MemberRepository;
import tw.temple.admin.light.LightType;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.scan.ScanDtos.FormPrintView;
import tw.temple.admin.scan.ScanDtos.HouseholdSnapshot;
import tw.temple.admin.scan.ScanDtos.RegisterFormsRequest;
import tw.temple.admin.scan.ScanDtos.RegisteredForm;
import tw.temple.admin.scan.ScanDtos.SnapBox;
import tw.temple.admin.scan.ScanDtos.SnapPage;
import tw.temple.admin.scan.ScanDtos.SnapRow;
import tw.temple.admin.scan.omr.FormFrame;
import tw.temple.admin.user.User;

/**
 * 可掃描版申報單的版面快照。列印頁（瀏覽器或伺服器轉 PDF）算好每頁的版面後送來登記，拿回每戶的版本號印進 QR。
 * 內容（含戶號、版面版本）一樣就用同一版，不會因為多看幾次預覽就一直加版本。
 */
@Service
@Transactional
public class FormPrintService {

    private static final TypeReference<List<SnapPage>> PAGES = new TypeReference<>() {
    };

    private final FormPrintRepository prints;
    private final HouseholdRepository households;
    private final MemberRepository members;
    private final LightTypeRepository lightTypes;
    private final ObjectMapper mapper;

    public FormPrintService(FormPrintRepository prints, HouseholdRepository households, MemberRepository members,
                            LightTypeRepository lightTypes, ObjectMapper mapper) {
        this.prints = prints;
        this.households = households;
        this.members = members;
        this.lightTypes = lightTypes;
        this.mapper = mapper;
    }

    public synchronized List<RegisteredForm> register(RegisterFormsRequest req, User actor) {
        if (req.layoutVersion() != FormFrame.LAYOUT_VERSION) {
            throw ApiException.badRequest("申報單版面版本不符（" + req.layoutVersion() + "），請重新整理列印頁");
        }
        Set<Long> typeIds = new HashSet<>(lightTypes.findAll().stream().map(LightType::getId).toList());
        List<RegisteredForm> out = new ArrayList<>();
        for (HouseholdSnapshot hs : req.households()) {
            Household h = households.findById(hs.householdId()).orElseThrow(() -> ApiException.notFound("找不到戶 " + hs.householdId()));
            if (h.isDeleted()) {
                throw ApiException.badRequest("第 " + h.getHouseholdNumber() + " 戶剛被刪除，請重新整理列印頁");
            }
            validate(h, hs.pages(), typeIds);
            String json = mapper.writeValueAsString(hs.pages());
            String kind = req.kindOrGeneral().name();
            String hash = sha256(req.layoutVersion() + "|" + kind + "|" + h.getHouseholdNumber() + "|" + json);
            FormPrint print = prints.findFirstByYearAndHouseholdIdAndContentHashAndLayoutVersionOrderByVersionDesc(req.year(), h.getId(), hash,
                    req.layoutVersion())
                .orElseGet(() -> prints.save(new FormPrint(req.year(), h.getId(), h.getHouseholdNumber(),
                    prints.maxVersion(req.year(), h.getHouseholdNumber()) + 1, req.layoutVersion(), kind, hs.pages().size(), hash, json,
                    actor.getId())));
            out.add(new RegisteredForm(h.getId(), h.getHouseholdNumber(), print.getVersion()));
        }
        return out;
    }

    private void validate(Household h, List<SnapPage> pages, Set<Long> typeIds) {
        Set<Long> ids = new HashSet<>();
        members.findByHouseholdIdAndDeletedAtIsNullOrderBySortOrderAscIdAsc(h.getId()).forEach(m -> ids.add(m.getId()));
        members.findByHouseholdIdAndDeletedAtIsNotNullOrderByDeletedAtDescIdAsc(h.getId()).stream().map(Member::getId).forEach(ids::add);
        for (int i = 0; i < pages.size(); i++) {
            if (pages.get(i).page() != i + 1) {
                throw ApiException.badRequest("戶 " + h.getHouseholdNumber() + " 的頁碼不連續");
            }
            SnapPage page = pages.get(i);
            long blanks = page.rows().stream().filter(r -> r.newSlot() != null).count();
            if (page.newRows() != null && page.newRows() != blanks) {
                throw ApiException.badRequest("戶 " + h.getHouseholdNumber() + " 第 " + page.page() + " 頁的空白列數（" + page.newRows() + "）跟列不符");
            }
            if (blanks > 0 && page.newRows() == null) {
                throw ApiException.badRequest("戶 " + h.getHouseholdNumber() + " 第 " + page.page() + " 頁有空白列，要記空白列數");
            }
            for (SnapRow row : pages.get(i).rows()) {
                if ((row.memberId() == null) == (row.newSlot() == null)) {
                    throw ApiException.badRequest("每一列要嘛是成員、要嘛是新成員空白列");
                }
                if (row.memberId() != null && !ids.contains(row.memberId())) {
                    throw ApiException.badRequest("成員 " + row.memberId() + " 不是戶 " + h.getHouseholdNumber() + " 的人");
                }
                for (SnapBox b : row.boxes()) {
                    if (!typeIds.contains(b.lightTypeId())) {
                        throw ApiException.badRequest("沒有燈種 " + b.lightTypeId());
                    }
                }
            }
        }
    }

    @Transactional(readOnly = true)
    public FormPrintView view(int year, int householdNumber, int version) {
        FormPrint p = prints.findByYearAndHouseholdNumberAndVersion(year, householdNumber, version)
            .orElseThrow(() -> ApiException.notFound("找不到這份申報單的版面"));
        return view(p);
    }

    public FormPrintView view(FormPrint p) {
        return new FormPrintView(p.getId(), p.getYear(), p.getHouseholdId(), p.getHouseholdNumber(), p.getVersion(), p.getLayoutVersion(),
            p.getFormKind(), p.getPageCount(), pages(p), p.getCreatedAt());
    }

    public List<SnapPage> pages(FormPrint p) {
        return mapper.readValue(p.getPages(), PAGES);
    }

    static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
