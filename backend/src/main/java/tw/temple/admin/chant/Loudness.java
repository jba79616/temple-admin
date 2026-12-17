package tw.temple.admin.chant;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** loudnorm 第一階段量到的數字，原樣（字串）帶進第二階段。存在 audio_loudness 快取。 */
public record Loudness(String inputI, String inputTp, String inputLra, String inputThresh, String targetOffset) {

    /** ffmpeg 把 loudnorm 的 JSON 印在 stderr 最後；取最後一個 {…}。 */
    public static Loudness parse(String stderr, ObjectMapper mapper) {
        int end = stderr.lastIndexOf('}');
        int start = end < 0 ? -1 : stderr.lastIndexOf('{', end);
        if (start < 0) {
            throw new IllegalStateException("ffmpeg 沒有回報響度");
        }
        JsonNode json = mapper.readTree(stderr.substring(start, end + 1));
        Loudness l = new Loudness(text(json, "input_i"), text(json, "input_tp"), text(json, "input_lra"), text(json, "input_thresh"),
            text(json, "target_offset"));
        if (l.inputI().contains("inf")) {
            throw new IllegalStateException("這段聽不到聲音（全是靜音），無法調整音量");
        }
        return l;
    }

    private static String text(JsonNode json, String key) {
        JsonNode v = json.get(key);
        if (v == null) {
            throw new IllegalStateException("ffmpeg 回報的響度少了 " + key);
        }
        return v.asString().trim();
    }
}
