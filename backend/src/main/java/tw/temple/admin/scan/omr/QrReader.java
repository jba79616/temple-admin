package tw.temple.admin.scan.omr;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.LuminanceSource;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.ReaderException;
import com.google.zxing.Result;
import com.google.zxing.ResultPoint;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.common.DecoderResult;
import com.google.zxing.common.GlobalHistogramBinarizer;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import com.google.zxing.qrcode.decoder.Decoder;
import org.opencv.core.Mat;
import org.opencv.imgproc.Imgproc;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** 用 ZXing 讀灰階影像裡的 QR。回傳內容與 QR 的方向（左上、右上、左下三個定位點）。 */
final class QrReader {

    private QrReader() {
    }

    /** 影像座標：QR 自己的左上、右上、左下定位點中心 */
    record Hit(String text, double[] topLeft, double[] topRight, double[] bottomLeft) {
        double[] center() {
            return new double[] {(topRight[0] + bottomLeft[0]) / 2, (topRight[1] + bottomLeft[1]) / 2};
        }
    }

    private static final Map<DecodeHintType, Object> HINTS = new EnumMap<>(DecodeHintType.class);

    static {
        HINTS.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        HINTS.put(DecodeHintType.POSSIBLE_FORMATS, List.of(BarcodeFormat.QR_CODE));
    }

    static Optional<Hit> read(byte[] gray, int width, int height) {
        LuminanceSource source = new PlanarYUVLuminanceSource(gray, width, height, 0, 0, width, height, false);
        for (int attempt = 0; attempt < 2; attempt++) {
            BinaryBitmap bitmap = new BinaryBitmap(attempt == 0 ? new HybridBinarizer(source) : new GlobalHistogramBinarizer(source));
            try {
                Result r = new QRCodeReader().decode(bitmap, HINTS);
                ResultPoint[] p = r.getResultPoints();
                if (p == null || p.length < 3) {
                    continue;
                }
                return Optional.of(new Hit(r.getText(), xy(p[1]), xy(p[2]), xy(p[0])));
            } catch (ReaderException e) {
                // 換另一種二值化再試
            }
        }
        return Optional.empty();
    }

    /**
     * 拉正後 QR 的位置和大小都知道（{@link FormFrame#QR}），模糊到 ZXing 找不到定位點時，直接照格子取樣：
     * 每個模組中心取一小塊的平均亮度，用 Otsu 門檻分黑白，組成 BitMatrix 交給 ZXing 的解碼器（有容錯）。
     * 對位可能偏一點，位置在 ±0.5mm 內每 0.125mm 試一次；模組數試 25（內容 32 字內）、29、21。
     */
    static Optional<String> readGrid(Mat aligned, MmRect qr, double px) {
        Mat gray = aligned.submat(PageAligner.clamp(qr.inset(-1.5), px, aligned.cols(), aligned.rows())).clone();
        Mat bin = new Mat();
        try {
            double threshold = Imgproc.threshold(gray, bin, 0, 255, Imgproc.THRESH_BINARY | Imgproc.THRESH_OTSU);
            double ox = Math.max(0, Math.floor((qr.x() - 1.5) * px));
            double oy = Math.max(0, Math.floor((qr.y() - 1.5) * px));
            byte[] g = Cv.bytes(gray);
            int w = gray.cols();
            int h = gray.rows();
            for (int n : new int[] {25, 29, 21}) {
                double cell = qr.w() / n;
                for (int sy = 0; sy <= 8; sy++) {
                    for (int sx = 0; sx <= 8; sx++) {
                        double dy = ((sy % 2 == 0 ? 1 : -1) * ((sy + 1) / 2)) * 0.125;
                        double dx = ((sx % 2 == 0 ? 1 : -1) * ((sx + 1) / 2)) * 0.125;
                        BitMatrix bits = new BitMatrix(n);
                        for (int y = 0; y < n; y++) {
                            for (int x = 0; x < n; x++) {
                                double cx = (qr.x() + dx + (x + 0.5) * cell) * px - ox;
                                double cy = (qr.y() + dy + (y + 0.5) * cell) * px - oy;
                                if (mean(g, w, h, cx, cy, cell * px * 0.25) < threshold) {
                                    bits.set(x, y);
                                }
                            }
                        }
                        try {
                            DecoderResult r = new Decoder().decode(bits);
                            return Optional.of(r.getText());
                        } catch (ReaderException e) {
                            // 換一個位置再試
                        }
                    }
                }
            }
            return Optional.empty();
        } finally {
            Cv.release(gray, bin);
        }
    }

    private static double mean(byte[] g, int w, int h, double cx, double cy, double r) {
        int x0 = Math.max(0, (int) Math.round(cx - r));
        int x1 = Math.min(w - 1, (int) Math.round(cx + r));
        int y0 = Math.max(0, (int) Math.round(cy - r));
        int y1 = Math.min(h - 1, (int) Math.round(cy + r));
        long sum = 0;
        int count = 0;
        for (int y = y0; y <= y1; y++) {
            for (int x = x0; x <= x1; x++) {
                sum += g[y * w + x] & 0xff;
                count++;
            }
        }
        return count == 0 ? 255 : (double) sum / count;
    }

    private static double[] xy(ResultPoint p) {
        return new double[] {p.getX(), p.getY()};
    }
}
