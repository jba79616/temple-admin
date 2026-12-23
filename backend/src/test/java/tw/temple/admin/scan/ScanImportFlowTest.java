package tw.temple.admin.scan;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.JPEGFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tw.temple.admin.TestcontainersConfiguration;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.HouseholdInput;
import tw.temple.admin.household.HouseholdDtos.MemberInput;
import tw.temple.admin.household.HouseholdService;
import tw.temple.admin.household.Member;
import tw.temple.admin.household.MemberRepository;
import tw.temple.admin.light.LightType;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.order.LightOrderRepository;
import tw.temple.admin.scan.omr.FormFrame;
import tw.temple.admin.scan.omr.MmRect;
import tw.temple.admin.scan.omr.QrPayload;
import tw.temple.admin.scan.omr.SyntheticScan;
import tw.temple.admin.scan.omr.SyntheticScan.Distortion;
import tw.temple.admin.scan.omr.SyntheticScan.Mark;
import tw.temple.admin.scan.omr.SyntheticScan.Paper;
import tw.temple.admin.user.UserRepository;

/**
 * 掃描匯入整個流程（API + 資料庫）：登記快照 → 合成掃描（勾選、歪斜、放反、讀不到 QR、缺頁、重複）→ 上傳 PDF →
 * 草稿與提示 → 手動指定戶 → 確認存檔開單收款（含新成員）→ 已開過單的提示 → 保留天數到期刪檔。
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ScanImportFlowTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired HouseholdService households;
    @Autowired MemberRepository members;
    @Autowired LightTypeRepository lightTypes;
    @Autowired LightOrderRepository orders;
    @Autowired UserRepository users;
    @Autowired ScanStorage storage;
    @Autowired ScanRetention retention;
    @Autowired JdbcTemplate jdbc;

    private MockHttpSession session;
    private List<Long> lamps;

    @BeforeEach
    void login() throws Exception {
        session = (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
        lamps = lightTypes.findAll().stream().filter(t -> t.getCategory().name().equals("GENERAL") && t.isActive())
            .sorted(java.util.Comparator.comparingInt(LightType::getSortOrder)).limit(3).map(LightType::getId).toList();
    }

    private record Form(Household household, List<Member> people, int version, List<List<MmRect>> pageBoxes, List<MmRect> newRowBoxes,
                        List<MmRect> newRowWrite) {
    }

    private static final int ROWS_PER_PAGE = 6;

    /** 建一戶（人數 people），每頁 6 列，最後一頁最後兩列是新成員空白列；登記快照拿回版本 */
    private Form form(String name, int people, int year) throws Exception {
        var admin = users.findByUsername("admin").orElseThrow();
        List<MemberInput> others = new ArrayList<>();
        for (int i = 1; i < people; i++) {
            others.add(new MemberInput(name + i, i % 2 == 0 ? "M" : "F", null, null, null, null, null, null, false, null, null, null));
        }
        Household h = households.create(new HouseholdInput("雲林縣", "元長鄉", "掃描路" + people + "號", null, null, null,
            new MemberInput(name, "M", null, null, null, null, "辛亥", 1, false, 9, "子", null), null, others), admin);
        List<Member> list = members.findByHouseholdIdAndDeletedAtIsNullOrderBySortOrderAscIdAsc(h.getId());
        List<Map<String, Object>> pages = new ArrayList<>();
        List<List<MmRect>> pageBoxes = new ArrayList<>();
        List<MmRect> all = SyntheticScan.formBoxes(ROWS_PER_PAGE);
        int rowsTotal = people + 2;
        int pageCount = (rowsTotal + ROWS_PER_PAGE - 1) / ROWS_PER_PAGE;
        List<MmRect> newBoxes = new ArrayList<>();
        List<MmRect> newWrite = new ArrayList<>();
        for (int p = 0; p < pageCount; p++) {
            List<Map<String, Object>> rows = new ArrayList<>();
            List<MmRect> boxes = new ArrayList<>();
            for (int r = 0; r < ROWS_PER_PAGE; r++) {
                int index = p * ROWS_PER_PAGE + r;
                if (index >= rowsTotal) {
                    break;
                }
                List<Map<String, Object>> rb = new ArrayList<>();
                for (int k = 0; k < 3; k++) {
                    MmRect b = all.get(r * 3 + k);
                    boxes.add(b);
                    rb.add(Map.of("lightTypeId", lamps.get(k), "rect", rect(b)));
                }
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("boxes", rb);
                if (index < people) {
                    row.put("memberId", list.get(index).getId());
                } else {
                    MmRect write = new MmRect(170, all.get(r * 3).y() + 0.5, 25, 6.5);
                    row.put("newSlot", index - people + 1);
                    row.put("write", List.of(rect(write)));
                    row.put("area", rect(new MmRect(5, all.get(r * 3).y() - 1, 150, 10)));
                    newBoxes.addAll(boxes.subList(boxes.size() - 3, boxes.size()));
                    newWrite.add(write);
                }
                rows.add(row);
            }
            long blanks = rows.stream().filter(r -> r.containsKey("newSlot")).count();
            pages.add(blanks > 0 ? Map.of("page", p + 1, "rows", rows, "newRows", blanks) : Map.of("page", p + 1, "rows", rows));
            pageBoxes.add(boxes);
        }
        String body = mapper.writeValueAsString(Map.of("year", year, "layoutVersion", FormFrame.LAYOUT_VERSION,
            "households", List.of(Map.of("householdId", h.getId(), "pages", pages))));
        JsonNode res = json(mvc.perform(post("/api/scan/forms").session(session).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        // 同樣內容再登記一次，版本不變
        JsonNode again = json(mvc.perform(post("/api/scan/forms").session(session).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(again.get(0).get("version").asInt()).isEqualTo(res.get(0).get("version").asInt());
        return new Form(h, list, res.get(0).get("version").asInt(), pageBoxes, newBoxes, newWrite);
    }

    private static Map<String, Object> rect(MmRect r) {
        return Map.of("x", r.x(), "y", r.y(), "w", r.w(), "h", r.h());
    }

    private JsonNode json(String s) {
        return mapper.readTree(s);
    }

    /** 一張掃描頁：marks 依框的順序；qr=false 表示 QR 被塗掉 */
    private static BufferedImage scan(Form f, int year, int page, List<Mark> marks, boolean qr, boolean upsideDown, Random rnd) {
        List<MmRect> boxes = f.pageBoxes().get(page - 1);
        String text = qr ? new QrPayload(year, f.household().getHouseholdNumber(), page, f.pageBoxes().size(), f.version()).text() : null;
        Paper paper = new Paper(12).printForm(text, boxes);
        if (!qr) {
            paper.image().getGraphics().setColor(java.awt.Color.BLACK);
            var g = paper.image().createGraphics();
            g.setColor(java.awt.Color.BLACK);
            g.fillRect((int) ((FormFrame.QR.x() + 1) * 12), (int) ((FormFrame.QR.y() + 1) * 12), 16 * 12, 16 * 12);
            g.dispose();
        }
        for (int i = 0; i < boxes.size(); i++) {
            paper.mark(boxes.get(i), marks.get(i), rnd);
        }
        if (page == f.pageBoxes().size()) {
            paper.scribble(f.newRowWrite().get(0), rnd);
        }
        Distortion d = Distortion.scanner(rnd);
        return SyntheticScan.scan(paper, upsideDown ? d.withUpsideDown() : d, rnd);
    }

    private static byte[] pdf(List<BufferedImage> images) throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (BufferedImage img : images) {
                PDPage page = new PDPage(PDRectangle.A4);
                doc.addPage(page);
                var x = JPEGFactory.createFromImage(doc, img, 0.85f);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    cs.drawImage(x, 0, 0, PDRectangle.A4.getWidth(), PDRectangle.A4.getHeight());
                }
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    private JsonNode upload(byte[] bytes, String name, String type, LocalDate formDate) throws Exception {
        MockMultipartFile file = new MockMultipartFile("files", name, type, bytes);
        return json(mvc.perform(multipart("/api/scan/batches").file(file).param("formDate", formDate.toString()).session(session))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private JsonNode getJson(String url) throws Exception {
        return json(mvc.perform(get(url).session(session)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private long systemCash() throws Exception {
        return getJson("/api/closings/summary").get("systemCash").asLong();
    }

    /** 整戶刪除後：還沒確認的草稿不能存檔、新掃到的單子不比對到這一戶、不能指定；復原後照常。 */
    @Test
    void deletedHouseholdIsNotMatched() throws Exception {
        int year = 2032;
        Random rnd = new Random(7);
        Form f = form("掃刪", 2, year);
        List<Mark> marks = List.of(Mark.CHECK, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY,
            Mark.EMPTY, Mark.EMPTY, Mark.EMPTY);
        byte[] pdf = pdf(List.of(scan(f, year, 1, marks, true, false, rnd)));
        long before = upload(pdf, "刪除前.pdf", "application/pdf", LocalDate.now()).get("id").asLong();
        long draftId = getJson("/api/scan/batches/" + before).get("drafts").get(0).get("id").asLong();
        var admin = users.findByUsername("admin").orElseThrow();
        households.deleteHousehold(f.household().getId(), "測試刪整戶", admin);

        assertThat(getJson("/api/scan/drafts/" + draftId).get("summary").get("warnings").toString()).contains("這一戶已刪除");
        String confirm = mapper.writeValueAsString(Map.of("items", List.of(item(f.people().get(0).getId(), lamps.get(0)))));
        mvc.perform(post("/api/scan/drafts/" + draftId + "/confirm").session(session).contentType(MediaType.APPLICATION_JSON).content(confirm))
            .andExpect(status().isBadRequest());

        long after = upload(pdf, "刪除後.pdf", "application/pdf", LocalDate.now()).get("id").asLong();
        JsonNode detail = getJson("/api/scan/batches/" + after);
        assertThat(detail.get("drafts")).isEmpty();
        assertThat(detail.get("pages").get(0).get("problem").asString()).contains("戶已刪除");
        long pageId = detail.get("pages").get(0).get("id").asLong();
        String assign = "{\"householdId\":" + f.household().getId() + ",\"pageNo\":1}";
        mvc.perform(post("/api/scan/pages/" + pageId + "/assign").session(session).contentType(MediaType.APPLICATION_JSON).content(assign))
            .andExpect(status().isBadRequest());

        households.restoreHousehold(f.household().getId(), admin);
        mvc.perform(post("/api/scan/pages/" + pageId + "/assign").session(session).contentType(MediaType.APPLICATION_JSON).content(assign))
            .andExpect(status().isOk());
        mvc.perform(post("/api/scan/drafts/" + draftId + "/confirm").session(session).contentType(MediaType.APPLICATION_JSON).content(confirm))
            .andExpect(status().isOk());
    }

    @Test
    void wholeBatchFlowFromScansToOrdersAndClosing() throws Exception {
        int year = 2031;
        Random rnd = new Random(42);
        Form a = form("掃甲", 3, year);    // 1 頁：3 人 + 2 空白列
        Form b = form("掃乙", 8, year);    // 2 頁：8 人 + 2 空白列
        Form c = form("掃丙", 2, year);    // 1 頁

        List<Mark> aMarks = List.of(Mark.CHECK, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.CHECK, Mark.EMPTY, Mark.CHECK, Mark.CHECK, Mark.CROSS,
            Mark.CHECK, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY);
        List<Mark> bPage1 = new ArrayList<>();
        for (int i = 0; i < 18; i++) {
            bPage1.add(i % 3 == 0 ? Mark.CHECK : Mark.EMPTY);
        }
        List<Mark> cMarks = List.of(Mark.CHECK, Mark.CHECK, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY, Mark.EMPTY,
            Mark.EMPTY, Mark.EMPTY, Mark.EMPTY);
        List<BufferedImage> pages = List.of(
            scan(a, year, 1, aMarks, true, false, rnd),
            scan(b, year, 1, bPage1, true, true, rnd),       // 放反；b 第 2 頁漏掃
            scan(b, year, 1, bPage1, true, false, rnd),      // 重複掃到
            scan(c, year, 1, cMarks, false, false, rnd));     // 讀不到 QR
        long cashBefore = systemCash();
        JsonNode batch = upload(pdf(pages), "掃描.pdf", "application/pdf", LocalDate.now().minusDays(2));
        assertThat(batch.get("pageCount").asInt()).isEqualTo(4);
        long batchId = batch.get("id").asLong();

        JsonNode detail = getJson("/api/scan/batches/" + batchId);
        assertThat(detail.get("batch").get("status").asString()).isEqualTo("READY");
        JsonNode pagesNode = detail.get("pages");
        assertThat(pagesNode.get(0).get("status").asString()).isEqualTo("OK");
        assertThat(pagesNode.get(1).get("status").asString()).isEqualTo("OK");
        assertThat(pagesNode.get(2).get("status").asString()).isEqualTo("DUPLICATE");
        assertThat(pagesNode.get(3).get("status").asString()).isEqualTo("NO_QR");
        assertThat(detail.get("drafts")).hasSize(2);
        JsonNode draftB = find(detail.get("drafts"), b.household().getHouseholdNumber());
        assertThat(draftB.get("missingPages").get(0).asInt()).isEqualTo(2);
        assertThat(draftB.get("duplicatePages").asInt()).isEqualTo(1);
        assertThat(draftB.get("warnings").toString()).contains("缺第 2 頁").contains("重複掃描");
        assertThat(detail.get("batch").get("problemPages").asInt()).isEqualTo(1);

        // 讀不到 QR 的頁：手動指定是丙戶第 1 頁，用丙戶的快照判讀
        long noQr = pagesNode.get(3).get("id").asLong();
        mvc.perform(post("/api/scan/pages/" + noQr + "/assign").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"householdId\":" + c.household().getId() + ",\"pageNo\":1}"))
            .andExpect(status().isOk());
        detail = getJson("/api/scan/batches/" + batchId);
        assertThat(detail.get("drafts")).hasSize(3);
        JsonNode draftC = getJson("/api/scan/drafts/" + find(detail.get("drafts"), c.household().getHouseholdNumber()).get("id").asLong());
        assertThat(draftC.get("summary").get("manual").asBoolean()).isTrue();
        JsonNode cRows = draftC.get("pages").get(0).get("rows");
        assertThat(cRows.get(0).get("boxes").get(0).get("state").asString()).isEqualTo("CHECKED");
        assertThat(cRows.get(0).get("boxes").get(1).get("state").asString()).isEqualTo("CHECKED");
        assertThat(cRows.get(0).get("boxes").get(2).get("state").asString()).isEqualTo("EMPTY");

        // 甲戶：打叉的是不確定、手寫區有字、單子日期當登記日
        JsonNode draftA = getJson("/api/scan/drafts/" + find(detail.get("drafts"), a.household().getHouseholdNumber()).get("id").asLong());
        JsonNode aRows = draftA.get("pages").get(0).get("rows");
        assertThat(aRows.get(2).get("boxes").get(2).get("state").asString()).isEqualTo("UNCERTAIN");
        assertThat(aRows.get(2).get("boxes").get(2).get("reason").asString()).isEqualTo("cross");
        assertThat(aRows.get(3).get("newSlot").asInt()).isEqualTo(1);
        assertThat(aRows.get(3).get("ink").asBoolean()).isTrue();
        assertThat(aRows.get(4).get("ink").asBoolean()).isFalse();
        assertThat(aRows.get(3).get("boxes").get(0).get("state").asString()).isEqualTo("CHECKED");

        // 確認存檔：甲戶 3 位成員的勾 + 打叉那格人判斷要 + 一位新成員（照手寫打）安光明
        List<Map<String, Object>> items = new ArrayList<>();
        items.add(item(a.people().get(0).getId(), lamps.get(0)));
        items.add(item(a.people().get(1).getId(), lamps.get(1)));
        items.add(item(a.people().get(2).getId(), lamps.get(0)));
        items.add(item(a.people().get(2).getId(), lamps.get(1)));
        items.add(item(a.people().get(2).getId(), lamps.get(2)));
        String confirm = mapper.writeValueAsString(Map.of("items", items, "newMembers", List.of(Map.of("name", "掃甲新", "gender", "F",
            "birthGanzhi", "乙巳", "birthMonth", 3, "birthMonthIsLeap", false, "birthDay", 8, "birthHourBranch", "午",
            "lightTypeIds", List.of(lamps.get(0))))));
        long draftAId = draftA.get("summary").get("id").asLong();
        JsonNode result = json(mvc.perform(post("/api/scan/drafts/" + draftAId + "/confirm").session(session)
                .contentType(MediaType.APPLICATION_JSON).content(confirm))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        int due = result.get("totalDue").asInt();
        assertThat(due).isEqualTo(6 * 300);
        var order = orders.findById(result.get("orderId").asLong()).orElseThrow();
        assertThat(order.getRegisteredOn()).isEqualTo(LocalDate.now().minusDays(2));
        assertThat(order.getYear()).isEqualTo(year);
        assertThat(members.findByHouseholdIdAndDeletedAtIsNullOrderBySortOrderAscIdAsc(a.household().getId())).extracting(Member::getName)
            .contains("掃甲新");
        assertThat(systemCash() - cashBefore).isEqualTo(due);
        // 同一戶不能確認兩次
        mvc.perform(post("/api/scan/drafts/" + draftAId + "/confirm").session(session).contentType(MediaType.APPLICATION_JSON).content(confirm))
            .andExpect(status().isConflict());

        // 同一戶已經開過單，又掃到同一張單：提示已開過單、可能重複掃描，不自動取消
        JsonNode batch2 = upload(pdf(List.of(scan(a, year, 1, aMarks, true, false, rnd))), "再掃一次.pdf", "application/pdf", LocalDate.now());
        JsonNode d2 = getJson("/api/scan/batches/" + batch2.get("id").asLong()).get("drafts").get(0);
        assertThat(d2.get("warnings").toString()).contains("已經開過單").contains("不會自動取消").contains("第 " + batchId + " 批也有掃到");
        mvc.perform(post("/api/scan/drafts/" + d2.get("id").asLong() + "/skip").session(session)).andExpect(status().isOk());

        // 略過的戶沒有開單
        long draftBId = draftB.get("id").asLong();
        mvc.perform(post("/api/scan/drafts/" + draftBId + "/skip").session(session)).andExpect(status().isOk());
        assertThat(getJson("/api/scan/drafts/" + draftBId).get("summary").get("status").asString()).isEqualTo("SKIPPED");
        assertThat(orders.findByHouseholdIdOrderByIdDesc(b.household().getId())).isEmpty();

        // 圖可以看；保留天數到了自動刪，結果與單據留著
        long pageId = pagesNode.get(0).get("id").asLong();
        mvc.perform(get("/api/scan/pages/" + pageId + "/image").session(session)).andExpect(status().isOk());
        Path dir = storage.root().resolve("batches/" + batchId);
        assertThat(Files.exists(dir)).isTrue();
        jdbc.update("update scan_batches set created_at = now() - interval '91 days' where id = ?", batchId);
        assertThat(retention.purge()).isGreaterThanOrEqualTo(1);
        assertThat(Files.exists(dir)).isFalse();
        mvc.perform(get("/api/scan/pages/" + pageId + "/image").session(session)).andExpect(status().isNotFound());
        assertThat(getJson("/api/scan/batches/" + batchId).get("batch").get("filesDeleted").asBoolean()).isTrue();
        assertThat(orders.findById(result.get("orderId").asLong())).isPresent();
    }

    @Test
    void jpgAndPngUploadsAreOnePageEachAndOtherFilesAreRejected() throws Exception {
        int year = 2032;
        Random rnd = new Random(9);
        Form a = form("掃圖", 2, year);
        List<Mark> marks = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            marks.add(i == 0 ? Mark.CHECK : Mark.EMPTY);
        }
        BufferedImage img = scan(a, year, 1, marks, true, false, rnd);
        ByteArrayOutputStream png = new ByteArrayOutputStream();
        javax.imageio.ImageIO.write(img, "png", png);
        JsonNode batch = upload(png.toByteArray(), "photo.png", "image/png", LocalDate.now());
        assertThat(batch.get("pageCount").asInt()).isEqualTo(1);
        JsonNode detail = getJson("/api/scan/batches/" + batch.get("id").asLong());
        assertThat(detail.get("pages").get(0).get("status").asString()).isEqualTo("OK");

        MockMultipartFile text = new MockMultipartFile("files", "a.txt", "text/plain", "hello".getBytes());
        mvc.perform(multipart("/api/scan/batches").file(text).session(session)).andExpect(status().isBadRequest());
    }

    @Test
    void retentionDaysIsASettingBetweenOneAndTenYears() throws Exception {
        mvc.perform(put("/api/configs/scan_retention_days").session(session).contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"0\"}"))
            .andExpect(status().isBadRequest());
        mvc.perform(put("/api/configs/scan_retention_days").session(session).contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"30\"}"))
            .andExpect(status().isOk());
        mvc.perform(put("/api/configs/scan_retention_days").session(session).contentType(MediaType.APPLICATION_JSON).content("{\"value\":\"90\"}"))
            .andExpect(status().isOk());
    }

    @Test
    void snapshotsRejectMembersOfOtherHouseholdsAndWrongLayoutVersions() throws Exception {
        Form a = form("掃驗", 1, 2033);
        Form other = form("掃他", 1, 2033);
        String bad = mapper.writeValueAsString(Map.of("year", 2033, "layoutVersion", FormFrame.LAYOUT_VERSION, "households",
            List.of(Map.of("householdId", a.household().getId(), "pages", List.of(Map.of("page", 1, "rows",
                List.of(Map.of("memberId", other.people().get(0).getId(), "boxes", List.of()))))))));
        mvc.perform(post("/api/scan/forms").session(session).contentType(MediaType.APPLICATION_JSON).content(bad))
            .andExpect(status().isBadRequest());
        String wrongVersion = mapper.writeValueAsString(Map.of("year", 2033, "layoutVersion", 99, "households", List.of()));
        mvc.perform(post("/api/scan/forms").session(session).contentType(MediaType.APPLICATION_JSON).content(wrongVersion))
            .andExpect(status().isBadRequest());
        JsonNode view = getJson("/api/scan/forms/2033/" + a.household().getHouseholdNumber() + "/" + a.version());
        assertThat(view.get("pages").get(0).get("rows").get(0).get("memberId").asLong()).isEqualTo(a.people().get(0).getId());
    }

    /** 八卦轉運斗單：沒有勾選框，每列記寫斗型編號那一格；有寫的列在草稿標出來，跟同一戶的申報單合在同一份草稿 */
    @Test
    void baguaFormPagesJoinTheHouseholdDraftAndFlagWrittenCodes() throws Exception {
        int year = 2034;
        Random rnd = new Random(77);
        Form a = form("掃斗", 2, year);
        List<MmRect> rowsAt = SyntheticScan.formBoxes(2);
        List<Map<String, Object>> rows = new ArrayList<>();
        List<MmRect> codes = new ArrayList<>();
        for (int r = 0; r < 2; r++) {
            MmRect code = new MmRect(6.9, rowsAt.get(r * 3).y() + 0.6, 23.6, 6.1);
            codes.add(code);
            rows.add(Map.of("memberId", a.people().get(r).getId(), "boxes", List.of(), "write", List.of(rect(code)),
                "area", rect(new MmRect(5, code.y() - 1.5, 150, 9))));
        }
        String body = mapper.writeValueAsString(Map.of("year", year, "layoutVersion", FormFrame.LAYOUT_VERSION, "kind", "BAGUA",
            "households", List.of(Map.of("householdId", a.household().getId(), "pages", List.of(Map.of("page", 1, "rows", rows))))));
        int baguaVersion = json(mvc.perform(post("/api/scan/forms").session(session).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get(0).get("version").asInt();
        assertThat(baguaVersion).isNotEqualTo(a.version());
        assertThat(getJson("/api/scan/forms/" + year + "/" + a.household().getHouseholdNumber() + "/" + baguaVersion).get("kind").asString())
            .isEqualTo("BAGUA");

        Paper bagua = new Paper(12).printForm(new QrPayload(year, a.household().getHouseholdNumber(), 1, 1, baguaVersion).text(), List.of());
        bagua.scribble(codes.get(1), rnd);
        List<Mark> marks = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            marks.add(i == 0 ? Mark.CHECK : Mark.EMPTY);
        }
        JsonNode batch = upload(pdf(List.of(scan(a, year, 1, marks, true, false, rnd), SyntheticScan.scan(bagua, Distortion.scanner(rnd), rnd))),
            "兩張單.pdf", "application/pdf", LocalDate.now());
        JsonNode detail = getJson("/api/scan/batches/" + batch.get("id").asLong());
        assertThat(detail.get("drafts")).hasSize(1);
        JsonNode summary = detail.get("drafts").get(0);
        assertThat(summary.get("pages").asInt()).isEqualTo(2);
        assertThat(summary.get("baguaWritten").asInt()).isEqualTo(1);
        assertThat(summary.get("missingPages")).isEmpty();
        assertThat(summary.get("warnings").toString()).doesNotContain("不同次印");
        JsonNode draft = getJson("/api/scan/drafts/" + summary.get("id").asLong());
        assertThat(draft.get("pages").get(0).get("kind").asString()).isEqualTo("GENERAL");
        JsonNode baguaPage = draft.get("pages").get(1);
        assertThat(baguaPage.get("kind").asString()).isEqualTo("BAGUA");
        assertThat(baguaPage.get("rows").get(0).get("ink").asBoolean()).isFalse();
        assertThat(baguaPage.get("rows").get(1).get("ink").asBoolean()).isTrue();
    }

    private static Map<String, Object> item(Long memberId, Long lightTypeId) {
        return Map.of("memberId", memberId, "lightTypeId", lightTypeId, "action", "ADD");
    }

    private static JsonNode find(JsonNode drafts, int householdNumber) {
        for (JsonNode d : drafts) {
            if (d.get("householdNumber").asInt() == householdNumber) {
                return d;
            }
        }
        throw new AssertionError("沒有戶號 " + householdNumber);
    }
}
