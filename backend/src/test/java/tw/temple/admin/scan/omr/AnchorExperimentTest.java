package tw.temple.admin.scan.omr;

import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tw.temple.admin.scan.omr.BoxReader.State;
import tw.temple.admin.scan.omr.SyntheticScan.Distortion;
import tw.temple.admin.scan.omr.SyntheticScan.Mark;
import tw.temple.admin.scan.omr.SyntheticScan.Paper;

/**
 * 比較省墨的對位記號與小一點的 QR（2026-12-17 主人要求）：每種記號、每種 QR 大小各印一批合成單子，
 * 模擬一般掃描、放反、橫掃、150 dpi 模糊、手機斜拍，量找得到四角的比例、讀得到 QR 的比例、勾選判讀的正確率與不確定比例，
 * 另外最後 3 列用淡灰細框（新成員空白列）。只有設了 ANCHOR_EXPERIMENT 才跑，結果寫到 target/anchor-experiment.json。
 */
@EnabledIfEnvironmentVariable(named = "ANCHOR_EXPERIMENT", matches = ".+")
class AnchorExperimentTest {

    static final List<Anchor> ANCHORS = List.of(
        Anchor.solid(7), Anchor.solid(5), Anchor.solid(4),
        new Anchor(Anchor.Style.RING, 7, 1), new Anchor(Anchor.Style.RING, 6, 0.8),
        new Anchor(Anchor.Style.CORNER, 7, 1), new Anchor(Anchor.Style.CORNER, 8, 0.8));

    static final double[] QR_SIZES = {18, 16, 14, 12};

    private static final String[] CASES = {"一般 200dpi", "放反", "橫掃", "150dpi 模糊", "手機斜拍", "掃描範圍剛好 A4（角落可能被切）"};

    private static Distortion distortion(int c, Random rnd) {
        Distortion d = Distortion.scanner(rnd);
        return switch (c) {
            case 1 -> d.withUpsideDown();
            case 2 -> d.withLandscape();
            case 3 -> new Distortion(d.angleDeg(), d.scale(), d.dx(), d.dy(), 0, d.blur() + 0.5, d.noise() + 5, false, false, 150, 0.7f);
            case 4 -> d.withPerspective(0.03).withScale(0.92);
            default -> d;
        };
    }

    record Stats(int pages, int aligned, int qr, int boxes, int confident, int wrong, int uncertain, int greyBoxes, int greyConfident,
                 int greyWrong, int greyUncertain, Map<String, String> byCase) {
    }

    private static Stats run(FormLayout layout, int pagesPerCase, long seed) {
        Random rnd = new Random(seed);
        List<MmRect> all = SyntheticScan.formBoxes(24);
        List<MmRect> normal = all.subList(0, 21 * 3);
        List<MmRect> grey = all.subList(21 * 3, 24 * 3);
        int pages = 0;
        int aligned = 0;
        int qr = 0;
        int boxes = 0;
        int confident = 0;
        int wrong = 0;
        int uncertain = 0;
        int gBoxes = 0;
        int gConf = 0;
        int gWrong = 0;
        int gUnc = 0;
        Map<String, String> byCase = new LinkedHashMap<>();
        for (int c = 0; c < CASES.length; c++) {
            int ca = 0;
            int cq = 0;
            for (int i = 0; i < pagesPerCase; i++) {
                pages++;
                QrPayload payload = new QrPayload(2027, 1000 + pages, 1, 2, 3);
                Paper paper = new Paper(16).printForm(payload.text(), normal, layout).printBlankBoxes(grey);
                List<Mark> marks = new ArrayList<>();
                for (MmRect b : all) {
                    Mark m = SyntheticScan.randomMark(rnd);
                    marks.add(m);
                    paper.mark(b, m, rnd);
                }
                BufferedImage scan = SyntheticScan.scan(paper, distortion(c, rnd), rnd, c == 5 ? 0 : 6);
                PageAligner.Result r = PageAligner.align(scan, List.of(layout));
                if (r.qr().filter(payload::equals).isPresent()) {
                    qr++;
                    cq++;
                }
                if (!r.aligned()) {
                    continue;
                }
                aligned++;
                ca++;
                try (BoxReader reader = new BoxReader(r.image())) {
                    for (int k = 0; k < all.size(); k++) {
                        boolean isGrey = k >= normal.size();
                        State s = reader.box(all.get(k), !isGrey).state();
                        boolean bad = s != State.UNCERTAIN && s != marks.get(k).truth();
                        if (isGrey) {
                            gBoxes++;
                            if (s == State.UNCERTAIN) {
                                gUnc++;
                            } else {
                                gConf++;
                                gWrong += bad ? 1 : 0;
                            }
                        } else {
                            boxes++;
                            if (s == State.UNCERTAIN) {
                                uncertain++;
                            } else {
                                confident++;
                                wrong += bad ? 1 : 0;
                            }
                        }
                    }
                }
            }
            byCase.put(CASES[c], "四角 " + ca + "/" + pagesPerCase + "，QR " + cq + "/" + pagesPerCase);
        }
        return new Stats(pages, aligned, qr, boxes, confident, wrong, uncertain, gBoxes, gConf, gWrong, gUnc, byCase);
    }

    @Test
    void compareAnchorsAndQrSizes() throws Exception {
        int perCase = Integer.parseInt(System.getenv().getOrDefault("ANCHOR_PAGES", "8"));
        StringBuilder out = new StringBuilder("[\n");
        for (Anchor a : ANCHORS) {
            FormLayout layout = new FormLayout(99, a, FormFrame.V1.qr());
            Stats s = run(layout, perCase, 11);
            out.append(line("anchor", a.label(), a.inkArea() * 4, s)).append(",\n");
        }
        for (double size : System.getenv("ANCHOR_ONLY") != null ? new double[0] : QR_SIZES) {
            FormLayout layout = new FormLayout(99, FormFrame.V1.anchor(), new MmRect(201.5 - size, 19.5, size, size));
            Stats s = run(layout, perCase, 23);
            out.append(line("qr", "QR " + (int) size + "mm", size * size * 0.5, s)).append(",\n");
        }
        out.setLength(out.length() - 2);
        out.append("\n]\n");
        Path file = Path.of("target/anchor-experiment.json");
        Files.writeString(file, out.toString());
        System.out.println("ANCHOR-EXPERIMENT\n" + out);
    }

    private static String line(String kind, String label, double ink, Stats s) {
        return String.format(java.util.Locale.ROOT,
            "{\"kind\":\"%s\",\"label\":\"%s\",\"inkMm2\":%.1f,\"pages\":%d,\"aligned\":%d,\"qr\":%d,\"boxes\":%d,\"confident\":%d,\"wrong\":%d,"
                + "\"accuracy\":%.5f,\"uncertainRate\":%.4f,\"greyBoxes\":%d,\"greyWrong\":%d,\"greyAccuracy\":%.5f,\"greyUncertainRate\":%.4f,\"byCase\":\"%s\"}",
            kind, label, ink, s.pages(), s.aligned(), s.qr(), s.boxes(), s.confident(), s.wrong(),
            s.confident() == 0 ? 0 : 1 - (double) s.wrong() / s.confident(), s.boxes() == 0 ? 0 : (double) s.uncertain() / s.boxes(),
            s.greyBoxes(), s.greyWrong(), s.greyConfident() == 0 ? 0 : 1 - (double) s.greyWrong() / s.greyConfident(),
            s.greyBoxes() == 0 ? 0 : (double) s.greyUncertain() / s.greyBoxes(), s.byCase().toString().replace("\"", ""));
    }
}
