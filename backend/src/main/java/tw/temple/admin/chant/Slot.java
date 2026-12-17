package tw.temple.admin.chant;

import tw.temple.admin.common.ApiException;
import tw.temple.admin.light.LightCategory;

/**
 * 「燈種格」：一般燈一種燈一格；八卦轉運斗 23 型合成一格（比照列印）。網址上一般燈用燈種 id，八卦斗用 BAGUA。
 */
public record Slot(Long lightTypeId, LightCategory category) {

    public static final String BAGUA_KEY = "BAGUA";
    public static final Slot BAGUA = new Slot(null, LightCategory.BAGUA);

    public static Slot general(long lightTypeId) {
        return new Slot(lightTypeId, LightCategory.GENERAL);
    }

    public static Slot parse(String key) {
        if (BAGUA_KEY.equals(key)) {
            return BAGUA;
        }
        try {
            return general(Long.parseLong(key));
        } catch (NumberFormatException e) {
            throw ApiException.badRequest("燈種格式錯誤：" + key);
        }
    }

    public String key() {
        return lightTypeId == null ? BAGUA_KEY : String.valueOf(lightTypeId);
    }
}
