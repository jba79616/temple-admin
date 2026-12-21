package tw.temple.admin.systemconfig;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.audit.AuditService;
import tw.temple.admin.calendar.Taisui;
import tw.temple.admin.common.ApiException;
import tw.temple.admin.user.User;

@Service
@Transactional
public class ConfigService {

    public static final String CURRENT_YEAR = "current_year";
    public static final String TEMPLE_NAME = "temple_name";
    public static final String TEMPLE_ADDRESS = "temple_address";
    public static final String TAISUI_RELATIONS = "taisui_relations";
    public static final String PRAYER_MONTH = "prayer_month";
    /** 帖子標籤整頁平移（mm）：上下正數往下、左右正數往右 */
    public static final String LABEL_OFFSET_Y = "label_offset_y";
    public static final String LABEL_OFFSET_X = "label_offset_x";
    /** 帖子標籤第 1、9 排內容離紙張上下緣至少幾 mm（0～10，預設 7）：避開印表機印不到的邊 */
    public static final String LABEL_EDGE_MARGIN = "label_edge_margin";
    /** 掃描檔（申報單掃描匯入的 PDF 與每頁影像）上傳後保留幾天，到期自動刪除；1～3650，預設 90 */
    public static final String SCAN_RETENTION_DAYS = "scan_retention_days";
    static final int SCAN_RETENTION_MAX = 3650;
    /** 位移的上下限（mm）與小數位數；跟前端 lib/labelOffset 一致 */
    static final BigDecimal LABEL_OFFSET_LIMIT = BigDecimal.TEN;
    static final int LABEL_OFFSET_SCALE = 1;

    private final SystemConfigRepository repo;
    private final AuditService audit;

    public ConfigService(SystemConfigRepository repo, AuditService audit) {
        this.repo = repo;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<SystemConfig> all() {
        return repo.findAllByOrderByKeyAsc();
    }

    @Transactional(readOnly = true)
    public String get(String key) {
        return repo.findById(key).map(SystemConfig::getValue).orElseThrow(() -> ApiException.notFound("沒有設定 " + key));
    }

    @Transactional(readOnly = true)
    public int currentYear() {
        return Integer.parseInt(get(CURRENT_YEAR).trim());
    }

    @Transactional(readOnly = true)
    public int scanRetentionDays() {
        try {
            return repo.findById(SCAN_RETENTION_DAYS).map(c -> Integer.parseInt(c.getValue().trim())).orElse(90);
        } catch (NumberFormatException e) {
            return 90;
        }
    }

    @Transactional(readOnly = true)
    public Set<String> taisuiRelations() {
        String raw = repo.findById(TAISUI_RELATIONS).map(SystemConfig::getValue).orElse("");
        Set<String> enabled = new LinkedHashSet<>();
        Arrays.stream(raw.split("[,，\\s]+")).map(String::trim).filter(Taisui.ALL_RELATIONS::contains).forEach(enabled::add);
        return enabled;
    }

    public SystemConfig update(String key, String value, User actor) {
        SystemConfig config = repo.findById(key).orElseThrow(() -> ApiException.notFound("沒有設定 " + key));
        validate(key, value);
        Map<String, Object> before = Map.of("key", key, "value", config.getValue());
        config.update(normalize(key, value.trim()), actor.getId());
        SystemConfig saved = repo.save(config);
        audit.record("system_configs", 0L, "UPDATE", before, Map.of("key", key, "value", saved.getValue()), actor);
        return saved;
    }

    /** 位移與邊緣安全距離存成最簡寫法（「+3.0」存「3」、「-0」存「0」），各台電腦看到的都一樣。 */
    private String normalize(String key, String value) {
        if (SCAN_RETENTION_DAYS.equals(key)) {
            return String.valueOf(Integer.parseInt(value));
        }
        if (!isLabelOffset(key) && !LABEL_EDGE_MARGIN.equals(key)) {
            return value;
        }
        BigDecimal mm = new BigDecimal(value).stripTrailingZeros();
        return mm.signum() == 0 ? "0" : mm.toPlainString();
    }

    private static boolean isLabelOffset(String key) {
        return LABEL_OFFSET_Y.equals(key) || LABEL_OFFSET_X.equals(key);
    }

    private void validate(String key, String value) {
        if (value == null || value.isBlank()) {
            throw ApiException.badRequest("設定值不可空白");
        }
        if (CURRENT_YEAR.equals(key)) {
            int year;
            try {
                year = Integer.parseInt(value.trim());
            } catch (NumberFormatException ex) {
                throw ApiException.badRequest("年度必須是西元年數字");
            }
            if (year < 1990 || year > 2100) {
                throw ApiException.badRequest("年度必須是 1990 到 2100 之間的西元年");
            }
        }
        if (isLabelOffset(key)) {
            BigDecimal mm;
            try {
                mm = new BigDecimal(value.trim());
            } catch (NumberFormatException ex) {
                throw ApiException.badRequest("位移必須是公釐數字，例如 3 或 -1.5");
            }
            if (mm.abs().compareTo(LABEL_OFFSET_LIMIT) > 0 || mm.stripTrailingZeros().scale() > LABEL_OFFSET_SCALE) {
                throw ApiException.badRequest("位移必須在 -10 到 10 公釐之間，最多到小數一位");
            }
        }
        if (LABEL_EDGE_MARGIN.equals(key)) {
            BigDecimal mm;
            try {
                mm = new BigDecimal(value.trim());
            } catch (NumberFormatException ex) {
                throw ApiException.badRequest("邊緣安全距離必須是公釐數字，例如 7 或 6.5");
            }
            if (mm.signum() < 0 || mm.compareTo(LABEL_OFFSET_LIMIT) > 0 || mm.stripTrailingZeros().scale() > LABEL_OFFSET_SCALE) {
                throw ApiException.badRequest("邊緣安全距離必須在 0 到 10 公釐之間，最多到小數一位");
            }
        }
        if (SCAN_RETENTION_DAYS.equals(key)) {
            int days;
            try {
                days = Integer.parseInt(value.trim());
            } catch (NumberFormatException ex) {
                throw ApiException.badRequest("保留天數必須是整數");
            }
            if (days < 1 || days > SCAN_RETENTION_MAX) {
                throw ApiException.badRequest("保留天數必須在 1 到 " + SCAN_RETENTION_MAX + " 天之間");
            }
        }
        if (TAISUI_RELATIONS.equals(key)) {
            for (String part : value.split("[,，\\s]+")) {
                if (!part.isBlank() && !Taisui.ALL_RELATIONS.contains(part.trim())) {
                    throw ApiException.badRequest("太歲關係只能是 值、沖、刑、害、破");
                }
            }
        }
    }
}
