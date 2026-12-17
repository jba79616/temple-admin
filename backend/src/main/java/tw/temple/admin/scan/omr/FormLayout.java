package tw.temple.admin.scan.omr;

/** 一個版面版本在紙上的對位記號與 QR 位置（mm）。舊版本留著，舊單子才讀得回來。 */
public record FormLayout(int version, Anchor anchor, MmRect qr) {
}
