package tw.temple.admin.chant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;
import tw.temple.admin.chant.EditList.Range;

class EditListTest {

    private static final long TEN_SECONDS = 10_000;

    @Test
    void noEditKeepsTheWholeFile() {
        assertThat(EditList.NONE.keepRanges(TEN_SECONDS)).containsExactly(new Range(0, TEN_SECONDS));
        assertThat(EditList.NONE.editedDurationMs(TEN_SECONDS)).isEqualTo(TEN_SECONDS);
        assertThat(EditList.NONE.joinPointsMs(TEN_SECONDS)).isEmpty();
        assertThat(EditList.NONE.normalized(TEN_SECONDS)).isEqualTo(EditList.NONE);
    }

    @Test
    void trimsAndCutsLeaveTheRestInOrder() {
        EditList edit = new EditList(500L, 9_000L, List.of(new Range(6_000, 7_000), new Range(2_000, 3_000)), null).normalized(TEN_SECONDS);

        assertThat(edit.cuts()).containsExactly(new Range(2_000, 3_000), new Range(6_000, 7_000));
        assertThat(edit.keepRanges(TEN_SECONDS)).containsExactly(new Range(500, 2_000), new Range(3_000, 6_000), new Range(7_000, 9_000));
        assertThat(edit.editedDurationMs(TEN_SECONDS)).isEqualTo(6_500);
        assertThat(edit.joinPointsMs(TEN_SECONDS)).containsExactly(1_500L, 4_500L);
    }

    @Test
    void normalizingMergesOverlapsClampsToTheTrimsAndDropsEmptyCuts() {
        EditList edit = new EditList(-50L, 20_000L,
            List.of(new Range(3_000, 2_000), new Range(2_500, 4_000), new Range(5_000, 5_000), new Range(9_500, 12_000)), null)
            .normalized(TEN_SECONDS);

        assertThat(edit.trimStartMs()).isNull();
        assertThat(edit.trimEndMs()).isNull();
        assertThat(edit.cuts()).containsExactly(new Range(2_000, 4_000), new Range(9_500, TEN_SECONDS));
    }

    @Test
    void cutTouchingTheStartIsTheSameAsTrimmingTheHead() {
        EditList edit = new EditList(null, null, List.of(new Range(0, 1_000)), null).normalized(TEN_SECONDS);

        assertThat(edit.keepRanges(TEN_SECONDS)).containsExactly(new Range(1_000, TEN_SECONDS));
        assertThat(edit.joinPointsMs(TEN_SECONDS)).isEmpty();
    }

    @Test
    void windowMapsTheEditedTimelineBackToTheOriginalAcrossCuts() {
        EditList edit = new EditList(1_000L, null, List.of(new Range(4_000, 6_000)), null).normalized(TEN_SECONDS);
        // 剪完：1～4 秒（3 秒）接 6～10 秒（4 秒），共 7 秒；刪除點在剪完的第 3 秒
        assertThat(edit.window(TEN_SECONDS, 2_000, 4_000)).containsExactly(new Range(3_000, 4_000), new Range(6_000, 7_000));
        assertThat(edit.window(TEN_SECONDS, 5_000, 7_000)).containsExactly(new Range(8_000, 10_000));
        assertThat(edit.window(TEN_SECONDS, 0, 100_000)).isEqualTo(edit.keepRanges(TEN_SECONDS));
    }

    @Test
    void storedJsonHasOnlyTheEditFields() {
        tools.jackson.databind.ObjectMapper mapper = tools.jackson.databind.json.JsonMapper.builder().build();
        assertThat(mapper.writeValueAsString(new EditList(500L, null, List.of(new Range(1_000, 2_000)), null)))
            .isEqualTo("{\"trimStartMs\":500,\"trimEndMs\":null,\"cuts\":[{\"startMs\":1000,\"endMs\":2000}],\"denoise\":null}");
        assertThat(mapper.readValue("{\"cuts\":[]}", EditList.class)).isEqualTo(EditList.NONE);
    }

    @Test
    void refusesToCutAwayAlmostEverythingOrToDenoiseYet() {
        assertThatThrownBy(() -> new EditList(5_000L, 5_500L, List.of(), null).normalized(TEN_SECONDS))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new EditList(null, null, List.of(new Range(500, 9_800)), null).normalized(TEN_SECONDS))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new EditList(null, null, List.of(), "LIGHT").normalized(TEN_SECONDS))
            .isInstanceOf(IllegalArgumentException.class);
    }
}
