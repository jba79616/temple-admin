package tw.temple.admin.common;

import java.util.Arrays;
import java.util.List;

/**
 * 搜尋框的關鍵字比對：「台」視同「臺」，空白隔開的片段要依序出現（中間可以夾別的字）。
 * SQL 那邊用 {@link #likePattern} 搭配 {@code like ... escape '!'}、資料欄位也先把「台」換成「臺」；
 * Java 這邊的 {@link #matches} 是同一套規則，給結果列標出是哪位成員符合。
 */
public final class SearchText {

    public static final char ESCAPE = '!';

    private SearchText() {
    }

    public static String normalize(String text) {
        return text == null ? "" : text.replace('台', '臺');
    }

    private static List<String> tokens(String q) {
        String trimmed = normalize(q).trim();
        return trimmed.isEmpty() ? List.of() : Arrays.asList(trimmed.split("[\\s\\u3000]+"));
    }

    /** 空白關鍵字回傳空字串（呼叫端當作不篩選）。 */
    public static String likePattern(String q) {
        List<String> tokens = tokens(q);
        if (tokens.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder("%");
        for (String token : tokens) {
            sb.append(escape(token)).append('%');
        }
        return sb.toString();
    }

    private static String escape(String token) {
        StringBuilder sb = new StringBuilder();
        for (char c : token.toCharArray()) {
            if (c == ESCAPE || c == '%' || c == '_') {
                sb.append(ESCAPE);
            }
            sb.append(c);
        }
        return sb.toString();
    }

    /** 只打數字（可夾空白、橫線）是在找戶號或電話，不比地址，免得門牌號碼帶出一堆戶。 */
    public static boolean matchesAddress(String q) {
        return q != null && !q.isBlank() && !q.matches("[\\d\\s-]+");
    }

    public static boolean matches(String text, String q) {
        List<String> tokens = tokens(q);
        if (tokens.isEmpty()) {
            return false;
        }
        String haystack = normalize(text);
        int from = 0;
        for (String token : tokens) {
            int at = haystack.indexOf(token, from);
            if (at < 0) {
                return false;
            }
            from = at + token.length();
        }
        return true;
    }
}
