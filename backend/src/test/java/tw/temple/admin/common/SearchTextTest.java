package tw.temple.admin.common;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class SearchTextTest {

    @Test
    void likePatternTreatsTaiAsTaiSplitsOnSpacesAndEscapesWildcards() {
        assertThat(SearchText.likePattern("  ")).isEmpty();
        assertThat(SearchText.likePattern(null)).isEmpty();
        assertThat(SearchText.likePattern("台北")).isEqualTo("%臺北%");
        assertThat(SearchText.likePattern("新庄 88　號")).isEqualTo("%新庄%88%號%");
        assertThat(SearchText.likePattern("100%_!")).isEqualTo("%100!%!_!!%");
    }

    @Test
    void matchesUsesTheSameRules() {
        assertThat(SearchText.matches("雲林縣元長鄉新吉村新庄88號", "新庄88")).isTrue();
        assertThat(SearchText.matches("雲林縣元長鄉新吉村新庄88號", "元長 88")).isTrue();
        assertThat(SearchText.matches("雲林縣元長鄉新吉村新庄88號", "88 元長")).isFalse();
        assertThat(SearchText.matches("台北市大同區", "臺北")).isTrue();
        assertThat(SearchText.matches("臺北市大同區", "台北")).isTrue();
        assertThat(SearchText.matches("臺北市", " ")).isFalse();
        assertThat(SearchText.matches(null, "臺北")).isFalse();
    }
}
