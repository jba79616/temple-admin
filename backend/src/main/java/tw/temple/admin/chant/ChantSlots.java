package tw.temple.admin.chant;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.light.LightCategory;
import tw.temple.admin.light.LightType;
import tw.temple.admin.light.LightTypeRepository;

/**
 * 某一年有哪些格、叫什麼、編號幾號。順序跟列印頁一樣：一般燈照燈種排序，八卦轉運斗合成一格排最後。
 * 停用的燈種如果那年已經有錄音，也照樣列出來。
 */
@Component
public class ChantSlots {

    public static final String BAGUA_NAME = "八卦轉運斗";

    public record SlotInfo(Slot slot, String name, int number) {
    }

    private final LightTypeRepository lightTypes;
    private final ChantProgramRepository programs;

    public ChantSlots(LightTypeRepository lightTypes, ChantProgramRepository programs) {
        this.lightTypes = lightTypes;
        this.programs = programs;
    }

    @Transactional(readOnly = true)
    public List<SlotInfo> of(int year) {
        Set<Slot> used = programs.findByYear(year).stream().map(ChantProgram::slot).collect(Collectors.toSet());
        List<LightType> types = lightTypes.findAllByOrderBySortOrderAscIdAsc();
        List<SlotInfo> out = new ArrayList<>();
        for (LightType t : types) {
            Slot slot = Slot.general(t.getId());
            if (t.getCategory() == LightCategory.GENERAL && (t.isActive() || used.contains(slot))) {
                out.add(new SlotInfo(slot, t.getName(), out.size() + 1));
            }
        }
        boolean bagua = types.stream().anyMatch(t -> t.getCategory() == LightCategory.BAGUA && t.isActive());
        if (bagua || used.contains(Slot.BAGUA)) {
            out.add(new SlotInfo(Slot.BAGUA, BAGUA_NAME, out.size() + 1));
        }
        return out;
    }

    public SlotInfo find(int year, Slot slot) {
        return of(year).stream().filter(s -> s.slot().equals(slot)).findFirst()
            .orElseThrow(() -> ApiException.notFound("找不到這個燈種"));
    }
}
