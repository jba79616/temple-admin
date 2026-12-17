package tw.temple.admin.scan.omr;

import java.awt.image.BufferedImage;
import java.awt.image.DataBufferByte;
import org.opencv.core.CvType;
import org.opencv.core.Mat;

/** OpenCV（org.openpnp 內含 Linux／Mac 原生檔）載入一次，加上灰階影像與 Mat 互轉。 */
final class Cv {

    private Cv() {
    }

    private static volatile boolean loaded;

    static synchronized void load() {
        if (!loaded) {
            nu.pattern.OpenCV.loadLocally();
            loaded = true;
        }
    }

    /** 任何 BufferedImage 轉成 8 位元灰階 Mat。 */
    static Mat gray(BufferedImage img) {
        load();
        BufferedImage g = img;
        if (img.getType() != BufferedImage.TYPE_BYTE_GRAY) {
            g = new BufferedImage(img.getWidth(), img.getHeight(), BufferedImage.TYPE_BYTE_GRAY);
            java.awt.Graphics2D gr = g.createGraphics();
            gr.setColor(java.awt.Color.WHITE);
            gr.fillRect(0, 0, img.getWidth(), img.getHeight());
            gr.drawImage(img, 0, 0, null);
            gr.dispose();
        }
        byte[] data = ((DataBufferByte) g.getRaster().getDataBuffer()).getData();
        Mat m = new Mat(g.getHeight(), g.getWidth(), CvType.CV_8UC1);
        if (g.getRaster().getDataBuffer().getSize() == g.getWidth() * g.getHeight()) {
            m.put(0, 0, data);
        } else {
            byte[] packed = new byte[g.getWidth() * g.getHeight()];
            g.getRaster().getDataElements(0, 0, g.getWidth(), g.getHeight(), packed);
            m.put(0, 0, packed);
        }
        return m;
    }

    static byte[] bytes(Mat m) {
        byte[] b = new byte[(int) (m.total() * m.channels())];
        m.get(0, 0, b);
        return b;
    }

    static BufferedImage image(Mat m) {
        BufferedImage img = new BufferedImage(m.cols(), m.rows(), BufferedImage.TYPE_BYTE_GRAY);
        byte[] data = ((DataBufferByte) img.getRaster().getDataBuffer()).getData();
        m.get(0, 0, data);
        return img;
    }

    static void release(Mat... mats) {
        for (Mat m : mats) {
            if (m != null) {
                m.release();
            }
        }
    }
}
