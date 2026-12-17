package tw.temple.admin.scan.omr;

import java.awt.image.BufferedImage;
import org.opencv.core.CvType;
import org.opencv.core.Mat;
import org.opencv.core.Rect;
import org.opencv.imgproc.Imgproc;

/**
 * 在拉正後的影像上判讀勾選框與手寫區。建一次（會先消掉光線不均），再逐框呼叫 {@link #box}。
 *
 * <p>規則（ANALYSIS 4-1、附錄 B，再加上打叉、塗黑、劃掉的形狀檢查）：
 * <ul>
 *   <li>框的位置先在 ±1.2mm 內找框線最清楚的地方（紙有一點伸縮、對位有誤差也對得準）。</li>
 *   <li>框內縮 1.5mm（避開 0.8mm 的框線），算深色（&lt;170）與淺色（&lt;215）的比例。</li>
 *   <li>深色 &gt; 10% 算有勾；深色 &lt; 4% 且淺色 &lt; 2% 算沒勾；其他（很淡、很小、小黑點）不確定。</li>
 *   <li>有勾的再看形狀：四個角都有墨（✗）、塗黑超過 45%、一條橫線劃過整個框（劃掉）、幾乎每一格都有墨（塗改）都改成不確定。</li>
 * </ul>
 */
public final class BoxReader implements AutoCloseable {

    public enum State { CHECKED, EMPTY, UNCERTAIN }

    /** reason：faint 很淡／很小、cross 打叉、filled 塗黑、strike 劃掉、scribble 塗改、missing 框不在影像裡 */
    public record Reading(State state, String reason, double dark, double light, MmRect found) {
    }

    static final int DARK = 170;
    static final int LIGHT = 215;
    static final double CHECKED_MIN = 0.10;
    static final double EMPTY_MAX = 0.04;
    /** 沒勾的框淺色要低於這個：空白框實測不到 0.1%，很淡的鉛筆勾在 2%～4% 之間，交給人看 */
    static final double EMPTY_LIGHT_MAX = 0.02;
    static final double FILLED_MIN = 0.45;
    static final double SEARCH_MM = 1.2;
    static final double INSET_MM = 1.5;
    static final double FRAME_MM = 0.8;

    private final Mat norm;
    /** 深色像素的積分影像（(寬+1) × (高+1)），框線搜尋與手寫區都用它算面積內的深色數 */
    private final int[] integral;
    private final int stride;
    private final double px = FormFrame.PX_PER_MM;

    public BoxReader(BufferedImage aligned) {
        Mat gray = Cv.gray(aligned);
        try {
            // 核要比勾選框（8mm）大，塗滿的框才不會被當成底色
            norm = PageAligner.normalizeLight(gray, PageAligner.odd(px * 12));
        } finally {
            gray.release();
        }
        Mat dark = new Mat();
        Imgproc.threshold(norm, dark, DARK - 1, 1, Imgproc.THRESH_BINARY_INV);
        Mat sums = new Mat();
        Imgproc.integral(dark, sums, CvType.CV_32S);
        stride = sums.cols();
        integral = new int[(int) sums.total()];
        sums.get(0, 0, integral);
        Cv.release(dark, sums);
    }

    public Reading box(MmRect rect) {
        return box(rect, true);
    }

    /**
     * search=false：不找框線、直接用快照的位置。新成員空白列的框是淡灰細線，掃描後框線不夠黑，
     * 用找的反而可能被勾的筆畫拉偏；拉正後的位置誤差實測約 0.1～0.2mm，框內縮 1.5mm 綽綽有餘。
     */
    public Reading box(MmRect rect, boolean search) {
        MmRect found = search ? locate(rect) : rect;
        Rect inner = PageAligner.clamp(found.inset(INSET_MM), px, norm.cols(), norm.rows());
        if (inner.width < 4 || inner.height < 4) {
            return new Reading(State.UNCERTAIN, "missing", 0, 0, found);
        }
        Mat roi = norm.submat(inner).clone();
        try {
            byte[] b = Cv.bytes(roi);
            int w = inner.width;
            int h = inner.height;
            int dark = 0;
            int light = 0;
            int[] grid = new int[9];
            boolean[] row = new boolean[b.length];
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < w; x++) {
                    int v = b[y * w + x] & 0xff;
                    if (v < DARK) {
                        dark++;
                        grid[(y * 3 / h) * 3 + (x * 3 / w)]++;
                        row[y * w + x] = true;
                    }
                    if (v < LIGHT) {
                        light++;
                    }
                }
            }
            double n = (double) w * h;
            double fd = dark / n;
            double fl = light / n;
            if (fd > CHECKED_MIN) {
                String shape = shape(grid, w, h, fd, row);
                return new Reading(shape == null ? State.CHECKED : State.UNCERTAIN, shape, fd, fl, found);
            }
            if (fd < EMPTY_MAX && fl < EMPTY_LIGHT_MAX) {
                return new Reading(State.EMPTY, null, fd, fl, found);
            }
            return new Reading(State.UNCERTAIN, "faint", fd, fl, found);
        } finally {
            roi.release();
        }
    }

    /** 有勾的框再看形狀；正常的 ✓ 回 null。 */
    private static String shape(int[] grid, int w, int h, double dark, boolean[] ink) {
        if (dark > FILLED_MIN) {
            return "filled";
        }
        if (strike(ink, w, h)) {
            return "strike";
        }
        double cell = (double) w * h / 9;
        double[] f = new double[9];
        int inked = 0;
        for (int i = 0; i < 9; i++) {
            f[i] = grid[i] / cell;
            if (f[i] > 0.06) {
                inked++;
            }
        }
        // 模糊的叉四個角至少還有 3% 的墨；勾從來不會四個角都有墨
        double corner = 0.02;
        if (f[0] > corner && f[2] > corner && f[6] > corner && f[8] > corner && f[4] > 0.08) {
            return "cross";
        }
        if (inked >= 9 && dark > 0.28) {
            return "scribble";
        }
        return null;
    }

    /** 有沒有一條橫線劃過整個框：任何連續 5 列（約 0.6mm）合起來，橫向九成以上都有墨。 */
    private static boolean strike(boolean[] ink, int w, int h) {
        int band = 5;
        for (int y0 = 0; y0 + band <= h; y0++) {
            int covered = 0;
            for (int x = 0; x < w; x++) {
                for (int y = y0; y < y0 + band; y++) {
                    if (ink[y * w + x]) {
                        covered++;
                        break;
                    }
                }
            }
            if (covered >= w * 0.92) {
                return true;
            }
        }
        return false;
    }

    /**
     * 在 ±1.2mm 內找框的位置：框線那一圈的深色密度減掉框裡面的深色密度，最大的就是。
     * 減掉裡面才不會對到旁邊那個框的框線（框跟框只隔 0.7mm）。
     */
    private MmRect locate(MmRect rect) {
        int reach = (int) Math.round(SEARCH_MM * px);
        int frame = (int) Math.round(FRAME_MM * px) + 2;
        int x0 = (int) Math.round(rect.x() * px);
        int y0 = (int) Math.round(rect.y() * px);
        int w = (int) Math.round(rect.w() * px);
        int h = (int) Math.round(rect.h() * px);
        double ringArea = (double) w * h - (double) (w - 2 * frame) * (h - 2 * frame);
        double innerArea = (double) (w - 2 * frame) * (h - 2 * frame);
        double best = -Double.MAX_VALUE;
        int bx = 0;
        int by = 0;
        for (int dy = -reach; dy <= reach; dy++) {
            for (int dx = -reach; dx <= reach; dx++) {
                int x = x0 + dx;
                int y = y0 + dy;
                if (x < 0 || y < 0 || x + w >= norm.cols() || y + h >= norm.rows()) {
                    continue;
                }
                long all = sum(x, y, w, h);
                long inner = sum(x + frame, y + frame, w - 2 * frame, h - 2 * frame);
                double score = (all - inner) / ringArea - inner / innerArea - (dx * dx + dy * dy) * 1e-4;
                if (score > best) {
                    best = score;
                    bx = dx;
                    by = dy;
                }
            }
        }
        return best == -Double.MAX_VALUE ? rect : rect.shift(bx / px, by / px);
    }

    private long sum(int x, int y, int w, int h) {
        if (w <= 0 || h <= 0) {
            return 0;
        }
        return at(y + h, x + w) - at(y, x + w) - at(y + h, x) + at(y, x);
    }

    private long at(int row, int col) {
        return integral[row * stride + col];
    }

    /** 手寫區有沒有字：內縮 0.5mm 後深色比例超過 1.2%。 */
    public boolean hasInk(MmRect rect) {
        return inkRatio(rect) > 0.012;
    }

    public double inkRatio(MmRect rect) {
        Rect r = PageAligner.clamp(rect.inset(0.5), px, norm.cols(), norm.rows());
        long dark = sum(r.x, r.y, r.width, r.height);
        return (double) dark / ((double) r.width * r.height);
    }

    @Override
    public void close() {
        norm.release();
    }
}
