package tw.temple.admin.scan;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.CookieManager;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.JPEGFactory;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tw.temple.admin.scan.omr.BoxReader;
import tw.temple.admin.scan.omr.MmRect;
import tw.temple.admin.scan.omr.PageAligner;
import tw.temple.admin.scan.omr.QrPayload;
import tw.temple.admin.scan.omr.SyntheticScan;
import tw.temple.admin.scan.omr.SyntheticScan.Distortion;
import tw.temple.admin.scan.omr.SyntheticScan.Mark;
import tw.temple.admin.scan.omr.SyntheticScan.Paper;

/**
 * 對一套跑著的伺服器（臨時測試環境，不是正式機）做準確度整合測試：
 * 伺服器印出可掃描版申報單 PDF → 程式在每個框畫記號、新成員列寫字 → 模擬掃描（歪斜、縮放、模糊、雜訊、放反、JPEG）
 * → 加上缺頁、重複、讀不到 QR → 整批上傳 → 跟正確答案比。
 *
 * <p>只有設了 SCAN_E2E_URL 才跑（例如 http://temple-scan-backend:8080），平常 ./mvnw test 會略過。
 * SCAN_E2E_FORM 是列印頁路徑（預設 /print/application-form?scope=LIT&amp;year=2026&amp;scannable=1），SCAN_E2E_OUT 存結果 JSON 與樣張。
 */
@EnabledIfEnvironmentVariable(named = "SCAN_E2E_URL", matches = ".+")
class ScanServerAccuracyTest {

    private final String base = System.getenv("SCAN_E2E_URL");
    private final HttpClient http = HttpClient.newBuilder().cookieHandler(new CookieManager()).build();
    private final ObjectMapper json = JsonMapper.builder().build();

    private record Truth(int household, int page, int row, int box, Mark mark) {
    }

    @Test
    void serverPrintedFormsSurviveSimulatedScanning() throws Exception {
        String form = System.getenv().getOrDefault("SCAN_E2E_FORM", "/print/application-form?scope=LIT&year=2026&scannable=1");
        Path out = Path.of(System.getenv().getOrDefault("SCAN_E2E_OUT", "target/scan-e2e"));
        Files.createDirectories(out);
        post("/api/auth/login", "{\"username\":\"admin\",\"password\":\"admin123\"}");
        byte[] printed = get("/api/print/pdf?path=" + URLEncoder.encode(form, StandardCharsets.UTF_8));
        Files.write(out.resolve("printed.pdf"), printed);

        Random rnd = new Random(Long.parseLong(System.getenv().getOrDefault("SCAN_E2E_SEED", "116")));
        // SCAN_E2E_HARSH=1：掃描品質差一點（更模糊、更多雜訊、150 dpi）
        boolean harsh = "1".equals(System.getenv("SCAN_E2E_HARSH"));
        double ppm = 300 / 25.4;
        List<byte[]> scans = new ArrayList<>();
        Integer skippedHousehold = null;
        Integer noQrHousehold = null;
        Long noQrHouseholdId = null;
        int noQrPage = 0;
        Map<String, Truth> truth = new HashMap<>();
        Map<Integer, String> expectStatus = new LinkedHashMap<>();
        Map<String, JsonNode> snapshots = new HashMap<>();
        int newRowsWritten = 0;
        int pages;
        try (PDDocument doc = Loader.loadPDF(printed)) {
            pages = doc.getNumberOfPages();
            PDFRenderer renderer = new PDFRenderer(doc);
            for (int i = 0; i < pages; i++) {
                BufferedImage clean = renderer.renderImageWithDPI(i, 300, ImageType.GRAY);
                QrPayload qr = PageAligner.align(clean).qr().orElseThrow(() -> new AssertionError("印出來的單讀不到 QR"));
                String snapKey = qr.year() + "/" + qr.householdNumber() + "/" + qr.version();
                JsonNode snap = snapshots.computeIfAbsent(snapKey, k -> getJson("/api/scan/forms/" + k));
                JsonNode rows = snap.get("pages").get(qr.page() - 1).get("rows");
                if (skippedHousehold == null && qr.pages() >= 2 && qr.page() == 2) {
                    // 漏掃：第一個有兩頁以上的戶，第 2 頁不放進去
                    skippedHousehold = qr.householdNumber();
                    continue;
                }
                Paper paper = new Paper(clean, ppm);
                for (int r = 0; r < rows.size(); r++) {
                    JsonNode row = rows.get(r);
                    for (int b = 0; b < row.get("boxes").size(); b++) {
                        // 新成員空白列（淡灰細框）跟成員列用一樣的記號比例，才比得出淡灰框會不會比較不準
                        Mark m = SyntheticScan.randomMark(rnd);
                        paper.mark(rect(row.get("boxes").get(b).get("rect")), m, rnd);
                        truth.put(qr.householdNumber() + "/" + qr.page() + "/" + r + "/" + b, new Truth(qr.householdNumber(), qr.page(), r, b, m));
                    }
                    if (!row.get("newSlot").isNull() && row.get("newSlot").asInt() == 1 && rnd.nextDouble() < 0.15) {
                        paper.scribble(rect(row.get("write").get(0)), rnd);
                        newRowsWritten++;
                    }
                }
                boolean noQr = i == 7;
                if (noQr) {
                    noQrHousehold = qr.householdNumber();
                    noQrHouseholdId = snap.get("householdId").asLong();
                    noQrPage = qr.page();
                    var g = paper.image().createGraphics();
                    g.setColor(Color.BLACK);
                    g.fillRect((int) (184 * ppm), (int) (20 * ppm), (int) (17 * ppm), (int) (17 * ppm));
                    g.dispose();
                }
                Distortion d = Distortion.scanner(rnd);
                if (harsh) {
                    d = new Distortion(d.angleDeg(), d.scale(), d.dx(), d.dy(), 0, d.blur() + 0.5, d.noise() + 5, false, false, 150, 0.7f);
                }
                if (i % 9 == 4) {
                    d = d.withUpsideDown();
                }
                // 自動進紙掃描器掃 216mm 寬（Letter／A4 共用），A4 左右各多約 3mm
                BufferedImage scan = SyntheticScan.scan(paper, d, rnd, 6);
                scans.add(jpeg(scan));
                expectStatus.put(scans.size(), noQr ? "NO_QR" : "OK");
                if (i == 0) {
                    // 同一張掃兩次
                    scans.add(jpeg(SyntheticScan.scan(paper, Distortion.scanner(rnd), rnd, 6)));
                    expectStatus.put(scans.size(), "DUPLICATE");
                }
                if (i < 3) {
                    javax.imageio.ImageIO.write(scan, "png", out.resolve("sample-" + (i + 1) + ".png").toFile());
                }
            }
        }
        byte[] upload = pdf(scans);
        Files.write(out.resolve("scanned.pdf"), upload);
        long t0 = System.currentTimeMillis();
        JsonNode batch = json.readTree(multipart("/api/scan/batches", "scanned.pdf", upload, "2026-12-16"));
        long id = batch.get("id").asLong();
        JsonNode detail;
        do {
            Thread.sleep(1000);
            detail = getJson("/api/scan/batches/" + id);
        } while ("PROCESSING".equals(detail.get("batch").get("status").asString()));
        long seconds = (System.currentTimeMillis() - t0) / 1000;

        int confident = 0;
        int wrong = 0;
        int uncertain = 0;
        int total = 0;
        int intendedUncertain = 0;
        int greyTotal = 0;
        int greyConfident = 0;
        int greyWrong = 0;
        int greyUncertain = 0;
        int inkFound = 0;
        Map<String, Integer> byMark = new LinkedHashMap<>();
        List<String> errors = new ArrayList<>();
        for (JsonNode p : detail.get("pages")) {
            assertThat(p.get("status").asString()).as("第 %d 張", p.get("pageIndex").asInt()).isEqualTo(expectStatus.get(p.get("pageIndex").asInt()));
            if ("NO_QR".equals(p.get("status").asString())) {
                // 讀不到 QR：照紙上的戶號手動指定，再一起算準確度
                post("/api/scan/pages/" + p.get("id").asLong() + "/assign", "{\"householdId\":" + noQrHouseholdId + ",\"pageNo\":" + noQrPage + "}");
            }
        }
        detail = getJson("/api/scan/batches/" + id);
        for (JsonNode d : detail.get("drafts")) {
            if (skippedHousehold != null && d.get("householdNumber").asInt() == skippedHousehold) {
                assertThat(d.get("missingPages").get(0).asInt()).isEqualTo(2);
            }
        }
        int duplicates = 0;
        for (JsonNode d : detail.get("drafts")) {
            duplicates += d.get("duplicatePages").asInt();
        }
        assertThat(duplicates).isEqualTo(1);
        for (JsonNode d : detail.get("drafts")) {
            JsonNode draft = getJson("/api/scan/drafts/" + d.get("id").asLong());
            int household = d.get("householdNumber").asInt();
            for (JsonNode page : draft.get("pages")) {
                if (page.get("duplicate").asBoolean()) {
                    continue;
                }
                JsonNode rows = page.get("rows");
                for (int r = 0; r < rows.size(); r++) {
                    JsonNode row = rows.get(r);
                    if (Boolean.TRUE.equals(row.get("ink").isNull() ? null : row.get("ink").asBoolean())) {
                        inkFound++;
                    }
                    for (int b = 0; b < row.get("boxes").size(); b++) {
                        Truth t = truth.get(household + "/" + page.get("pageNo").asInt() + "/" + r + "/" + b);
                        if (t == null) {
                            continue;
                        }
                        String state = row.get("boxes").get(b).get("state").asString();
                        if (!row.get("newSlot").isNull()) {
                            greyTotal++;
                            if ("UNCERTAIN".equals(state)) {
                                greyUncertain++;
                            } else {
                                greyConfident++;
                                greyWrong += state.equals(t.mark().truth().name()) ? 0 : 1;
                            }
                        }
                        total++;
                        byMark.merge(t.mark() + "→" + state, 1, Integer::sum);
                        if (t.mark().truth() == BoxReader.State.UNCERTAIN) {
                            intendedUncertain++;
                        }
                        if ("UNCERTAIN".equals(state)) {
                            uncertain++;
                            continue;
                        }
                        confident++;
                        if (!state.equals(t.mark().truth().name())) {
                            wrong++;
                            errors.add(household + " 第" + t.page() + "頁 第" + (r + 1) + "列 第" + (b + 1) + "框 " + t.mark() + " → " + state);
                        }
                    }
                }
            }
        }
        double accuracy = 1 - (double) wrong / confident;
        double uncertainRate = (double) uncertain / total;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("printedPages", pages);
        result.put("uploadedPages", scans.size());
        result.put("households", detail.get("drafts").size());
        result.put("recognizeSeconds", seconds);
        result.put("boxes", total);
        result.put("confident", confident);
        result.put("wrong", wrong);
        result.put("confidentAccuracy", accuracy);
        result.put("uncertain", uncertain);
        result.put("uncertainRate", uncertainRate);
        result.put("intendedUncertainMarks", intendedUncertain);
        result.put("greyBoxes", greyTotal);
        result.put("greyConfident", greyConfident);
        result.put("greyWrong", greyWrong);
        result.put("greyAccuracy", greyConfident == 0 ? 0 : 1 - (double) greyWrong / greyConfident);
        result.put("greyUncertainRate", greyTotal == 0 ? 0 : (double) greyUncertain / greyTotal);
        result.put("newRowsWritten", newRowsWritten);
        result.put("newRowsWithInkFound", inkFound);
        result.put("markToState", byMark);
        result.put("errors", errors);
        result.put("batchId", id);
        result.put("skippedHousehold", skippedHousehold);
        result.put("noQrHousehold", noQrHousehold);
        Files.writeString(out.resolve("result.json"), json.writerWithDefaultPrettyPrinter().writeValueAsString(result));
        System.out.println("SCAN-E2E " + json.writeValueAsString(result));
        // 一般掃描照 ANALYSIS 的標準 99.9%；品質差（150 dpi、很糊）是壓力測試，錯的幾乎都是淡到看不見的鉛筆勾，標準放到 99.8%
        assertThat(accuracy).isGreaterThanOrEqualTo(harsh ? 0.998 : 0.999);
        assertThat(uncertainRate).isLessThan(0.03);
        assertThat(inkFound).isEqualTo(newRowsWritten);
    }

    private static MmRect rect(JsonNode r) {
        return new MmRect(r.get("x").asDouble(), r.get("y").asDouble(), r.get("w").asDouble(), r.get("h").asDouble());
    }

    private static byte[] jpeg(BufferedImage img) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        javax.imageio.ImageIO.write(img, "jpg", out);
        return out.toByteArray();
    }

    private static byte[] pdf(List<byte[]> jpegs) throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (byte[] bytes : jpegs) {
                var x = JPEGFactory.createFromByteArray(doc, bytes);
                PDPage page = new PDPage(x.getWidth() > x.getHeight() ? new PDRectangle(PDRectangle.A4.getHeight(), PDRectangle.A4.getWidth()) : PDRectangle.A4);
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    cs.drawImage(x, 0, 0, page.getMediaBox().getWidth(), page.getMediaBox().getHeight());
                }
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    private byte[] get(String path) throws Exception {
        HttpResponse<byte[]> r = http.send(HttpRequest.newBuilder(URI.create(base + path)).GET().build(), HttpResponse.BodyHandlers.ofByteArray());
        assertThat(r.statusCode()).as(path + " " + new String(r.body(), StandardCharsets.UTF_8)).isEqualTo(200);
        return r.body();
    }

    private JsonNode getJson(String path) {
        try {
            return json.readTree(get(path));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private void post(String path, String body) throws Exception {
        HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(base + path)).header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    private String multipart(String path, String name, byte[] file, String formDate) throws Exception {
        String boundary = "----scan" + UUID.randomUUID();
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"formDate\"\r\n\r\n" + formDate + "\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"files\"; filename=\"" + name
            + "\"\r\nContent-Type: application/pdf\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(file);
        body.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(base + path))
            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
            .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray())).build(), HttpResponse.BodyHandlers.ofString());
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return r.body();
    }
}
