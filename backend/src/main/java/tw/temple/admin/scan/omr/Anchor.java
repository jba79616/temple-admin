package tw.temple.admin.scan.omr;

/**
 * 四角的對位記號。size 是記號佔的正方形邊長（mm），中心在 {@link FormFrame#MARKER_CENTERS}；line 是線寬（實心方塊不用）。
 * <ul>
 *   <li>SOLID：實心方塊（版面版本 1 是 7mm）。</li>
 *   <li>RING：「回」字形，空心方框加中間小點。</li>
 *   <li>CORNER：L 形角線，兩條邊貼著紙的外側（左上角是上邊和左邊）。</li>
 * </ul>
 */
public record Anchor(Style style, double size, double line) {

    public enum Style { SOLID, RING, CORNER }

    public static Anchor solid(double size) {
        return new Anchor(Style.SOLID, size, 0);
    }

    /** 每個記號的墨水面積（mm²） */
    public double inkArea() {
        return switch (style) {
            case SOLID -> size * size;
            case RING -> size * size - Math.pow(size - 2 * line, 2) + Math.pow(ringDot(), 2);
            case CORNER -> 2 * size * line - line * line;
        };
    }

    /** 「回」中間小點的邊長 */
    public double ringDot() {
        return Math.max(1.5, size * 0.3);
    }

    public String label() {
        return switch (style) {
            case SOLID -> "實心方塊 " + fmt(size) + "mm";
            case RING -> "回字 " + fmt(size) + "mm／線 " + fmt(line) + "mm";
            case CORNER -> "L 角線 " + fmt(size) + "mm／線 " + fmt(line) + "mm";
        };
    }

    private static String fmt(double v) {
        return v == Math.rint(v) ? String.valueOf((int) v) : String.valueOf(v);
    }
}
