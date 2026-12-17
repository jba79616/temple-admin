package tw.temple.admin.chant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tw.temple.admin.TestcontainersConfiguration;
import tw.temple.admin.audit.AuditLog;
import tw.temple.admin.audit.AuditLogRepository;
import tw.temple.admin.light.LightTypeRepository;
import tw.temple.admin.user.Role;
import tw.temple.admin.user.UserRepository;
import tw.temple.admin.user.UserService;

/**
 * 頌經錄音的整合測試：真的跑 ffmpeg（合成音，不用真的錄音）、真的 PostgreSQL（Testcontainers）。
 * 每個測試用不同的年度，彼此不干擾。
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ChantAudioTest {

    private static final double TARGET = -16.0;

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired LightTypeRepository lightTypes;
    @Autowired UserService userService;
    @Autowired UserRepository users;
    @Autowired AuditLogRepository auditLogs;
    @Autowired AudioStorage storage;

    @TempDir static Path tones;
    private MockHttpSession admin;
    private String guangming;

    @BeforeAll
    static void ffmpegIsInstalled() {
        Synth.requireFfmpeg();
    }

    @BeforeEach
    void login() throws Exception {
        admin = login("admin", "admin123");
        guangming = String.valueOf(lightTypes.findByName("光明燈").orElseThrow().getId());
    }

    @Test
    void autoOrderUsesRecordingTimeThenFileNumbersAndDuplicatesAreRefused() throws Exception {
        int year = 2101;
        Path zoom10 = Synth.tone(tones, "ZOOM0010.WAV", 300, 2, 0.3);
        Path zoom2 = Synth.tone(tones, "ZOOM0002.WAV", 310, 2, 0.3);
        Path bwf = Synth.tone(tones, "b.wav", 320, 2, 0.3, "-write_bext", "1", "-metadata", "origination_date=2025-01-10",
            "-metadata", "origination_time=10:05:00");
        Path phone = Synth.tone(tones, "a.m4a", 330, 2, 0.3, "-c:a", "aac", "-metadata", "creation_time=2025-01-10T01:30:00Z");

        for (Path f : List.of(zoom10, bwf, zoom2, phone)) {
            upload(admin, year, guangming, f).andExpect(status().isOk());
        }
        JsonNode slot = slot(year, guangming);
        assertThat(names(slot)).containsExactly("a.m4a", "b.wav", "ZOOM0002.WAV", "ZOOM0010.WAV");
        assertThat(instant(slot.path("segments").get(0).path("asset").path("recordedAt"))).isEqualTo(Instant.parse("2025-01-10T01:30:00Z"));
        assertThat(instant(slot.path("segments").get(1).path("asset").path("recordedAt"))).isEqualTo(Instant.parse("2025-01-10T02:05:00Z"));

        JsonNode again = json(upload(admin, year, guangming, zoom2).andExpect(status().isOk()));
        assertThat(again.path("duplicate").asBoolean()).isTrue();
        assertThat(again.path("notice").asString()).contains("已經上傳過");
        assertThat(slot(year, guangming).path("segments")).hasSize(4);

        // ↑↓ 之後是手動順序，新上傳的接在最後；按「自動排序」回到錄音時間順序
        List<Long> ids = ids(slot);
        List<Long> swapped = List.of(ids.get(1), ids.get(0), ids.get(2), ids.get(3));
        JsonNode reordered = json(mvc.perform(put("/api/chant/years/{y}/slots/{s}/order", year, guangming).session(admin)
            .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("version", slot.path("version").asInt(),
                "segmentIds", swapped)))).andExpect(status().isOk()));
        assertThat(names(reordered)).containsExactly("b.wav", "a.m4a", "ZOOM0002.WAV", "ZOOM0010.WAV");
        upload(admin, year, guangming, Synth.tone(tones, "ZOOM0001.WAV", 340, 2, 0.3)).andExpect(status().isOk());
        JsonNode manual = slot(year, guangming);
        assertThat(names(manual)).containsExactly("b.wav", "a.m4a", "ZOOM0002.WAV", "ZOOM0010.WAV", "ZOOM0001.WAV");

        // 拿舊的 version 排序：409
        mvc.perform(put("/api/chant/years/{y}/slots/{s}/order", year, guangming).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content(mapper.writeValueAsString(Map.of("version", slot.path("version").asInt(), "segmentIds", ids(manual)))))
            .andExpect(status().isConflict());
        JsonNode auto = json(mvc.perform(post("/api/chant/years/{y}/slots/{s}/auto-order", year, guangming).session(admin)
            .contentType(MediaType.APPLICATION_JSON).content("{\"version\":" + manual.path("version").asInt() + "}")).andExpect(status().isOk()));
        assertThat(names(auto)).containsExactly("a.m4a", "b.wav", "ZOOM0001.WAV", "ZOOM0002.WAV", "ZOOM0010.WAV");
    }

    @Test
    void notAudioIsRejectedAndNothingIsKept() throws Exception {
        int year = 2102;
        Path text = Files.writeString(tones.resolve("名單.txt"), "這不是聲音");
        upload(admin, year, guangming, text).andExpect(status().isBadRequest());
        assertThat(slot(year, guangming).path("segments")).isEmpty();
    }

    @Test
    void exportNormalizesEverySegmentIntroAndOutroToTheTargetLoudnessWithGaps() throws Exception {
        int year = 2103;
        fresh(year, "GAP");
        uploadPart(year, "intro", Synth.tone(tones, "intro-2103.wav", 500, 4, 0.5));
        uploadPart(year, "outro", Synth.tone(tones, "outro-2103.wav", 520, 4, 0.5));
        // 三段音量差很多（約 -45、-20、-33 LUFS）
        upload(admin, year, guangming, Synth.tone(tones, "1-quiet.wav", 220, 8, 0.02)).andExpect(status().isOk());
        upload(admin, year, guangming, Synth.tone(tones, "2-loud.wav", 260, 8, 0.6)).andExpect(status().isOk());
        upload(admin, year, guangming, Synth.tone(tones, "3-mid.wav", 240, 8, 0.12)).andExpect(status().isOk());
        assertThat(Synth.lufs(tones.resolve("1-quiet.wav")) - Synth.lufs(tones.resolve("2-loud.wav"))).isLessThan(-20);

        JsonNode slot = slot(year, guangming);
        assertThat(slot.path("joinMode").asString()).isEqualTo("GAP");
        assertThat(slot.path("gapMs").asInt()).isEqualTo(2000);
        assertThat(slot.path("fadeMs").asInt()).isEqualTo(500);
        assertThat(slot.path("totalMs").asLong()).isEqualTo(4_000 + 8_000 * 3 + 4_000 + 2_000 * 4);

        JsonNode job = finished(startExport(admin, year, List.of(guangming), false));
        Path mp3 = download(job, 0, "mp3");
        int number = slot.path("number").asInt();
        assertThat(job.path("files").get(0).path("name").asString()).isEqualTo(String.format("%02d_光明燈_民國%d年.mp3", number, year - 1911));
        assertThat(Synth.seconds(mp3)).isCloseTo(40.0, within(0.15));
        assertThat(Synth.tag(mp3, "title")).isEqualTo("光明燈 頌經 民國" + (year - 1911) + "年");
        assertThat(Synth.tag(mp3, "album")).isEqualTo("祈安錄頌經 民國" + (year - 1911) + "年");
        assertThat(Synth.tag(mp3, "track")).isEqualTo(String.valueOf(number));

        // 每一截（避開頭尾 0.5 秒淡入淡出）都在 -16 ±1 LU
        double[][] windows = {{0.6, 2.8}, {6.6, 6.8}, {16.6, 6.8}, {26.6, 6.8}, {36.6, 2.8}};
        for (double[] w : windows) {
            assertThat(Synth.lufs(mp3, w[0], w[1])).as("第 %.1f 秒起", w[0]).isCloseTo(TARGET, within(1.0));
        }
        // 段間 2 秒是靜音
        assertThat(Synth.lufs(mp3, 4.2, 1.6)).isLessThan(-60);
        assertThat(Synth.lufs(mp3)).isCloseTo(TARGET, within(1.0));
    }

    @Test
    void crossfadeOverlapsEverySeamAndEditsShortenTheSegment() throws Exception {
        int year = 2104;
        fresh(year, "GAP");
        for (int i = 1; i <= 3; i++) {
            upload(admin, year, guangming, Synth.tone(tones, "x" + i + ".wav", 200 + 40 * i, 8, 0.1 * i)).andExpect(status().isOk());
        }
        JsonNode slot = slot(year, guangming);
        slot = json(mvc.perform(put("/api/chant/years/{y}/slots/{s}/settings", year, guangming).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content(mapper.writeValueAsString(Map.of("version", slot.path("version").asInt(), "joinMode", "CROSSFADE", "gapMs", 2000,
                "fadeMs", 500, "crossfadeMs", 1500)))).andExpect(status().isOk()));
        assertThat(slot.path("totalMs").asLong()).isEqualTo(24_000 - 1_500 * 2);

        // 第 2 段：剪頭 0.5 秒、刪掉 2～4 秒 → 剩 5.5 秒
        long second = ids(slot).get(1);
        JsonNode edited = json(mvc.perform(put("/api/chant/segments/{id}/edit", second).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content(mapper.writeValueAsString(Map.of("version", slot.path("version").asInt(), "edit",
                Map.of("trimStartMs", 500, "cuts", List.of(Map.of("startMs", 2_000, "endMs", 4_000))))))).andExpect(status().isOk()));
        JsonNode seg = edited.path("segments").get(1);
        assertThat(seg.path("editedMs").asLong()).isEqualTo(5_500);
        assertThat(seg.path("joinPointsMs").get(0).asLong()).isEqualTo(1_500);
        assertThat(edited.path("totalMs").asLong()).isEqualTo(8_000 + 5_500 + 8_000 - 1_500 * 2);

        // 聽刪除點前後各 1 秒：剪過的 2 秒
        byte[] clip = mvc.perform(post("/api/chant/segments/{id}/clip", second).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"atMs\":1500,\"beforeMs\":1000,\"afterMs\":1000}")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsByteArray();
        Path clipFile = Files.write(tones.resolve("clip.mp3"), clip);
        assertThat(Synth.seconds(clipFile)).isCloseTo(2.0, within(0.1));

        // 還沒存的清單也能聽：第 3 段刪掉 1～7 秒，刪除點（剪完第 1 秒）前後各 1 秒
        long third = ids(slot).get(2);
        byte[] unsaved = mvc.perform(post("/api/chant/segments/{id}/clip", third).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"edit\":{\"cuts\":[{\"startMs\":1000,\"endMs\":7000}]},\"atMs\":1000,\"beforeMs\":1000,\"afterMs\":1000}"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertThat(Synth.seconds(Files.write(tones.resolve("unsaved.mp3"), unsaved))).isCloseTo(2.0, within(0.1));

        JsonNode job = finished(startExport(admin, year, List.of(guangming), false));
        Path mp3 = download(job, 0, "mp3");
        assertThat(Synth.seconds(mp3)).isCloseTo(18.5, within(0.15));

        // 清空剪輯清單就回到原始錄音
        JsonNode reset = json(mvc.perform(put("/api/chant/segments/{id}/edit", second).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content(mapper.writeValueAsString(Map.of("version", edited.path("version").asInt(), "edit", Map.of())))).andExpect(status().isOk()));
        assertThat(reset.path("segments").get(1).path("editedMs").asLong()).isEqualTo(8_000);
        assertThat(reset.path("totalMs").asLong()).isEqualTo(21_000);
    }

    @Test
    void exportingAllLampsZipsOneMp3PerLampNumberedInLampOrder() throws Exception {
        int year = 2105;
        String wenchang = String.valueOf(lightTypes.findByName("文昌燈").orElseThrow().getId());
        upload(admin, year, wenchang, Synth.tone(tones, "w-2105.wav", 300, 3, 0.2)).andExpect(status().isOk());
        upload(admin, year, guangming, Synth.tone(tones, "g-2105.wav", 330, 3, 0.2)).andExpect(status().isOk());
        upload(admin, year, Slot.BAGUA_KEY, Synth.tone(tones, "b-2105.wav", 360, 3, 0.2)).andExpect(status().isOk());
        JsonNode view = json(mvc.perform(get("/api/chant/years/{y}", year).session(admin)).andExpect(status().isOk()));
        List<String> expected = new ArrayList<>();
        for (JsonNode s : view.path("slots")) {
            if (!s.path("segments").isEmpty()) {
                expected.add(String.format("祈安錄頌經_民國%d年/%02d_%s_民國%d年.mp3", year - 1911, s.path("number").asInt(), s.path("name").asString(),
                    year - 1911));
            }
        }
        assertThat(view.path("slots").get(view.path("slots").size() - 1).path("name").asString()).isEqualTo("八卦轉運斗");
        assertThat(expected).hasSize(3);

        JsonNode job = finished(startExport(admin, year, null, false));
        assertThat(job.path("files").get(0).path("name").asString()).isEqualTo("祈安錄頌經_民國" + (year - 1911) + "年.zip");
        Path zip = download(job, 0, "zip");
        List<String> entries = new ArrayList<>();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(Files.readAllBytes(zip)), StandardCharsets.UTF_8)) {
            ZipEntry e;
            while ((e = in.getNextEntry()) != null) {
                entries.add(e.getName());
            }
        }
        assertThat(entries).containsExactlyElementsOf(expected);

        JsonNode numeric = finished(startExport(admin, year, null, true));
        List<String> names = new ArrayList<>();
        numeric.path("files").forEach(f -> names.add(f.path("name").asString()));
        assertThat(names.subList(1, names.size())).allMatch(n -> n.matches("\\d{3}\\.mp3"));
        assertThat(names.subList(1, names.size())).isSorted();
    }

    @Test
    void seamPreviewPlaysFiveSecondsEachSideOfEverySeam() throws Exception {
        int year = 2106;
        fresh(year, "GAP");
        uploadPart(year, "intro", Synth.tone(tones, "intro-2106.wav", 500, 6, 0.5));
        upload(admin, year, guangming, Synth.tone(tones, "s1-2106.wav", 300, 12, 0.2)).andExpect(status().isOk());
        upload(admin, year, guangming, Synth.tone(tones, "s2-2106.wav", 330, 12, 0.05)).andExpect(status().isOk());
        JsonNode job = finished(json(mvc.perform(post("/api/chant/seams").session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"year\":" + year + ",\"slot\":\"" + guangming + "\"}")).andExpect(status().isOk())));
        JsonNode file = job.path("files").get(0);
        assertThat(file.path("marks")).hasSize(2);
        assertThat(file.path("marks").get(0).path("label").asString()).startsWith("片頭");
        Path mp3 = download(job, 0, "mp3");
        // 兩個接縫：各 5＋2＋5 秒，中間空 1.5 秒
        assertThat(Synth.seconds(mp3)).isCloseTo(25.5, within(0.15));
        assertThat(file.path("marks").get(0).path("atMs").asLong()).isEqualTo(6_000);
        assertThat(file.path("marks").get(1).path("atMs").asLong()).isEqualTo(19_500);
    }

    @Test
    void introOutroAndJoinCarryIntoANewYearFromTheLampTemplate() throws Exception {
        String taisui = String.valueOf(lightTypes.findByName("太歲燈").orElseThrow().getId());
        JsonNode before = slot(2108, taisui);
        JsonNode set = json(mvc.perform(put("/api/chant/years/{y}/slots/{s}/settings", 2108, taisui).session(admin)
            .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("version", before.path("version").asInt(),
                "joinMode", "CROSSFADE", "gapMs", 3000, "fadeMs", 300, "crossfadeMs", 2000)))).andExpect(status().isOk()));
        mvc.perform(put("/api/chant/years/{y}/slots/{s}/intro", 2108, taisui).session(admin).param("filename", "開經偈.wav")
            .contentType(MediaType.APPLICATION_OCTET_STREAM).content(Files.readAllBytes(Synth.tone(tones, "開經偈.wav", 440, 3, 0.3))))
            .andExpect(status().isOk());
        assertThat(set.path("programId").isNull()).isFalse();

        // 下一年還沒動過：畫面先顯示樣板；第一次上傳時正式帶入
        JsonNode next = slot(2109, taisui);
        assertThat(next.path("programId").isNull()).isTrue();
        assertThat(next.path("intro").path("filename").asString()).isEqualTo("開經偈.wav");
        assertThat(next.path("joinMode").asString()).isEqualTo("CROSSFADE");
        JsonNode created = json(upload(admin, 2109, taisui, Synth.tone(tones, "t-2109.wav", 300, 3, 0.2)).andExpect(status().isOk())).path("slot");
        assertThat(created.path("intro").path("filename").asString()).isEqualTo("開經偈.wav");
        assertThat(created.path("crossfadeMs").asInt()).isEqualTo(2000);
        assertThat(created.path("gapMs").asInt()).isEqualTo(3000);
    }

    @Test
    void staffCanUploadReorderAndExportButOnlyAdminDeletesOriginalsAndEverythingIsAudited() throws Exception {
        int year = 2107;
        if (users.findByUsername("staff-chant").isEmpty()) {
            userService.create("staff-chant", "staff123", "志工頌經", Role.STAFF);
        }
        MockHttpSession staff = login("staff-chant", "staff123");
        mvc.perform(get("/api/chant/years/{y}", year)).andExpect(status().isUnauthorized());

        upload(staff, year, guangming, Synth.tone(tones, "p1-2107.wav", 300, 2, 0.2)).andExpect(status().isOk());
        JsonNode slot = json(upload(staff, year, guangming, Synth.tone(tones, "p2-2107.wav", 310, 2, 0.2)).andExpect(status().isOk())).path("slot");
        List<Long> ids = ids(slot);
        slot = json(mvc.perform(put("/api/chant/years/{y}/slots/{s}/order", year, guangming).session(staff).contentType(MediaType.APPLICATION_JSON)
            .content(mapper.writeValueAsString(Map.of("version", slot.path("version").asInt(), "segmentIds", ids.reversed()))))
            .andExpect(status().isOk()));
        finished(startExport(staff, year, List.of(guangming), false));

        long victim = ids.getFirst();
        mvc.perform(delete("/api/chant/segments/{id}", victim).session(staff).param("version", slot.path("version").asString()))
            .andExpect(status().isForbidden());
        JsonNode asset = slot.path("segments").get(1).path("asset");
        Path original = storage.root().resolve("originals/" + year);
        assertThat(Files.list(original).count()).isEqualTo(2);

        JsonNode after = json(mvc.perform(delete("/api/chant/segments/{id}", victim).session(admin).param("version", slot.path("version").asString()))
            .andExpect(status().isOk()));
        assertThat(after.path("segments")).hasSize(1);
        assertThat(after.path("segments").get(0).path("position").asInt()).isEqualTo(1);
        assertThat(asset.path("id").asLong()).isNotZero();
        assertThat(Files.list(original).count()).isEqualTo(1);

        List<AuditLog> segmentLogs = auditLogs.findByTableNameOrderByIdDesc("chant_segments", PageRequest.of(0, 50)).stream()
            .filter(l -> l.getRowId().equals(victim)).toList();
        assertThat(segmentLogs).extracting(AuditLog::getAction).containsExactly("DELETE", "INSERT");
        assertThat(auditLogs.findByTableNameOrderByIdDesc("chant_programs", PageRequest.of(0, 5))).isNotEmpty();
        assertThat(auditLogs.findByTableNameOrderByIdDesc("chant_jobs", PageRequest.of(0, 5))).isNotEmpty();
        assertThat(auditLogs.findByTableNameOrderByIdDesc("audio_assets", PageRequest.of(0, 5))).isNotEmpty();
    }

    // ---- helpers ----

    /** 樣板是每種燈共用的（會帶到別的年度），測試先把這一年設回指定接法、拿掉片頭片尾。 */
    private void fresh(int year, String mode) throws Exception {
        JsonNode slot = slot(year, guangming);
        slot = json(mvc.perform(put("/api/chant/years/{y}/slots/{s}/settings", year, guangming).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content(mapper.writeValueAsString(Map.of("version", slot.path("version").asInt(), "joinMode", mode, "gapMs", 2000, "fadeMs", 500,
                "crossfadeMs", 1500)))).andExpect(status().isOk()));
        for (String part : List.of("intro", "outro")) {
            slot = json(mvc.perform(delete("/api/chant/years/{y}/slots/{s}/" + part, year, guangming).session(admin)
                .param("version", slot.path("version").asString())).andExpect(status().isOk()));
        }
    }

    private static Instant instant(JsonNode value) {
        return java.time.OffsetDateTime.parse(value.asString()).toInstant();
    }

    private MockHttpSession login(String user, String password) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + user + "\",\"password\":\"" + password + "\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
    }

    private ResultActions upload(MockHttpSession session, int year, String slot, Path file) throws Exception {
        return mvc.perform(put("/api/chant/years/{y}/slots/{s}/recordings", year, slot).session(session)
            .param("filename", file.getFileName().toString())
            .param("lastModified", String.valueOf(Files.getLastModifiedTime(file).toMillis()))
            .contentType(MediaType.APPLICATION_OCTET_STREAM).content(Files.readAllBytes(file)));
    }

    private void uploadPart(int year, String part, Path file) throws Exception {
        mvc.perform(put("/api/chant/years/{y}/slots/{s}/" + part, year, guangming).session(admin)
            .param("filename", file.getFileName().toString())
            .contentType(MediaType.APPLICATION_OCTET_STREAM).content(Files.readAllBytes(file))).andExpect(status().isOk());
    }

    private JsonNode startExport(MockHttpSession session, int year, List<String> slots, boolean numeric) throws Exception {
        Map<String, Object> body = new java.util.HashMap<>(Map.of("year", year, "numericNames", numeric));
        body.put("slots", slots);
        return json(mvc.perform(post("/api/chant/exports").session(session).contentType(MediaType.APPLICATION_JSON)
            .content(mapper.writeValueAsString(body))).andExpect(status().isOk()));
    }

    private JsonNode finished(JsonNode job) throws Exception {
        Instant deadline = Instant.now().plus(Duration.ofMinutes(3));
        JsonNode current = job;
        while (Instant.now().isBefore(deadline)) {
            current = json(mvc.perform(get("/api/chant/jobs/{id}", job.path("id").asLong()).session(admin)).andExpect(status().isOk()));
            String s = current.path("status").asString();
            if (s.equals("DONE")) {
                return current;
            }
            assertThat(s).as("工作失敗：%s", current.path("message").asString()).isNotEqualTo("FAILED");
            Thread.sleep(200);
        }
        throw new AssertionError("工作沒有在 3 分鐘內做完");
    }

    private Path download(JsonNode job, int index, String ext) throws Exception {
        byte[] bytes = mvc.perform(get("/api/chant/jobs/{id}/files/{i}", job.path("id").asLong(), index).session(admin))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        return Files.write(tones.resolve("job" + job.path("id").asLong() + "-" + index + "." + ext), bytes);
    }

    private JsonNode slot(int year, String key) throws Exception {
        JsonNode view = json(mvc.perform(get("/api/chant/years/{y}", year).session(admin)).andExpect(status().isOk()));
        for (JsonNode s : view.path("slots")) {
            if (s.path("slot").asString().equals(key)) {
                return s;
            }
        }
        throw new AssertionError("沒有這一格 " + key);
    }

    private JsonNode json(ResultActions result) throws Exception {
        return mapper.readTree(result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private static List<String> names(JsonNode slot) {
        List<String> out = new ArrayList<>();
        slot.path("segments").forEach(s -> out.add(s.path("asset").path("filename").asString()));
        return out;
    }

    private static List<Long> ids(JsonNode slot) {
        List<Long> out = new ArrayList<>();
        slot.path("segments").forEach(s -> out.add(s.path("id").asLong()));
        return out;
    }
}
