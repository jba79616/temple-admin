package tw.temple.admin.scan.omr;

/** 紙上的一個矩形（公釐）。 */
public record MmRect(double x, double y, double w, double h) {

    public MmRect inset(double d) {
        return new MmRect(x + d, y + d, Math.max(0, w - 2 * d), Math.max(0, h - 2 * d));
    }

    public MmRect shift(double dx, double dy) {
        return new MmRect(x + dx, y + dy, w, h);
    }

    public double cx() {
        return x + w / 2;
    }

    public double cy() {
        return y + h / 2;
    }
}
