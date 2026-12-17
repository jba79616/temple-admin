package tw.temple.admin.chant;

/**
 * 匯出的檔名與 ID3。編號照燈種排序（跟列印、燈種與價格的順序一樣，八卦轉運斗排最後），單獨匯出一燈也用它在全部燈種裡的編號，
 * 隨身碟上才會照順序排。純數字檔名給不認中文檔名的舊音響。
 */
public final class ExportNames {

    public static final String APP = "祈安錄";

    private ExportNames() {
    }

    public static int rocYear(int year) {
        return year - 1911;
    }

    /** 01_光明燈_民國116年.mp3；純數字是 001.mp3。 */
    public static String mp3(int number, String name, int year, boolean numeric) {
        if (numeric) {
            return String.format("%03d.mp3", number);
        }
        return String.format("%02d_%s_民國%d年.mp3", number, safe(name), rocYear(year));
    }

    /** 祈安錄頌經_民國116年.zip，ZIP 裡的資料夾也叫這個名字（不含 .zip）。 */
    public static String zipFolder(int year) {
        return APP + "頌經_民國" + rocYear(year) + "年";
    }

    public static String seams(String name, int year) {
        return "試聽接縫_" + safe(name) + "_民國" + rocYear(year) + "年.mp3";
    }

    public static AudioCommands.Tags tags(int number, String name, int year, String templeName) {
        return new AudioCommands.Tags(name + " 頌經 民國" + rocYear(year) + "年", APP + "頌經 民國" + rocYear(year) + "年",
            templeName == null || templeName.isBlank() ? null : templeName.trim(), number);
    }

    /** 燈種名稱是管理員自己取的，去掉檔名不能用的字。 */
    static String safe(String name) {
        String s = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "").strip();
        return s.isEmpty() ? "頌經" : s;
    }
}
