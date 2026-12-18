package tw.temple.admin.reprint;

import tw.temple.admin.light.LightCategory;
import tw.temple.admin.order.AnnualLightRecord;

/**
 * 補印記錄的單子種類（V13 print_batches.kind）。
 * 安燈卡、八卦小卡、文疏一盞燈一張；疏文、頌經名冊一人一列（bySheet）：一般燈一種一份、八卦斗合成一份，同一人安幾盞斗都只列一次。
 */
public enum PrintKind {
    CARD("安燈卡", "張", false),
    BAGUA_CARD("八卦小卡", "張", false),
    WENSHU("制星補運文疏", "張", false),
    NAME_LIST("疏文", "人", true),
    CHANT("頌經名冊", "人", true);

    /** 名冊、疏文裡八卦斗合成的那一份。 */
    public static final String BAGUA_SHEET = "BAGUA";

    private final String label;
    private final String unit;
    private final boolean bySheet;

    PrintKind(String label, String unit, boolean bySheet) {
        this.label = label;
        this.unit = unit;
        this.bySheet = bySheet;
    }

    public String label() {
        return label;
    }

    public String unit() {
        return unit;
    }

    public boolean bySheet() {
        return bySheet;
    }

    /** 八卦小卡、文疏只給八卦斗。 */
    public boolean applies(AnnualLightRecord r) {
        return switch (this) {
            case BAGUA_CARD, WENSHU -> r.getLightType().getCategory() == LightCategory.BAGUA;
            default -> true;
        };
    }

    /** 這盞燈在疏文、名冊屬於哪一份：一般燈是燈種 id，八卦斗是 BAGUA。 */
    public static String sheetOf(AnnualLightRecord r) {
        return r.getLightType().getCategory() == LightCategory.BAGUA ? BAGUA_SHEET : String.valueOf(r.getLightType().getId());
    }

    /** 一張單子（一列）的識別：一盞一張的是燈的 id；一人一列的是「哪一份＋成員」。 */
    public String unitKey(AnnualLightRecord r) {
        return bySheet ? sheetOf(r) + ":" + r.getMember().getId() : "r" + r.getId();
    }
}
