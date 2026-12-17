package tw.temple.admin.chant;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class RecordingOrderTest {

    private static AudioAsset asset(String name, OffsetDateTime recorded, OffsetDateTime modified) {
        AudioProbe probe = new AudioProbe("wav", "pcm_s16le", 48_000, 2, 1_000, recorded);
        return new AudioAsset(AudioAsset.Kind.RECORDING, "originals/" + name, name, 1, name, probe, modified, null);
    }

    @Test
    void naturalOrderComparesDigitRunsAsNumbers() {
        List<String> names = new ArrayList<>(List.of("ZOOM0010.WAV", "zoom0002.wav", "10.wav", "2.wav", "250110_1005.WAV", "250110_0930.WAV", "a.wav"));
        names.sort(RecordingOrder::compareNatural);
        assertThat(names).containsExactly("2.wav", "10.wav", "250110_0930.WAV", "250110_1005.WAV", "a.wav", "zoom0002.wav", "ZOOM0010.WAV");
    }

    @Test
    void recordingTimeFirstThenFileNameThenModifiedTime() {
        OffsetDateTime t = OffsetDateTime.parse("2025-01-10T09:30:00+08:00");
        AudioAsset late = asset("A001.wav", t.plusHours(1), null);
        AudioAsset early = asset("Z999.wav", t, null);
        AudioAsset noTime10 = asset("take10.wav", null, t);
        AudioAsset noTime2 = asset("take2.wav", null, t.plusDays(1));
        AudioAsset sameNameOlder = asset("take2.wav", null, t);

        List<AudioAsset> list = new ArrayList<>(List.of(noTime10, late, noTime2, early, sameNameOlder));
        list.sort(RecordingOrder.ASSETS);

        assertThat(list).containsExactly(early, late, sameNameOlder, noTime2, noTime10);
    }
}
