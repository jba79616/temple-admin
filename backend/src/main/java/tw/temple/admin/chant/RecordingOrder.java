package tw.temple.admin.chant;

import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.Locale;

/**
 * 自動排序：依序比錄音時間（檔案 metadata，沒有的排後面）、檔名（自然排序，數字當數字比：2 在 10 前面）、檔案修改時間。
 */
public final class RecordingOrder {

    private RecordingOrder() {
    }

    public static final Comparator<AudioAsset> ASSETS = Comparator
        .comparing(AudioAsset::getRecordedAt, Comparator.nullsLast(Comparator.<OffsetDateTime>naturalOrder()))
        .thenComparing(AudioAsset::getOriginalFilename, RecordingOrder::compareNatural)
        .thenComparing(AudioAsset::getFileModifiedAt, Comparator.nullsLast(Comparator.<OffsetDateTime>naturalOrder()))
        .thenComparing(AudioAsset::getId, Comparator.nullsLast(Comparator.<Long>naturalOrder()));

    /** 自然排序：把連續的數字當成一個數比大小，其他字元不分大小寫逐字比。ZOOM0002 在 ZOOM0010 前面，2.wav 在 10.wav 前面。 */
    public static int compareNatural(String a, String b) {
        int i = 0;
        int j = 0;
        while (i < a.length() && j < b.length()) {
            char ca = a.charAt(i);
            char cb = b.charAt(j);
            if (Character.isDigit(ca) && Character.isDigit(cb)) {
                int si = i;
                int sj = j;
                while (i < a.length() && Character.isDigit(a.charAt(i))) {
                    i++;
                }
                while (j < b.length() && Character.isDigit(b.charAt(j))) {
                    j++;
                }
                String na = a.substring(si, i).replaceFirst("^0+(?=.)", "");
                String nb = b.substring(sj, j).replaceFirst("^0+(?=.)", "");
                int byLength = Integer.compare(na.length(), nb.length());
                if (byLength != 0) {
                    return byLength;
                }
                int byDigits = na.compareTo(nb);
                if (byDigits != 0) {
                    return byDigits;
                }
                continue;
            }
            int c = Character.compare(Character.toLowerCase(ca), Character.toLowerCase(cb));
            if (c != 0) {
                return c;
            }
            i++;
            j++;
        }
        int byRest = Integer.compare(a.length() - i, b.length() - j);
        return byRest != 0 ? byRest : a.toLowerCase(Locale.ROOT).compareTo(b.toLowerCase(Locale.ROOT));
    }
}
