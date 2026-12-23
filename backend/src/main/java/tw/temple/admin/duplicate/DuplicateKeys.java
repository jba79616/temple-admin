package tw.temple.admin.duplicate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;
import java.util.regex.Pattern;
import tw.temple.admin.household.Member;
import tw.temple.admin.household.TaiwanAddress;

/** 判斷重複用的比對鍵：兩個人的鍵相同（而且不是 null）才算相同。只拿來比對，不顯示。 */
final class DuplicateKeys {

    /** 空白（含全形）、零寬字元 */
    private static final Pattern BLANKS = Pattern.compile("[\\s\\p{Z}\\u200B-\\u200D\\uFEFF]+");
    private static final Pattern DASHES = Pattern.compile("[\\u2010-\\u2015\\u2212]");
    /** 10-1號 與 10之1號 是同一個門牌 */
    private static final Pattern NUMBER_DASH = Pattern.compile("(?<=\\d)-(?=\\d)");

    private DuplicateKeys() {
    }

    /** 去掉空白、全形半形統一、「台」視同「臺」、英文不分大小寫。 */
    private static String fold(String text) {
        String half = Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFKC);
        return BLANKS.matcher(half).replaceAll("").replace('台', '臺').toUpperCase(Locale.ROOT);
    }

    static String name(String name) {
        return fold(name);
    }

    /** 干支年、月、日都有才比，缺一個就是 null；閏月跟平月不同。時辰不比。 */
    static String birth(String ganzhi, Number month, boolean leap, Number day) {
        if (ganzhi == null || ganzhi.isBlank() || month == null || day == null) {
            return null;
        }
        return ganzhi.trim() + (leap ? "閏" : "") + month.intValue() + "/" + day.intValue();
    }

    static String birth(Member m) {
        return birth(m.getBirthGanzhi(), m.getBirthMonth(), m.isBirthMonthIsLeap(), m.getBirthDay());
    }

    /** 列印用的住址（成員沒填就沿用戶的），舊縣市名換成現名、去掉郵遞區號；沒有街路門牌、只有縣市鄉鎮的不比。 */
    static String address(Member m) {
        if (fold(m.printAddress()).isEmpty()) {
            return null;
        }
        String half = Normalizer.normalize(m.printCityDistrict() + m.printAddress(), Normalizer.Form.NFKC);
        TaiwanAddress.Split split = TaiwanAddress.split(half);
        String joined = split.hasCity()
            ? split.city() + Objects.toString(split.district(), "") + Objects.toString(split.street(), "")
            : TaiwanAddress.normalize(half);
        String folded = DASHES.matcher(fold(joined)).replaceAll("-");
        return NUMBER_DASH.matcher(folded).replaceAll("之");
    }

    /** 標「不是重複」當時的資料；任何一項改了就不同。 */
    static String fingerprint(Member m) {
        return hash(String.join("\u001f", String.valueOf(m.getHousehold().getId()), m.getName(), String.valueOf(m.getGender()),
            m.birthText(), m.printCityDistrict(), m.printAddress(), String.valueOf(m.getPhone())));
    }

    static String hash(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
