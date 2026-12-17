package tw.temple.admin.scan.omr;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.geom.Path2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.awt.image.ConvolveOp;
import java.awt.image.Kernel;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import javax.imageio.ImageIO;

/**
 * 測試用的合成掃描：畫一張（簡化的）可掃描版申報單，在框裡畫各種記號，再模擬掃描（歪斜、縮放、模糊、雜訊、放反、JPEG）。
 * 申報單的四角方塊、QR 位置與 {@link FormFrame} 相同；框的位置由呼叫的人給（整合測試用伺服器的快照）。
 */
public final class SyntheticScan {

    private SyntheticScan() {
    }

    /** 記號種類與正確答案：CHECK、OUTSIDE（勾到框外）算有勾；EMPTY、DOT（小黑點）算沒勾；其他要判成不確定 */
    public enum Mark {
        EMPTY, CHECK, OUTSIDE, DOT, CROSS, FAINT, FILLED, STRIKE;

        public BoxReader.State truth() {
            return switch (this) {
                case CHECK, OUTSIDE -> BoxReader.State.CHECKED;
                case EMPTY, DOT -> BoxReader.State.EMPTY;
                default -> BoxReader.State.UNCERTAIN;
            };
        }

        /** 信眾的意思：有沒有要安（判成不確定時交給人看，不算錯） */
        public boolean wanted() {
            return this == CHECK || this == OUTSIDE || this == FILLED;
        }
    }

    /** 少見記號（勾出框、小黑點、打叉、很淡、塗黑、劃掉）合計的比例 */
    public static final double RARE = 0.024;

    /** 一般情況的記號比例：約 36% 勾、其餘空白，少見記號各佔 RARE / 6 */
    public static Mark randomMark(Random rnd) {
        double r = rnd.nextDouble();
        if (r < 0.36) {
            return Mark.CHECK;
        }
        if (r < 1 - RARE) {
            return Mark.EMPTY;
        }
        Mark[] rare = {Mark.OUTSIDE, Mark.DOT, Mark.CROSS, Mark.FAINT, Mark.FILLED, Mark.STRIKE};
        return rare[Math.min(rare.length - 1, (int) ((r - (1 - RARE)) / RARE * rare.length))];
    }

    public record Distortion(double angleDeg, double scale, double dx, double dy, double perspective, double blur, double noise,
                             boolean upsideDown, boolean landscape, int dpi, float jpegQuality) {

        public static Distortion none() {
            return new Distortion(0, 1, 0, 0, 0, 0, 0, false, false, 200, 0);
        }

        /** 掃描器常見：歪 ±2.5°、縮放 ±2%、偏移 ±2.5mm、輕微模糊與雜訊、JPEG */
        public static Distortion scanner(Random rnd) {
            return new Distortion(rnd.nextDouble(-2.5, 2.5), rnd.nextDouble(0.98, 1.02), rnd.nextDouble(-2.5, 2.5), rnd.nextDouble(-2.5, 2.5),
                0, rnd.nextDouble(0.3, 1.1), rnd.nextDouble(3, 9), false, false, 200, 0.85f);
        }

        public Distortion withUpsideDown() {
            return new Distortion(angleDeg, scale, dx, dy, perspective, blur, noise, true, landscape, dpi, jpegQuality);
        }

        public Distortion withLandscape() {
            return new Distortion(angleDeg, scale, dx, dy, perspective, blur, noise, upsideDown, true, dpi, jpegQuality);
        }

        public Distortion withPerspective(double p) {
            return new Distortion(angleDeg, scale, dx, dy, p, blur, noise, upsideDown, landscape, dpi, jpegQuality);
        }

        public Distortion withBlur(double b) {
            return new Distortion(angleDeg, scale, dx, dy, perspective, b, noise, upsideDown, landscape, dpi, jpegQuality);
        }

        public Distortion withScale(double s) {
            return new Distortion(angleDeg, s, dx, dy, perspective, blur, noise, upsideDown, landscape, dpi, jpegQuality);
        }

        public Distortion withNoise(double n) {
            return new Distortion(angleDeg, scale, dx, dy, perspective, blur, n, upsideDown, landscape, dpi, jpegQuality);
        }
    }

    /** 紙上座標（mm）畫的單子：寬 210 × 高 297、每 mm {@code ppm} 像素 */
    public static final class Paper {
        final BufferedImage image;
        final Graphics2D g;
        final double ppm;

        public Paper(double ppm) {
            this.ppm = ppm;
            image = new BufferedImage((int) Math.round(210 * ppm), (int) Math.round(297 * ppm), BufferedImage.TYPE_BYTE_GRAY);
            g = image.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, image.getWidth(), image.getHeight());
            g.scale(ppm, ppm);
        }

        /** 用一張已經印好的單（例如伺服器 PDF 轉成的圖，A4 整頁、每 mm ppm 像素）當紙，在上面畫記號 */
        public Paper(BufferedImage printed, double ppm) {
            this.ppm = ppm;
            image = new BufferedImage(printed.getWidth(), printed.getHeight(), BufferedImage.TYPE_BYTE_GRAY);
            g = image.createGraphics();
            g.drawImage(printed, 0, 0, null);
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.scale(ppm, ppm);
        }

        public BufferedImage image() {
            return image;
        }

        /** 印好的單子（現在的版面）：四角記號、QR、勾選框、每列一些「字」 */
        public Paper printForm(String qrText, List<MmRect> boxes) {
            return printForm(qrText, boxes, FormFrame.CURRENT);
        }

        public Paper printForm(String qrText, List<MmRect> boxes, FormLayout layout) {
            g.setColor(Color.BLACK);
            drawAnchors(layout.anchor());
            if (qrText != null) {
                drawQr(qrText, layout.qr());
            }
            g.setStroke(new BasicStroke(0.8f));
            for (MmRect b : boxes) {
                g.draw(new RoundRectangle2D.Double(b.x() + 0.4, b.y() + 0.4, b.w() - 0.8, b.h() - 0.8, 3.2, 3.2));
                // 同一列右邊的姓名、生辰（用粗短線代替字）
                g.setStroke(new BasicStroke(0.5f));
                for (double x = b.x() + 30; x < b.x() + 140; x += 7.5) {
                    g.draw(new java.awt.geom.Line2D.Double(x, b.y() + 2, x + 4.5, b.y() + 6));
                    g.draw(new java.awt.geom.Line2D.Double(x, b.y() + 4, x + 5, b.y() + 4));
                }
                g.setStroke(new BasicStroke(0.8f));
            }
            // 角落附近真的單子也有字：標題、「戶號」、頁碼、「計　元」
            g.setStroke(new BasicStroke(0.6f));
            for (double[] t : new double[][] {{6, 16.5}, {14, 16.5}, {60, 8}, {75, 8}, {90, 8}, {150, 8}, {100, 283}, {157, 281.5}, {188, 281.5}}) {
                g.draw(new java.awt.geom.Rectangle2D.Double(t[0], t[1], 4.5, 4.5));
                g.draw(new java.awt.geom.Line2D.Double(t[0], t[1] + 2.2, t[0] + 4.5, t[1] + 2.2));
                g.draw(new java.awt.geom.Line2D.Double(t[0] + 2.2, t[1], t[0] + 2.2, t[1] + 4.5));
            }
            g.setFont(g.getFont().deriveFont(5f));
            g.drawString("TEMPLE FORM", 80, 10);
            return this;
        }

        /** 新成員空白列的框：淡灰細線（跟前端 SCAN_FORM.blank 一樣 #a8a8a8、0.3mm） */
        public Paper printBlankBoxes(List<MmRect> boxes) {
            g.setColor(new Color(0xa8, 0xa8, 0xa8));
            g.setStroke(new BasicStroke(0.3f));
            for (MmRect b : boxes) {
                g.draw(new RoundRectangle2D.Double(b.x() + 0.15, b.y() + 0.15, b.w() - 0.3, b.h() - 0.3, 3.2, 3.2));
            }
            g.setColor(Color.BLACK);
            return this;
        }

        void drawAnchors(Anchor a) {
            for (double[] c : FormFrame.MARKER_CENTERS) {
                double x = c[0] - a.size() / 2;
                double y = c[1] - a.size() / 2;
                double s = a.size();
                double t = a.line();
                switch (a.style()) {
                    case SOLID -> g.fill(new java.awt.geom.Rectangle2D.Double(x, y, s, s));
                    case RING -> {
                        java.awt.geom.Area ring = new java.awt.geom.Area(new java.awt.geom.Rectangle2D.Double(x, y, s, s));
                        ring.subtract(new java.awt.geom.Area(new java.awt.geom.Rectangle2D.Double(x + t, y + t, s - 2 * t, s - 2 * t)));
                        g.fill(ring);
                        double d = a.ringDot();
                        g.fill(new java.awt.geom.Rectangle2D.Double(c[0] - d / 2, c[1] - d / 2, d, d));
                    }
                    case CORNER -> {
                        // 兩條邊貼紙的外側：左上角＝上、左；右上＝上、右；右下＝下、右；左下＝下、左
                        boolean left = c[0] < 105;
                        boolean top = c[1] < 148;
                        g.fill(new java.awt.geom.Rectangle2D.Double(x, top ? y : y + s - t, s, t));
                        g.fill(new java.awt.geom.Rectangle2D.Double(left ? x : x + s - t, y, t, s));
                    }
                }
            }
        }

        private void drawQr(String text, MmRect r) {
            try {
                BitMatrix m = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0,
                    Map.of(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.L, EncodeHintType.MARGIN, 0));
                double cell = r.w() / m.getWidth();
                for (int y = 0; y < m.getHeight(); y++) {
                    for (int x = 0; x < m.getWidth(); x++) {
                        if (m.get(x, y)) {
                            g.fill(new java.awt.geom.Rectangle2D.Double(r.x() + x * cell, r.y() + y * cell, cell + 0.01, cell + 0.01));
                        }
                    }
                }
            } catch (WriterException e) {
                throw new IllegalStateException(e);
            }
        }

        /** 在框裡畫記號；rnd 決定手抖、筆粗、顏色 */
        public Paper mark(MmRect b, Mark mark, Random rnd) {
            double w = b.w();
            double h = b.h();
            double j = 0.5;
            float pen = (float) rnd.nextDouble(0.35, 0.75);
            Color ink = new Color(rnd.nextInt(10, 70), rnd.nextInt(10, 70), rnd.nextInt(40, 110));
            g.setColor(ink);
            g.setStroke(new BasicStroke(pen, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            double s = rnd.nextDouble(0.7, 1.05);
            double cx = b.cx() + rnd.nextDouble(-0.6, 0.6);
            double cy = b.cy() + rnd.nextDouble(-0.6, 0.6);
            switch (mark) {
                case EMPTY -> {
                }
                case CHECK -> check(cx, cy, w * s, h * s, j, rnd);
                case OUTSIDE -> check(cx + w * 0.22, cy - h * 0.22, w * 1.1, h * 1.1, j, rnd);
                case DOT -> {
                    double d = rnd.nextDouble(0.4, 0.7);
                    g.fill(new java.awt.geom.Ellipse2D.Double(cx - d / 2 + rnd.nextDouble(-1.5, 1.5), cy - d / 2 + rnd.nextDouble(-1.5, 1.5), d, d));
                }
                case CROSS -> {
                    double r = s * 0.42;
                    line(cx - w * r, cy - h * r, cx + w * r, cy + h * r, j, rnd);
                    line(cx + w * r, cy - h * r, cx - w * r, cy + h * r, j, rnd);
                }
                case FAINT -> {
                    // 很淡的鉛筆
                    int gray = rnd.nextInt(140, 195);
                    g.setColor(new Color(gray, gray, gray));
                    g.setStroke(new BasicStroke((float) rnd.nextDouble(0.25, 0.4), BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
                    check(cx, cy, w * s, h * s, j, rnd);
                }
                case FILLED -> {
                    g.setStroke(new BasicStroke(pen * 1.6f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
                    for (double y = b.y() + 1.2; y < b.y() + h - 1.2; y += pen * 1.1) {
                        line(b.x() + 1.0, y, b.x() + w - 1.0, y + rnd.nextDouble(-0.4, 0.4), 0.2, rnd);
                    }
                }
                case STRIKE -> {
                    check(cx, cy, w * s, h * s, j, rnd);
                    double y = cy + rnd.nextDouble(-1.2, 1.2);
                    line(b.x() - 2, y, b.x() + w + 2, y + rnd.nextDouble(-0.6, 0.6), 0.2, rnd);
                }
            }
            return this;
        }

        private void check(double cx, double cy, double w, double h, double j, Random rnd) {
            Path2D p = new Path2D.Double();
            p.moveTo(cx - w * 0.32 + jit(j, rnd), cy + jit(j, rnd));
            p.lineTo(cx - w * 0.08 + jit(j, rnd), cy + h * 0.3 + jit(j, rnd));
            p.lineTo(cx + w * 0.38 + jit(j, rnd), cy - h * 0.36 + jit(j, rnd));
            g.draw(p);
        }

        private void line(double x0, double y0, double x1, double y1, double j, Random rnd) {
            Path2D p = new Path2D.Double();
            p.moveTo(x0 + jit(j, rnd), y0 + jit(j, rnd));
            p.quadTo((x0 + x1) / 2 + jit(j, rnd), (y0 + y1) / 2 + jit(j, rnd), x1 + jit(j, rnd), y1 + jit(j, rnd));
            g.draw(p);
        }

        /** 手寫區寫幾個「字」 */
        public Paper scribble(MmRect r, Random rnd) {
            g.setColor(new Color(30, 30, 80));
            g.setStroke(new BasicStroke(0.45f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
            for (double x = r.x() + 1; x < r.x() + r.w() - 4; x += 5) {
                line(x, r.y() + 1.5, x + 3.5, r.y() + r.h() - 1.5, 0.5, rnd);
                line(x, r.y() + r.h() / 2, x + 4, r.y() + r.h() / 2, 0.5, rnd);
            }
            return this;
        }

        private static double jit(double j, Random rnd) {
            return rnd.nextDouble(-j, j);
        }
    }

    /** 模擬掃描：從紙（每 mm ppm 像素）變成掃描器輸出（dpi），套用歪斜、縮放、透視、放反、模糊、雜訊、JPEG。 */
    public static BufferedImage scan(Paper paper, Distortion d, Random rnd) {
        return scan(paper, d, rnd, 0);
    }

    /** slackMm：掃描範圍比紙寬多出幾 mm（自動進紙掃描器多半掃 216mm 寬，A4 左右各多 3mm）；0 表示剛好 A4 */
    public static BufferedImage scan(Paper paper, Distortion d, Random rnd, double slackMm) {
        double outPpm = d.dpi() / 25.4;
        int ow = (int) Math.round((210 + slackMm) * outPpm);
        int oh = (int) Math.round((297 + slackMm / 2) * outPpm);
        if (d.landscape()) {
            int t = ow;
            ow = oh;
            oh = t;
        }
        BufferedImage out = new BufferedImage(ow, oh, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.setColor(new Color(250, 250, 250));
        g.fillRect(0, 0, ow, oh);
        AffineTransform t = new AffineTransform();
        t.translate(ow / 2.0 + d.dx() * outPpm, oh / 2.0 + d.dy() * outPpm);
        double angle = d.angleDeg() + (d.upsideDown() ? 180 : 0) + (d.landscape() ? 90 : 0);
        t.rotate(Math.toRadians(angle));
        if (d.perspective() != 0) {
            // 用剪切近似手機斜拍的梯形
            t.shear(d.perspective(), d.perspective() / 2);
        }
        double k = outPpm / paper.ppm * d.scale();
        t.scale(k, k);
        t.translate(-paper.image.getWidth() / 2.0, -paper.image.getHeight() / 2.0);
        g.drawImage(paper.image, t, null);
        g.dispose();
        BufferedImage img = out;
        if (d.blur() > 0) {
            img = blur(img, d.blur());
        }
        if (d.noise() > 0) {
            noise(img, d.noise(), rnd);
        }
        if (d.jpegQuality() > 0) {
            img = jpeg(img);
        }
        return img;
    }

    static BufferedImage blur(BufferedImage img, double sigma) {
        int r = Math.max(1, (int) Math.ceil(sigma * 2));
        int n = 2 * r + 1;
        float[] k = new float[n * n];
        double sum = 0;
        for (int y = -r; y <= r; y++) {
            for (int x = -r; x <= r; x++) {
                double v = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
                k[(y + r) * n + x + r] = (float) v;
                sum += v;
            }
        }
        for (int i = 0; i < k.length; i++) {
            k[i] /= (float) sum;
        }
        BufferedImage dst = new BufferedImage(img.getWidth(), img.getHeight(), BufferedImage.TYPE_BYTE_GRAY);
        return new ConvolveOp(new Kernel(n, n, k), ConvolveOp.EDGE_NO_OP, null).filter(img, dst);
    }

    static void noise(BufferedImage img, double sigma, Random rnd) {
        var raster = img.getRaster();
        int[] px = new int[img.getWidth()];
        for (int y = 0; y < img.getHeight(); y++) {
            raster.getSamples(0, y, img.getWidth(), 1, 0, px);
            for (int x = 0; x < px.length; x++) {
                px[x] = Math.max(0, Math.min(255, (int) Math.round(px[x] + rnd.nextGaussian() * sigma)));
            }
            raster.setSamples(0, y, img.getWidth(), 1, 0, px);
        }
    }

    static BufferedImage jpeg(BufferedImage img) {
        try {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            ImageIO.write(img, "jpg", bytes);
            return ImageIO.read(new ByteArrayInputStream(bytes.toByteArray()));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** 跟申報單一樣的框：每列三個 8.1 × 7.8mm，從 y0 起每 9.5mm 一列（x 是紙上的 mm，含 5mm 邊界與 0.98425 縮放） */
    public static List<MmRect> formBoxes(int rows) {
        List<MmRect> boxes = new ArrayList<>();
        double zoom = 0.98425;
        double top = 6.35 + (8.5 + 10.8 + 7.9 + 16.8) * zoom;
        for (int r = 0; r < rows; r++) {
            double y = top + (r * 9.5 + 0.3) * zoom;
            for (double lx : new double[] {0.9, 9.7, 18.3}) {
                boxes.add(new MmRect(5 + lx * zoom, y, 8.1 * zoom, 7.8 * zoom));
            }
        }
        return boxes;
    }
}
