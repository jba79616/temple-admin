package tw.temple.admin.chant;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * ffprobe 讀到的格式、長度與錄音時間。
 * 錄音時間依序找：creation_time（iPhone、Android 的 M4A，UTC）；WAV 的 BWF（Zoom、Tascam），ffprobe 把 origination_date
 * 放在 date、origination_time 放在 creation_time（只有時間）；都是當地時間。
 */
public record AudioProbe(String formatName, String codec, Integer sampleRate, Integer channels, long durationMs, OffsetDateTime recordedAt) {

    public static AudioProbe parse(String json, ObjectMapper mapper, ZoneId zone) {
        JsonNode root = mapper.readTree(json);
        JsonNode audio = null;
        for (JsonNode s : root.path("streams")) {
            if ("audio".equals(s.path("codec_type").asString(""))) {
                audio = s;
                break;
            }
        }
        if (audio == null) {
            throw new IllegalArgumentException("這不是聲音檔（讀不到音訊）");
        }
        JsonNode format = root.path("format");
        double seconds = parseDouble(format.path("duration").asString(""), parseDouble(audio.path("duration").asString(""), -1));
        if (seconds <= 0) {
            throw new IllegalArgumentException("讀不出這個檔的長度，可能是壞檔");
        }
        Map<String, String> tags = new HashMap<>();
        format.path("tags").properties().forEach(e -> tags.put(e.getKey().toLowerCase(Locale.ROOT), e.getValue().asString("")));
        int rate = (int) parseDouble(audio.path("sample_rate").asString(""), 0);
        int channels = audio.path("channels").asInt(0);
        return new AudioProbe(format.path("format_name").asString(null), audio.path("codec_name").asString(null),
            rate > 0 ? rate : null, channels > 0 ? channels : null, Math.round(seconds * 1000), recordedAt(tags, zone));
    }

    static OffsetDateTime recordedAt(Map<String, String> tags, ZoneId zone) {
        String creation = tags.getOrDefault("creation_time", "").trim();
        String date = tags.getOrDefault("date", tags.getOrDefault("origination_date", "")).trim();
        String time = tags.getOrDefault("origination_time", "").trim();
        if (!creation.isEmpty()) {
            OffsetDateTime full = parseDateTime(creation, zone);
            if (full != null) {
                return full;
            }
            time = creation;
        }
        if (date.isEmpty()) {
            return null;
        }
        try {
            LocalDate d = LocalDate.parse(date.replace(':', '-').replace('/', '-'));
            LocalTime t = time.isEmpty() ? LocalTime.MIDNIGHT : LocalTime.parse(time.replace('-', ':').replace('.', ':'));
            return LocalDateTime.of(d, t).atZone(zone).toOffsetDateTime();
        } catch (DateTimeParseException e) {
            return parseDateTime(date, zone);
        }
    }

    private static OffsetDateTime parseDateTime(String value, ZoneId zone) {
        String v = value.replace(' ', 'T');
        try {
            return OffsetDateTime.parse(v).atZoneSameInstant(zone).toOffsetDateTime();
        } catch (DateTimeParseException e) {
            try {
                return LocalDateTime.parse(v).atZone(zone).toOffsetDateTime();
            } catch (DateTimeParseException e2) {
                return null;
            }
        }
    }

    private static double parseDouble(String s, double fallback) {
        try {
            return s.isEmpty() ? fallback : Double.parseDouble(s);
        } catch (NumberFormatException e) {
            return fallback;
        }
    }
}
