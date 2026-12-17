package tw.temple.admin.print;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.Comparator;
import java.util.Set;

/**
 * 姓名依姓氏筆畫排序（頌經名冊用，2026-12-17 主人要的念法順序）：
 * 先比姓的總筆畫；同筆畫的不同姓，逐字比筆畫、再比碼位，讓同一個姓排在一起
 * （CJK 基本區的碼位本來就是部首、筆畫順序，所以同筆畫的姓大致照部首排）；同一個姓再依名字逐字比筆畫（同筆畫比碼位）。
 * 複姓（歐陽、張簡…，見 COMPOUND_SURNAMES）當一個姓，總筆畫是兩個字相加。
 * 筆畫來自 Unicode Unihan 的 kTotalStrokes（resources/unihan/total-strokes.bin）。
 * Unihan 沒有筆畫的字（造字區的罕用字、英文字母、符號）當成比所有字都多畫：姓查不到的人排在最後，名字裡的排在同位置有筆畫的字後面。
 * 姓名完全相同時回 0，交給呼叫端用戶號、成員順序排。
 */
public final class StrokeOrder {

    /** 查不到筆畫的字，排在所有查得到的字後面。 */
    static final int UNKNOWN = 1000;

    /** 台灣常見的複姓；三個字以上的姓名開頭是這些才當複姓，兩個字的照單姓處理。 */
    static final Set<String> COMPOUND_SURNAMES = Set.of(
        "歐陽", "張簡", "范姜", "張廖", "廖簡", "司馬", "諸葛", "上官", "東方", "皇甫", "司徒", "夏侯", "公孫", "端木", "長孫",
        "慕容", "令狐", "西門", "尉遲", "宇文", "南宮", "呼延", "軒轅", "獨孤", "申屠", "太史", "聞人", "赫連", "東郭", "濮陽",
        "單于", "公冶", "宗政", "公羊", "拓跋", "百里", "左丘", "澹臺", "鍾離", "鐘離", "万俟");

    private static final Strokes STROKES = Strokes.load("/unihan/total-strokes.bin");

    public static final Comparator<String> NAMES = StrokeOrder::compare;

    private StrokeOrder() {
    }

    /** 這個字的總筆畫；Unihan 沒有的回 UNKNOWN。 */
    public static int strokes(int codePoint) {
        int n = STROKES.of(codePoint);
        return n == 0 ? UNKNOWN : n;
    }

    public static String unicodeVersion() {
        return STROKES.version();
    }

    /** 去掉空白（兩字姓名常用空白排版）後的姓；複姓回兩個字。 */
    static String surname(String name) {
        int[] cps = compact(name);
        return new String(cps, 0, surnameLength(cps));
    }

    static int compare(String a, String b) {
        int[] x = compact(a);
        int[] y = compact(b);
        int xs = surnameLength(x);
        int ys = surnameLength(y);
        int c = Integer.compare(totalStrokes(x, xs), totalStrokes(y, ys));
        if (c != 0) {
            return c;
        }
        c = compareChars(x, 0, xs, y, 0, ys);
        if (c != 0) {
            return c;
        }
        return compareChars(x, xs, x.length, y, ys, y.length);
    }

    private static int[] compact(String name) {
        return name == null ? new int[0] : name.codePoints().filter(cp -> !Character.isWhitespace(cp) && cp != '　').toArray();
    }

    private static int surnameLength(int[] cps) {
        if (cps.length >= 3 && COMPOUND_SURNAMES.contains(new String(cps, 0, 2))) {
            return 2;
        }
        return Math.min(1, cps.length);
    }

    /** 姓的總筆畫；姓裡有查不到的字（或沒有姓名）就當最多畫，排最後。 */
    private static int totalStrokes(int[] cps, int length) {
        if (length == 0) {
            return Integer.MAX_VALUE;
        }
        int sum = 0;
        for (int i = 0; i < length; i++) {
            int n = strokes(cps[i]);
            if (n == UNKNOWN) {
                return Integer.MAX_VALUE - 1;
            }
            sum += n;
        }
        return sum;
    }

    /** 逐字比：先比筆畫，同筆畫比碼位；前面都一樣時字少的在前。 */
    private static int compareChars(int[] x, int xFrom, int xTo, int[] y, int yFrom, int yTo) {
        int n = Math.min(xTo - xFrom, yTo - yFrom);
        for (int i = 0; i < n; i++) {
            int p = x[xFrom + i];
            int q = y[yFrom + i];
            int c = Integer.compare(strokes(p), strokes(q));
            if (c == 0) {
                c = Integer.compare(p, q);
            }
            if (c != 0) {
                return c;
            }
        }
        return Integer.compare(xTo - xFrom, yTo - yFrom);
    }

    /** total-strokes.bin 的內容：幾個連續碼位的區塊，每個碼位一個 byte 的筆畫數（格式見 tools/unihan/build_total_strokes.py）。 */
    record Strokes(String version, int[] starts, byte[][] blocks) {

        static Strokes load(String resource) {
            try (InputStream in = StrokeOrder.class.getResourceAsStream(resource)) {
                if (in == null) {
                    throw new IllegalStateException("missing " + resource);
                }
                DataInputStream data = new DataInputStream(in);
                byte[] magic = data.readNBytes(4);
                if (!"UTS1".equals(new String(magic, StandardCharsets.US_ASCII))) {
                    throw new IllegalStateException("bad stroke table " + resource);
                }
                String version = new String(data.readNBytes(data.readUnsignedByte()), StandardCharsets.UTF_8);
                int count = data.readInt();
                int[] starts = new int[count];
                byte[][] blocks = new byte[count][];
                for (int i = 0; i < count; i++) {
                    starts[i] = data.readInt();
                    blocks[i] = data.readNBytes(data.readInt());
                }
                return new Strokes(version, starts, blocks);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }

        int of(int codePoint) {
            for (int i = 0; i < starts.length; i++) {
                int offset = codePoint - starts[i];
                if (offset >= 0 && offset < blocks[i].length) {
                    return blocks[i][offset] & 0xff;
                }
            }
            return 0;
        }
    }
}
