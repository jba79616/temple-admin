package tw.temple.admin.print;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;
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
}
