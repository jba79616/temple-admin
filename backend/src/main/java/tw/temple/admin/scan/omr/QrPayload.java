package tw.temple.admin.scan.omr;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

/**
 * 申報單右上角 QR 的內容：{@code TA1|Y=2027|H=1234|P=1/2|V=3}。
 * 格式版本、年度（西元，這張單要登記的年度）、戶號、第幾頁／共幾頁、這戶的版面快照版本。不放姓名等個資。
 */
public record QrPayload(int year, int householdNumber, int page, int pages, int version) {

    public static final String FORMAT = "TA1";

    public String text() {
        return FORMAT + "|Y=" + year + "|H=" + householdNumber + "|P=" + page + "/" + pages + "|V=" + version;
    }

    public static Optional<QrPayload> parse(String raw) {
        if (raw == null) {
            return Optional.empty();
        }
        String[] parts = raw.trim().split("\\|");
        if (parts.length < 5 || !FORMAT.equals(parts[0])) {
            return Optional.empty();
        }
        Map<String, String> fields = new HashMap<>();
        for (int i = 1; i < parts.length; i++) {
            int eq = parts[i].indexOf('=');
            if (eq <= 0) {
                return Optional.empty();
            }
            fields.put(parts[i].substring(0, eq), parts[i].substring(eq + 1));
        }
        try {
            String[] page = fields.getOrDefault("P", "").split("/");
            if (page.length != 2) {
                return Optional.empty();
            }
            QrPayload p = new QrPayload(Integer.parseInt(fields.get("Y")), Integer.parseInt(fields.get("H")),
                Integer.parseInt(page[0]), Integer.parseInt(page[1]), Integer.parseInt(fields.get("V")));
            if (p.page < 1 || p.pages < p.page || p.pages > 99 || p.year < 1990 || p.year > 2100 || p.version < 1) {
                return Optional.empty();
            }
            return Optional.of(p);
        } catch (NumberFormatException | NullPointerException e) {
            return Optional.empty();
        }
    }
}
