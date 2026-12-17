package tw.temple.admin.scan.omr;

import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import org.opencv.core.Core;
import org.opencv.core.CvType;
import org.opencv.core.Mat;
import org.opencv.core.MatOfPoint;
import org.opencv.core.MatOfPoint2f;
import org.opencv.core.Point;
import org.opencv.core.Rect;
import org.opencv.core.RotatedRect;
import org.opencv.core.Scalar;
import org.opencv.core.Size;
import org.opencv.imgproc.Imgproc;

/**
 * 一頁掃描圖 → 拉正成紙上座標的影像（每公釐 {@link FormFrame#PX_PER_MM} 像素）。
 * 步驟：整張讀 QR → 找四角對位記號（實心方塊、回字或 L 角線，見 {@link Anchor}）→ 用 QR 的位置（讀不到時看右上角 QR 那塊黑不黑）決定上下 → 透視轉換拉正。
 * 紙放歪、縮放、上下顛倒、橫著掃、手機斜拍都可以；找不到四個方塊就只回 QR（如果有）。
 */
public final class PageAligner {

    private PageAligner() {
    }

    /** image：拉正後的灰階影像（210 × 297mm，每 mm 8 像素），找不到四角時是 null */
    public record Result(Optional<String> qrText, BufferedImage image, int rotation, String problem) {
        public boolean aligned() {
            return image != null;
        }

        public Optional<QrPayload> qr() {
            return qrText.flatMap(QrPayload::parse);
        }
    }

    private record Candidate(Point center, double side) {
    }

    public static Result align(BufferedImage image) {
        return align(image, FormFrame.LAYOUTS);
    }

    /** 依序試這些版面的對位記號，第一個找得到四角的就用它（現在的版面在前、舊版在後） */
    public static Result align(BufferedImage image, List<FormLayout> layouts) {
        Mat gray = Cv.gray(image);
        try {
            return align(gray, layouts);
        } finally {
            gray.release();
        }
    }

    static Result align(Mat gray, List<FormLayout> layouts) {
        int w = gray.cols();
        int h = gray.rows();
        Optional<QrReader.Hit> qr = QrReader.read(Cv.bytes(gray), w, h);
        double pxPerMm = Math.min(w, h) / FormFrame.PAPER_W;
        Mat norm = normalizeLight(gray, odd(pxPerMm * 12));
        try {
            Point[] quad = null;
            FormLayout layout = layouts.get(0);
            for (FormLayout l : layouts) {
                quad = bestQuad(markerCandidates(norm, pxPerMm, l.anchor()));
                if (quad != null) {
                    layout = l;
                    break;
                }
            }
            if (quad == null) {
                return new Result(qr.map(QrReader.Hit::text), null, 0, "找不到四個角的對位記號");
            }
            Point[] corners = orient(quad, qr, norm, layout.qr());
            Mat aligned = warp(gray, corners);
            try {
                Optional<String> text = qr.map(QrReader.Hit::text);
                if (text.isEmpty()) {
                    text = readQrInAligned(aligned, layout.qr());
                }
                double angle = Math.toDegrees(Math.atan2(corners[1].y - corners[0].y, corners[1].x - corners[0].x));
                int rotation = (int) Math.round(((angle % 360) + 360) % 360);
                return new Result(text, Cv.image(aligned), rotation, null);
            } finally {
                aligned.release();
            }
        } finally {
            norm.release();
        }
    }

    /** 除以「膨脹後的底色」消掉光線不均：紙變成接近 255，墨跡維持深色。 */
    static Mat normalizeLight(Mat gray, int kernel) {
        Mat bg = new Mat();
        Mat out = new Mat();
        Mat k = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(kernel, kernel));
        try {
            Imgproc.dilate(gray, bg, k);
            Core.divide(gray, bg, out, 255.0);
            return out;
        } finally {
            Cv.release(bg, k);
        }
    }

    static int odd(double v) {
        int n = Math.max(3, (int) Math.round(v));
        return n % 2 == 0 ? n + 1 : n;
    }

    private static List<Candidate> markerCandidates(Mat norm, double pxPerMm, Anchor anchor) {
        Mat bin = new Mat();
        Imgproc.threshold(norm, bin, 120, 255, Imgproc.THRESH_BINARY_INV);
        List<MatOfPoint> contours = new ArrayList<>();
        Mat hierarchy = new Mat();
        int mode = anchor.style() == Anchor.Style.RING ? Imgproc.RETR_CCOMP : Imgproc.RETR_EXTERNAL;
        Imgproc.findContours(bin, contours, hierarchy, mode, Imgproc.CHAIN_APPROX_SIMPLE);
        double expected = anchor.size() * pxPerMm;
        List<Candidate> out = new ArrayList<>();
        try {
            for (int i = 0; i < contours.size(); i++) {
                MatOfPoint c = contours.get(i);
                Candidate k = switch (anchor.style()) {
                    case SOLID -> solidCandidate(bin, c, expected);
                    case RING -> {
                        double[] hi = hierarchy.get(0, i);
                        yield hi[3] < 0 && hi[2] >= 0 ? ringCandidate(bin, c, expected) : null;
                    }
                    case CORNER -> cornerCandidate(bin, c, expected, anchor.line() * pxPerMm);
                };
                if (k != null) {
                    out.add(k);
                }
            }
        } finally {
            contours.forEach(Mat::release);
            Cv.release(bin, hierarchy);
        }
        out.sort(Comparator.comparingDouble(Candidate::side).reversed());
        return out.size() > 16 ? out.subList(0, 16) : out;
    }

    /** 實心方塊：接近正方形、輪廓裡幾乎全黑 */
    private static Candidate solidCandidate(Mat bin, MatOfPoint c, double expected) {
        double area = Imgproc.contourArea(c);
        double side = Math.sqrt(area);
        if (side < expected * 0.3 || side > expected * 1.8) {
            return null;
        }
        MatOfPoint2f c2 = new MatOfPoint2f(c.toArray());
        RotatedRect r = Imgproc.minAreaRect(c2);
        c2.release();
        double rw = r.size.width;
        double rh = r.size.height;
        boolean squareish = Math.min(rw, rh) / Math.max(rw, rh) > 0.7 && area / (rw * rh) > 0.8;
        return squareish && solid(bin, c) > 0.85 ? new Candidate(r.center, side) : null;
    }

    /** 「回」字：外框接近正方形、裡面有洞、黑的比例在空心框和實心之間、正中間有小黑點 */
    private static Candidate ringCandidate(Mat bin, MatOfPoint c, double expected) {
        Rect b = Imgproc.boundingRect(c);
        double side = Math.sqrt((double) b.width * b.height);
        if (side < expected * 0.5 || side > expected * 1.6 || Math.min(b.width, b.height) < 0.8 * Math.max(b.width, b.height)) {
            return null;
        }
        double fill = fillRatio(bin, b);
        int cw = Math.max(2, b.width / 6);
        int ch = Math.max(2, b.height / 6);
        double dot = fillRatio(bin, new Rect(b.x + b.width / 2 - cw / 2, b.y + b.height / 2 - ch / 2, cw, ch));
        return fill > 0.3 && fill < 0.8 && dot > 0.5 ? new Candidate(new Point(b.x + b.width / 2.0, b.y + b.height / 2.0), side) : null;
    }

    /** L 形角線：外框接近正方形、黑的很少，相鄰兩邊有線、另外兩邊空著 */
    private static Candidate cornerCandidate(Mat bin, MatOfPoint c, double expected, double linePx) {
        Rect b = Imgproc.boundingRect(c);
        double side = Math.sqrt((double) b.width * b.height);
        if (side < expected * 0.5 || side > expected * 1.6 || Math.min(b.width, b.height) < 0.8 * Math.max(b.width, b.height)) {
            return null;
        }
        double fill = fillRatio(bin, b);
        if (fill < 0.08 || fill > 0.5) {
            return null;
        }
        int band = (int) Math.max(2, Math.round(linePx * 1.6));
        double top = fillRatio(bin, new Rect(b.x, b.y, b.width, band));
        double bottom = fillRatio(bin, new Rect(b.x, b.y + b.height - band, b.width, band));
        double left = fillRatio(bin, new Rect(b.x, b.y, band, b.height));
        double right = fillRatio(bin, new Rect(b.x + b.width - band, b.y, band, b.height));
        boolean[] on = {top > 0.45, right > 0.45, bottom > 0.45, left > 0.45};
        boolean[] off = {top < 0.25, right < 0.25, bottom < 0.25, left < 0.25};
        for (int i = 0; i < 4; i++) {
            int j = (i + 1) % 4;
            int k = (i + 2) % 4;
            int m = (i + 3) % 4;
            if (on[i] && on[j] && off[k] && off[m]) {
                return new Candidate(new Point(b.x + b.width / 2.0, b.y + b.height / 2.0), side);
            }
        }
        return null;
    }

    private static double fillRatio(Mat bin, Rect r) {
        Rect c = r;
        int x0 = Math.max(0, c.x);
        int y0 = Math.max(0, c.y);
        int x1 = Math.min(bin.cols(), c.x + c.width);
        int y1 = Math.min(bin.rows(), c.y + c.height);
        if (x1 <= x0 || y1 <= y0) {
            return 0;
        }
        Mat roi = bin.submat(new Rect(x0, y0, x1 - x0, y1 - y0));
        double v = (double) Core.countNonZero(roi) / ((double) (x1 - x0) * (y1 - y0));
        roi.release();
        return v;
    }

    /** 輪廓裡面真的是黑的比例；空心的框（勾選框、QR 的定位點）會很低。 */
    private static double solid(Mat bin, MatOfPoint contour) {
        Rect box = Imgproc.boundingRect(contour);
        Mat mask = Mat.zeros(box.height, box.width, CvType.CV_8UC1);
        Mat roi = bin.submat(box);
        Mat both = new Mat();
        try {
            Point[] shifted = contour.toArray();
            for (Point p : shifted) {
                p.x -= box.x;
                p.y -= box.y;
            }
            MatOfPoint s = new MatOfPoint(shifted);
            Imgproc.drawContours(mask, List.of(s), 0, new Scalar(255), -1);
            s.release();
            int inside = Core.countNonZero(mask);
            Core.bitwise_and(roi, mask, both);
            return inside == 0 ? 0 : (double) Core.countNonZero(both) / inside;
        } finally {
            Cv.release(mask, roi, both);
        }
    }

    /** 從候選方塊挑四個圍出最大、形狀像這張單子（187 × 272mm、四個方塊差不多大）的四邊形；回傳順時針排好的四點。 */
    static Point[] bestQuad(List<Candidate> c) {
        int n = c.size();
        Point[] best = null;
        double bestArea = 0;
        double expectedRatio = FormFrame.markerSpanY() / FormFrame.markerSpanX();
        for (int a = 0; a < n; a++) {
            for (int b = a + 1; b < n; b++) {
                for (int d = b + 1; d < n; d++) {
                    for (int e = d + 1; e < n; e++) {
                        Candidate[] four = {c.get(a), c.get(b), c.get(d), c.get(e)};
                        double minSide = Double.MAX_VALUE;
                        double maxSide = 0;
                        for (Candidate k : four) {
                            minSide = Math.min(minSide, k.side());
                            maxSide = Math.max(maxSide, k.side());
                        }
                        if (maxSide / minSide > 1.7) {
                            continue;
                        }
                        Point[] q = clockwise(four);
                        double s0 = dist(q[0], q[1]);
                        double s1 = dist(q[1], q[2]);
                        double s2 = dist(q[2], q[3]);
                        double s3 = dist(q[3], q[0]);
                        if (Math.min(s0, s2) / Math.max(s0, s2) < 0.75 || Math.min(s1, s3) / Math.max(s1, s3) < 0.75) {
                            continue;
                        }
                        double ratio = Math.max(s0 + s2, s1 + s3) / Math.min(s0 + s2, s1 + s3);
                        if (Math.abs(ratio - expectedRatio) > 0.25 || !convex(q)) {
                            continue;
                        }
                        double area = area(q);
                        if (area > bestArea && maxSide * maxSide * 40 < area) {
                            bestArea = area;
                            best = q;
                        }
                    }
                }
            }
        }
        return best;
    }

    private static Point[] clockwise(Candidate[] four) {
        double cx = 0;
        double cy = 0;
        for (Candidate k : four) {
            cx += k.center().x / 4;
            cy += k.center().y / 4;
        }
        final double fx = cx;
        final double fy = cy;
        Point[] q = new Point[4];
        for (int i = 0; i < 4; i++) {
            q[i] = four[i].center();
        }
        java.util.Arrays.sort(q, Comparator.comparingDouble(p -> Math.atan2(p.y - fy, p.x - fx)));
        return q;
    }

    private static boolean convex(Point[] q) {
        int sign = 0;
        for (int i = 0; i < 4; i++) {
            Point a = q[i];
            Point b = q[(i + 1) % 4];
            Point c = q[(i + 2) % 4];
            double cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
            int s = cross > 0 ? 1 : -1;
            if (sign != 0 && s != sign) {
                return false;
            }
            sign = s;
        }
        return true;
    }

    private static double area(Point[] q) {
        double s = 0;
        for (int i = 0; i < 4; i++) {
            Point a = q[i];
            Point b = q[(i + 1) % 4];
            s += a.x * b.y - b.x * a.y;
        }
        return Math.abs(s) / 2;
    }

    private static double dist(Point a, Point b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    /**
     * 四點依序對到左上、右上、右下、左下。短邊（187mm）是上下邊，所以只剩「正」和「倒」兩種；
     * 有 QR 就看 QR 在哪一角，沒有就看哪一種的右上角 QR 區比較黑。
     */
    private static Point[] orient(Point[] q, Optional<QrReader.Hit> qr, Mat norm, MmRect qrRect) {
        List<Point[]> options = new ArrayList<>();
        for (int s = 0; s < 4; s++) {
            Point[] o = {q[s], q[(s + 1) % 4], q[(s + 2) % 4], q[(s + 3) % 4]};
            if (dist(o[0], o[1]) + dist(o[2], o[3]) < dist(o[1], o[2]) + dist(o[3], o[0])) {
                options.add(o);
            }
        }
        Point[] best = options.get(0);
        double bestScore = Double.MAX_VALUE;
        for (Point[] o : options) {
            Mat toImage = Imgproc.getPerspectiveTransform(paperPoints(1), new MatOfPoint2f(o));
            double score;
            if (qr.isPresent()) {
                Point p = map(toImage, new Point(qrRect.cx(), qrRect.cy()));
                double[] c = qr.get().center();
                score = Math.hypot(p.x - c[0], p.y - c[1]);
            } else {
                score = meanInRect(norm, toImage, qrRect);
            }
            toImage.release();
            if (score < bestScore) {
                bestScore = score;
                best = o;
            }
        }
        return best;
    }

    private static MatOfPoint2f paperPoints(double scale) {
        Point[] p = new Point[4];
        for (int i = 0; i < 4; i++) {
            p[i] = new Point(FormFrame.MARKER_CENTERS[i][0] * scale, FormFrame.MARKER_CENTERS[i][1] * scale);
        }
        return new MatOfPoint2f(p);
    }

    private static Point map(Mat h, Point p) {
        MatOfPoint2f src = new MatOfPoint2f(p);
        MatOfPoint2f dst = new MatOfPoint2f();
        Core.perspectiveTransform(src, dst, h);
        Point out = dst.toArray()[0];
        Cv.release(src, dst);
        return out;
    }

    /** 紙上一塊區域在影像裡的平均亮度（取 12 × 12 個點），越小越黑。 */
    private static double meanInRect(Mat norm, Mat toImage, MmRect r) {
        double sum = 0;
        int count = 0;
        for (int i = 0; i < 12; i++) {
            for (int j = 0; j < 12; j++) {
                Point p = map(toImage, new Point(r.x() + r.w() * (i + 0.5) / 12, r.y() + r.h() * (j + 0.5) / 12));
                int x = (int) Math.round(p.x);
                int y = (int) Math.round(p.y);
                if (x >= 0 && y >= 0 && x < norm.cols() && y < norm.rows()) {
                    sum += norm.get(y, x)[0];
                    count++;
                }
            }
        }
        return count == 0 ? 255 : sum / count;
    }

    private static Mat warp(Mat gray, Point[] corners) {
        MatOfPoint2f src = new MatOfPoint2f(corners);
        MatOfPoint2f dst = paperPoints(FormFrame.PX_PER_MM);
        Mat m = Imgproc.getPerspectiveTransform(src, dst);
        Mat out = new Mat();
        Imgproc.warpPerspective(gray, out, m, new Size(FormFrame.alignedWidth(), FormFrame.alignedHeight()),
            Imgproc.INTER_LINEAR, Core.BORDER_CONSTANT, new Scalar(255));
        Cv.release(src, dst, m);
        return out;
    }

    static Rect clamp(MmRect r, double px, int cols, int rows) {
        int x0 = Math.max(0, (int) Math.floor(r.x() * px));
        int y0 = Math.max(0, (int) Math.floor(r.y() * px));
        int x1 = Math.min(cols, (int) Math.ceil((r.x() + r.w()) * px));
        int y1 = Math.min(rows, (int) Math.ceil((r.y() + r.h()) * px));
        return new Rect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    }

    /** 整張讀不到時，拉正後只切右上角 QR 那塊、放大兩倍再讀一次。 */
    private static Optional<String> readQrInAligned(Mat aligned, MmRect qr) {
        double px = FormFrame.PX_PER_MM;
        MmRect r = qr.inset(-6);
        Mat crop = aligned.submat(clamp(r, px, aligned.cols(), aligned.rows())).clone();
        Mat big = new Mat();
        try {
            Imgproc.resize(crop, big, new Size(), 2, 2, Imgproc.INTER_CUBIC);
            Optional<String> t = QrReader.read(Cv.bytes(big), big.cols(), big.rows()).map(QrReader.Hit::text);
            if (t.isEmpty()) {
                t = QrReader.read(Cv.bytes(crop), crop.cols(), crop.rows()).map(QrReader.Hit::text);
            }
            if (t.isEmpty()) {
                t = QrReader.readGrid(aligned, qr, FormFrame.PX_PER_MM);
            }
            return t;
        } finally {
            Cv.release(crop, big);
        }
    }
}
