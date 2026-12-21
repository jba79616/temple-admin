package tw.temple.admin.print;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayOutputStream;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tw.temple.admin.common.ApiException;

class PdfServiceTest {

    private final PdfService sut = new PdfService(List.of());

    @ParameterizedTest
    @ValueSource(strings = {
        "/print/cards/../../login",
        "/print/%2e%2e/login",
        "/print/cards?x=1#/login",
        "/print/other?year=2026",
        "/households/1",
        "//evil",
        "/print/cards?year=2026&q=a b",
    })
    void rejectsPathsOutsideThePrintRoutes(String path) {
        assertThatThrownBy(() -> sut.render(path, Map.of()))
            .isInstanceOf(ApiException.class)
            .hasMessageContaining("列印頁面");
    }

    @ParameterizedTest
    @ValueSource(strings = {"/print/cards?year=2026&lightTypeId=3", "/print/name-list?year=2026&category=BAGUA",
        "/print/application-form?scope=LIT&year=2025", "/print/cards", "/print/labels",
        "/print/wenshu?householdId=7&ritualYear=%E4%B8%99%E5%8D%88", "/print/wenshu?scope=BAGUA&year=2026",
        "/print/bagua-cards?year=2027", "/print/bagua-cards?householdId=7&year=2026", "/print/bagua-cards?orderId=4025",
        "/print/chant-list?year=2026", "/print/chant-list?year=2026&sheet=BAGUA",
        "/print/wenshu?scope=ALL&year=2027&from=201&to=415&petitionYear=%E4%B8%81%E6%9C%AA"})
    void acceptsPrintRoutesButRefusesBeforeTheServerIsReady(String path) {
        assertThatThrownBy(() -> sut.render(path, Map.of()))
            .isInstanceOf(ApiException.class)
            .hasMessageContaining("尚未就緒");
    }

    @ParameterizedTest
    @ValueSource(strings = {"/print/labels", "/print/labels?calibration=1"})
    void labelPdfsPrintAtActualSize(String path) {
        assertThat(PdfService.printsAtActualSize(path)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"/print/cards?year=2026", "/print/name-list?year=2026", "/print/application-form?scope=LIT&year=2025",
        "/print/wenshu?scope=BAGUA&year=2026", "/print/bagua-cards?year=2027", "/print/chant-list?year=2026"})
    void otherPdfsAreLeftAlone(String path) {
        assertThat(PdfService.printsAtActualSize(path)).isFalse();
    }

    /** 跟 Chrome 轉出來的一樣：目錄裡已有 ViewerPreferences /DisplayDocTitle true */
    private static byte[] chromeLikePdf() throws Exception {
        try (PDDocument doc = new PDDocument()) {
            doc.addPage(new PDPage(PDRectangle.A4));
            COSDictionary prefs = new COSDictionary();
            prefs.setName(COSName.TYPE, "ViewerPreferences");
            prefs.setBoolean(COSName.getPDFName("DisplayDocTitle"), true);
            doc.getDocumentCatalog().getCOSObject().setItem(COSName.VIEWER_PREFERENCES, prefs);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            doc.save(out);
            return out.toByteArray();
        }
    }

    @Test
    void labelPdfAsksForNoPrintScalingAndKeepsDisplayDocTitleAndTheOriginalBytes() throws Exception {
        byte[] original = chromeLikePdf();
        byte[] patched = PdfService.withoutPrintScaling(original);

        // 增量儲存：原本的位元組原封不動，頁面內容不會變
        assertThat(Arrays.copyOf(patched, original.length)).isEqualTo(original);
        try (PDDocument doc = Loader.loadPDF(patched)) {
            COSDictionary prefs = doc.getDocumentCatalog().getCOSObject().getCOSDictionary(COSName.VIEWER_PREFERENCES);
            assertThat(prefs.getNameAsString(COSName.getPDFName("PrintScaling"))).isEqualTo("None");
            assertThat(prefs.getBoolean(COSName.getPDFName("DisplayDocTitle"), false)).isTrue();
            assertThat(doc.getNumberOfPages()).isEqualTo(1);
        }
    }

    @Test
    void addsViewerPreferencesWhenThePdfHasNone() throws Exception {
        byte[] original;
        try (PDDocument doc = new PDDocument()) {
            doc.addPage(new PDPage(PDRectangle.A4));
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            doc.save(out);
            original = out.toByteArray();
        }
        try (PDDocument doc = Loader.loadPDF(PdfService.withoutPrintScaling(original))) {
            COSDictionary prefs = doc.getDocumentCatalog().getCOSObject().getCOSDictionary(COSName.VIEWER_PREFERENCES);
            assertThat(prefs.getNameAsString(COSName.getPDFName("PrintScaling"))).isEqualTo("None");
        }
    }
}
