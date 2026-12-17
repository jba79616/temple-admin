package tw.temple.admin.scan.omr;

/**
 * 可掃描版申報單的紙上座標（版面版本 1）：A4 直印，單位是紙上的公釐，原點在紙的左上角。
 * 四角對位方塊與 QR 的位置要跟前端 pages/print/layout.ts 的 SCAN_FORM 一致；改了任何一邊都要把版面版本加一，
 * 舊版的位置留著，舊單子才讀得回來（見 docs/scan-import.md）。
 */
public final class FormFrame {

    private FormFrame() {
    }

    public static final int LAYOUT_VERSION = 1;

    public static final double PAPER_W = 210;
    public static final double PAPER_H = 297;

    /** 對位方塊邊長（實心黑方塊） */
    public static final double MARKER = 7;

    /** 四個方塊的中心：左上、右上、右下、左下（順時針） */
    public static final double[][] MARKER_CENTERS = {
        {11.5, 11.5}, {198.5, 11.5}, {198.5, 283.5}, {11.5, 283.5},
    };

    /** QR 印在右上角（碼本身，不含白邊；四周至少留 3mm 白邊，離右上方塊 4.5mm） */
    public static final MmRect QR = new MmRect(183.5, 19.5, 18, 18);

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
