package tw.temple.admin.scan.omr;

/**
 * 可掃描版申報單的紙上座標：A4 直印，單位是紙上的公釐，原點在紙的左上角。
 * 四角對位記號與 QR 的位置要跟前端 pages/print/layout.ts 的 SCAN_FORM 一致；改了任何一邊都要把版面版本加一，
 * 舊版的位置留著，舊單子才讀得回來（見 docs/scan-import.md）。
 */
public final class FormFrame {

    private FormFrame() {
    }

    /** 版面版本 1：7mm 實心方塊、18mm QR（2026-12-17 第一版） */
    public static final FormLayout V1 = new FormLayout(1, Anchor.solid(7), new MmRect(183.5, 19.5, 18, 18));

    /**
     * 版面版本 2：四角改成 4mm 實心方塊（中心不變），墨水是 7mm 的 33%；QR 不變。
     * 2026-12-17 主人要省墨水，合成掃描比過實心 7／5／4mm、回字、L 角線（AnchorExperimentTest）：一般情況都找得到，
     * L 角線最省墨但掃描範圍剛好 A4、紙歪時角線會被切到而找不到，4mm 方塊在所有情況都找得到，選它。
     */
    public static final FormLayout V2 = new FormLayout(2, Anchor.solid(4), V1.qr());

    /** 現在印的版面 */
    public static final FormLayout CURRENT = V2;

    /** 掃描時依序試的版面（現在的在前，舊的在後） */
    public static final java.util.List<FormLayout> LAYOUTS = CURRENT == V1 ? java.util.List.of(V1) : java.util.List.of(CURRENT, V1);

    public static final int LAYOUT_VERSION = CURRENT.version();

    public static final double PAPER_W = 210;
    public static final double PAPER_H = 297;

    /** 四個對位記號的中心（各版面共用）：左上、右上、右下、左下（順時針） */
    public static final double[][] MARKER_CENTERS = {
        {11.5, 11.5}, {198.5, 11.5}, {198.5, 283.5}, {11.5, 283.5},
    };

    /** 現在版面的 QR（碼本身，不含白邊；四周至少留 3mm 白邊） */
    public static final MmRect QR = CURRENT.qr();

    /** 拉正後的影像解析度：每公釐 8 像素（約 203 dpi） */
    public static final double PX_PER_MM = 8;

    public static int alignedWidth() {
        return (int) Math.round(PAPER_W * PX_PER_MM);
    }

    public static int alignedHeight() {
        return (int) Math.round(PAPER_H * PX_PER_MM);
    }

    /** 兩個方塊中心的橫向、直向距離（187 × 272mm），用來檢查找到的四點像不像這張單子 */
    public static double markerSpanX() {
        return MARKER_CENTERS[1][0] - MARKER_CENTERS[0][0];
    }

    public static double markerSpanY() {
        return MARKER_CENTERS[3][1] - MARKER_CENTERS[0][1];
    }
}
