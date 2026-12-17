package tw.temple.admin.chant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

class AudioProbeTest {

    private static final ZoneId TAIPEI = ZoneId.of("Asia/Taipei");
    private final ObjectMapper mapper = JsonMapper.builder().build();

    @Test
    void phoneM4aCreationTimeIsUtc() {
        assertThat(AudioProbe.recordedAt(Map.of("creation_time", "2025-01-10T01:30:00.000000Z"), TAIPEI))
            .isEqualTo(OffsetDateTime.parse("2025-01-10T09:30:00+08:00"));
    }

    @Test
    void bwfWavHasLocalDateAndTimeInSeparateTags() {
        // ffprobe 把 BWF 的 origination_date 放在 date、origination_time 放在 creation_time
        assertThat(AudioProbe.recordedAt(Map.of("date", "2025-01-10", "creation_time", "10:05:00"), TAIPEI))
            .isEqualTo(OffsetDateTime.parse("2025-01-10T10:05:00+08:00"));
        assertThat(AudioProbe.recordedAt(Map.of("origination_date", "2025:01:10", "origination_time", "10-05-00"), TAIPEI))
            .isEqualTo(OffsetDateTime.parse("2025-01-10T10:05:00+08:00"));
    }

    @Test
    void missingOrUnreadableTimeIsNull() {
        assertThat(AudioProbe.recordedAt(Map.of(), TAIPEI)).isNull();
        assertThat(AudioProbe.recordedAt(Map.of("date", "2025"), TAIPEI)).isNull();
    }

    @Test
    void parsesFormatAndRejectsFilesWithoutAudio() {
        String json = """
            {"streams":[{"codec_type":"video"},{"codec_type":"audio","codec_name":"pcm_s16le","sample_rate":"48000","channels":2}],
             "format":{"format_name":"wav","duration":"12.345600","tags":{"date":"2025-01-10","creation_time":"09:30:00"}}}
            """;
        AudioProbe probe = AudioProbe.parse(json, mapper, TAIPEI);
        assertThat(probe.durationMs()).isEqualTo(12_346);
        assertThat(probe.sampleRate()).isEqualTo(48_000);
        assertThat(probe.channels()).isEqualTo(2);
        assertThat(probe.codec()).isEqualTo("pcm_s16le");
        assertThat(probe.recordedAt()).isEqualTo(OffsetDateTime.parse("2025-01-10T09:30:00+08:00"));

        assertThatThrownBy(() -> AudioProbe.parse("{\"streams\":[{\"codec_type\":\"video\"}],\"format\":{\"duration\":\"3\"}}", mapper, TAIPEI))
            .isInstanceOf(IllegalArgumentException.class);
    }
}
