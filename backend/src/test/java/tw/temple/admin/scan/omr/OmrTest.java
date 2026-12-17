package tw.temple.admin.scan.omr;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import tw.temple.admin.scan.omr.BoxReader.State;
import tw.temple.admin.scan.omr.SyntheticScan.Distortion;
import tw.temple.admin.scan.omr.SyntheticScan.Mark;
import tw.temple.admin.scan.omr.SyntheticScan.Paper;

/** 用合成掃描圖測對位與勾選判讀：歪斜、縮放、雜訊、放反、橫掃、打叉、很淡、塗黑、劃掉、讀不到 QR。 */
class OmrTest {

    static final String QR = new QrPayload(2027, 1234, 1, 2, 3).text();

    private static Paper form(String qr, List<MmRect> boxes) {
        return new Paper(16).printForm(qr, boxes);
    }

    private static List<BoxReader.Reading> read(BufferedImage scan, List<MmRect> boxes) {
        PageAligner.Result r = PageAligner.align(scan);
        assertThat(r.aligned()).as(r.problem()).isTrue();
        List<BoxReader.Reading> out = new ArrayList<>();
        try (BoxReader reader = new BoxReader(r.image())) {
            for (MmRect b : boxes) {
                out.add(reader.box(b));
            }
        }
        return out;
    }

    @Test
    void qrPayloadRoundTripsAndRejectsOtherCodes() {
        QrPayload p = new QrPayload(2027, 1234, 1, 2, 3);
        assertThat(p.text()).isEqualTo("TA1|Y=2027|H=1234|P=1/2|V=3");
        assertThat(QrPayload.parse(p.text())).contains(p);
        assertThat(QrPayload.parse("https://example.com")).isEmpty();
        assertThat(QrPayload.parse("TA1|Y=2027|H=12|P=3/2|V=1")).isEmpty();
        assertThat(QrPayload.parse("TA1|Y=2027|H=x|P=1/2|V=1")).isEmpty();
        assertThat(QrPayload.parse("TA1|Y=2027|H=12|P=1/2")).isEmpty();
    }

    @Test
    void cleanScanReadsQrAndEveryBox() {
        Random rnd = new Random(1);
        List<MmRect> boxes = SyntheticScan.formBoxes(10);
        Paper paper = form(QR, boxes);
        List<Mark> marks = new ArrayList<>();
        for (int i = 0; i < boxes.size(); i++) {
            Mark m = i % 3 == 0 ? Mark.CHECK : Mark.EMPTY;
            marks.add(m);
            paper.mark(boxes.get(i), m, rnd);
        }
        BufferedImage scan = SyntheticScan.scan(paper, Distortion.none(), rnd);
        PageAligner.Result r = PageAligner.align(scan);
        assertThat(r.qr()).contains(new QrPayload(2027, 1234, 1, 2, 3));
        List<BoxReader.Reading> readings = read(scan, boxes);
        for (int i = 0; i < boxes.size(); i++) {
            assertThat(readings.get(i).state()).as("box %d %s", i, marks.get(i)).isEqualTo(marks.get(i).truth());
        }
    }

    @Test
    void skewScaleNoiseUpsideDownAndSidewaysScansStillAlign() {
        List<MmRect> boxes = SyntheticScan.formBoxes(20);
        List<Distortion> cases = List.of(
            new Distortion(2.5, 1.02, -2, 2, 0, 0.8, 6, false, false, 200, 0.85f),
            new Distortion(-2.5, 0.98, -2.5, 2.5, 0, 1.0, 8, false, false, 200, 0.85f),
            new Distortion(1.2, 1.0, 0, 0, 0, 0.6, 5, true, false, 200, 0.85f),
            new Distortion(-0.8, 0.98, 2, 1, 0, 0.6, 5, false, true, 200, 0.85f),
            new Distortion(0.5, 1.0, 0, 0, 0, 0.5, 4, true, true, 300, 0.9f),
            new Distortion(1.5, 0.95, 0, 0, 0.03, 0.7, 6, false, false, 150, 0.8f));
        int c = 0;
        for (Distortion d : cases) {
            Random rnd = new Random(100 + c++);
            Paper paper = form(QR, boxes);
            List<Mark> marks = new ArrayList<>();
            for (MmRect b : boxes) {
                Mark m = rnd.nextBoolean() ? Mark.CHECK : Mark.EMPTY;
                marks.add(m);
                paper.mark(b, m, rnd);
            }
            BufferedImage scan = SyntheticScan.scan(paper, d, rnd);
            PageAligner.Result r = PageAligner.align(scan);
            assertThat(r.qr()).as("QR %s", d).isPresent();
            List<BoxReader.Reading> readings = read(scan, boxes);
            for (int i = 0; i < boxes.size(); i++) {
                assertThat(readings.get(i).state()).as("%s box %d %s %s", d, i, marks.get(i), readings.get(i)).isEqualTo(marks.get(i).truth());
            }
        }
    }

    @Test
    void crossFaintFilledAndStruckOutBoxesAreUncertainAndDotsAreNeverTicks() {
        Random rnd = new Random(7);
        List<MmRect> boxes = SyntheticScan.formBoxes(18);
        Mark[] kinds = {Mark.CROSS, Mark.FAINT, Mark.FILLED, Mark.STRIKE, Mark.DOT, Mark.OUTSIDE};
        Paper paper = form(QR, boxes);
        List<Mark> marks = new ArrayList<>();
        for (int i = 0; i < boxes.size(); i++) {
            Mark m = kinds[i % kinds.length];
            marks.add(m);
            paper.mark(boxes.get(i), m, rnd);
        }
        BufferedImage scan = SyntheticScan.scan(paper, Distortion.scanner(rnd), rnd);
        List<BoxReader.Reading> readings = read(scan, boxes);
        for (int i = 0; i < boxes.size(); i++) {
            if (marks.get(i) == Mark.OUTSIDE) {
                // 勾到框外：框裡剩一半的勾，算有勾或交給人看都可以，不能算沒勾
                assertThat(readings.get(i).state()).as("box %d %s", i, readings.get(i)).isNotEqualTo(State.EMPTY);
                continue;
            }
            if (marks.get(i) == Mark.DOT) {
                // 筆不小心點到的小黑點：算沒勾或交給人看都可以，不能算有勾
                assertThat(readings.get(i).state()).as("box %d %s", i, readings.get(i)).isNotEqualTo(State.CHECKED);
                continue;
            }
            assertThat(readings.get(i).state()).as("box %d %s %s", i, marks.get(i), readings.get(i)).isEqualTo(marks.get(i).truth());
        }
        assertThat(readings.get(0).reason()).isEqualTo("cross");
        assertThat(readings.get(2).reason()).isIn("filled", "scribble");
        assertThat(readings.get(3).reason()).isEqualTo("strike");
    }

    @Test
    void pageWithoutReadableQrStillAlignsAndFindsWhichWayIsUp() {
        Random rnd = new Random(3);
        List<MmRect> boxes = SyntheticScan.formBoxes(12);
        // QR 被塗掉：右上角還是一塊黑，用它判斷上下
        Paper paper = form(null, boxes);
        paper.g.setColor(java.awt.Color.BLACK);
        paper.g.fill(new java.awt.geom.Rectangle2D.Double(FormFrame.QR.x() + 2, FormFrame.QR.y() + 2, 16, 16));
        List<Mark> marks = new ArrayList<>();
        for (MmRect b : boxes) {
            Mark m = rnd.nextBoolean() ? Mark.CHECK : Mark.EMPTY;
            marks.add(m);
            paper.mark(b, m, rnd);
        }
        BufferedImage scan = SyntheticScan.scan(paper, Distortion.scanner(rnd).withUpsideDown(), rnd);
        PageAligner.Result r = PageAligner.align(scan);
        assertThat(r.qrText()).isEmpty();
        assertThat(r.aligned()).isTrue();
        List<BoxReader.Reading> readings = read(scan, boxes);
        for (int i = 0; i < boxes.size(); i++) {
            assertThat(readings.get(i).state()).as("box %d", i).isEqualTo(marks.get(i).truth());
        }
    }

    @Test
    void blurryLowResolutionScansStillReadTheQrFromItsKnownPlace() {
        int read = 0;
        for (int i = 0; i < 12; i++) {
            Random rnd = new Random(300 + i);
            Paper paper = form(new QrPayload(2027, 1000 + i, 1, 1, 2).text(), SyntheticScan.formBoxes(4));
            Distortion d = new Distortion(rnd.nextDouble(-2, 2), 1, 0, 0, 0, 1.6, 12, false, false, 150, 0.7f);
            PageAligner.Result r = PageAligner.align(SyntheticScan.scan(paper, d, rnd));
            assertThat(r.aligned()).isTrue();
            if (r.qr().filter(q -> q.householdNumber() >= 1000).isPresent()) {
                read++;
            }
        }
        assertThat(read).isEqualTo(12);
    }

    @Test
    void aBlankPageOrAPhotoWithoutMarkersIsReportedNotGuessed() {
        BufferedImage blank = new BufferedImage(1654, 2339, BufferedImage.TYPE_BYTE_GRAY);
        var g = blank.createGraphics();
        g.setColor(java.awt.Color.WHITE);
        g.fillRect(0, 0, blank.getWidth(), blank.getHeight());
        g.dispose();
        PageAligner.Result r = PageAligner.align(blank);
        assertThat(r.aligned()).isFalse();
        assertThat(r.qrText()).isEmpty();
        assertThat(r.problem()).contains("對位記號");
    }

    @Test
    void handwritingAreaWithWritingHasInkAndAnEmptyOneDoesNot() {
        Random rnd = new Random(5);
        List<MmRect> boxes = SyntheticScan.formBoxes(2);
        Paper paper = form(QR, boxes);
        MmRect written = new MmRect(40, 120, 30, 8);
        MmRect empty = new MmRect(40, 140, 30, 8);
        paper.scribble(written, rnd);
        BufferedImage scan = SyntheticScan.scan(paper, Distortion.scanner(rnd), rnd);
        PageAligner.Result r = PageAligner.align(scan);
        try (BoxReader reader = new BoxReader(r.image())) {
            assertThat(reader.hasInk(written)).isTrue();
            assertThat(reader.hasInk(empty)).isFalse();
        }
    }

    /** 大量隨機頁：有把握的判讀 99.9% 以上正確，不確定的低於 3%（ANALYSIS 的標準） */
    @Test
    void manyRandomScannerPagesMeetTheAccuracyTarget() {
        Random rnd = new Random(2027);
        // 一頁 24 列：前 21 列是印好的成員（黑框），最後 3 列是新成員空白列（淡灰細框，不找框線）
        List<MmRect> all = SyntheticScan.formBoxes(24);
        List<MmRect> black = all.subList(0, 21 * 3);
        List<MmRect> grey = all.subList(21 * 3, all.size());
        int[] blackStats = new int[4];
        int[] greyStats = new int[4];
        List<String> errors = new ArrayList<>();
        for (int page = 0; page < 30; page++) {
            Paper paper = form(new QrPayload(2027, 100 + page, 1, 1, 1).text(), black).printBlankBoxes(grey);
            List<Mark> marks = new ArrayList<>();
            for (MmRect b : all) {
                Mark m = SyntheticScan.randomMark(rnd);
                marks.add(m);
                paper.mark(b, m, rnd);
            }
            Distortion d = Distortion.scanner(rnd);
            if (page % 7 == 3) {
                d = d.withUpsideDown();
            }
            PageAligner.Result r = PageAligner.align(SyntheticScan.scan(paper, d, rnd));
            assertThat(r.aligned()).as("page %d", page).isTrue();
            try (BoxReader reader = new BoxReader(r.image())) {
                for (int i = 0; i < all.size(); i++) {
                    boolean isGrey = i >= black.size();
                    BoxReader.Reading x = reader.box(all.get(i), !isGrey);
                    int[] st = isGrey ? greyStats : blackStats;
                    st[0]++;
                    if (x.state() == State.UNCERTAIN) {
                        st[1]++;
                    } else {
                        st[2]++;
                        if (x.state() != marks.get(i).truth()) {
                            st[3]++;
                            errors.add("page " + page + " box " + i + (isGrey ? "（淡灰）" : "") + " " + marks.get(i) + " -> " + x);
                        }
                    }
                }
            }
        }
        for (String[] k : new String[][] {{"黑框", ""}, {"淡灰框", ""}}) {
            int[] st = k[0].equals("黑框") ? blackStats : greyStats;
            System.out.printf("合成掃描 %s %d 框：有把握 %d、錯 %d（%.3f%%）、不確定 %d（%.2f%%）%n", k[0], st[0], st[2], st[3],
                (1 - (double) st[3] / st[2]) * 100, st[1], (double) st[1] / st[0] * 100);
        }
        errors.forEach(System.out::println);
        int confident = blackStats[2] + greyStats[2];
        int wrong = blackStats[3] + greyStats[3];
        assertThat(1 - (double) wrong / confident).isGreaterThanOrEqualTo(0.999);
        assertThat((double) (blackStats[1] + greyStats[1]) / (blackStats[0] + greyStats[0])).isLessThan(0.03);
        assertThat(greyStats[3]).as("淡灰框判錯").isLessThanOrEqualTo(1);
    }

    @Test
    void oldSheetsWithSolidSquaresStillAlign() {
        Random rnd = new Random(8);
        List<MmRect> boxes = SyntheticScan.formBoxes(10);
        Paper paper = new Paper(16).printForm(QR, boxes, FormFrame.V1);
        for (MmRect b : boxes) {
            paper.mark(b, Mark.CHECK, rnd);
        }
        PageAligner.Result r = PageAligner.align(SyntheticScan.scan(paper, Distortion.scanner(rnd).withUpsideDown(), rnd));
        assertThat(r.aligned()).isTrue();
        assertThat(r.qr()).isPresent();
        try (BoxReader reader = new BoxReader(r.image())) {
            for (MmRect b : boxes) {
                assertThat(reader.box(b).state()).isEqualTo(State.CHECKED);
            }
        }
    }
}
