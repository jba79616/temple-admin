package tw.temple.admin.chant;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import tw.temple.admin.chant.AudioCommands.Join;

class ExportNamesTest {

    @Test
    void fileNamesFollowTheLampOrderAndTheRocYear() {
        assertThat(ExportNames.mp3(1, "光明燈", 2027, false)).isEqualTo("01_光明燈_民國116年.mp3");
        assertThat(ExportNames.mp3(4, "八卦轉運斗", 2027, false)).isEqualTo("04_八卦轉運斗_民國116年.mp3");
        assertThat(ExportNames.mp3(2, "文昌燈", 2027, true)).isEqualTo("002.mp3");
        assertThat(ExportNames.mp3(3, "太/歲:燈?", 2027, false)).isEqualTo("03_太歲燈_民國116年.mp3");
        assertThat(ExportNames.zipFolder(2027)).isEqualTo("祈安錄頌經_民國116年");
    }

    @Test
    void id3TagsCarryTitleAlbumAndTrack() {
        AudioCommands.Tags tags = ExportNames.tags(1, "光明燈", 2027, "○○宮");
        assertThat(tags.title()).isEqualTo("光明燈 頌經 民國116年");
        assertThat(tags.album()).isEqualTo("祈安錄頌經 民國116年");
        assertThat(tags.artist()).isEqualTo("○○宮");
        assertThat(tags.track()).isEqualTo(1);
        assertThat(ExportNames.tags(1, "光明燈", 2027, " ").artist()).isNull();
    }

    @Test
    void joinedLengthAddsGapsOrOverlapsCrossfades() {
        List<Long> lengths = List.of(4_000L, 8_000L, 8_000L, 4_000L);
        assertThat(AudioCommands.joinedLengthMs(lengths, new Join(JoinMode.GAP, 2_000, 500, 1_500))).isEqualTo(30_000);
        assertThat(AudioCommands.joinedLengthMs(lengths, new Join(JoinMode.CROSSFADE, 2_000, 500, 1_500))).isEqualTo(19_500);
        // 交叉淡化不超過較短一段的一半
        assertThat(AudioCommands.joinedLengthMs(List.of(1_000L, 8_000L), new Join(JoinMode.CROSSFADE, 0, 0, 3_000))).isEqualTo(8_500);
        assertThat(AudioCommands.joinedLengthMs(List.of(5_000L), new Join(JoinMode.GAP, 2_000, 500, 1_500))).isEqualTo(5_000);
    }

    @Test
    void peakLevelsBecomeZeroToOneAmplitudes() {
        assertThat(ChantJobs.amplitude("0.0")).isEqualTo(1.0);
        assertThat(ChantJobs.amplitude("-6.0206")).isEqualTo(0.5);
        assertThat(ChantJobs.amplitude("-inf")).isEqualTo(0.0);
    }
}
