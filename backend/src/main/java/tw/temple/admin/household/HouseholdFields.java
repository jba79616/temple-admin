package tw.temple.admin.household;

/** douHeadName：申報單的斗首，null 表示用本戶戶長。 */
public record HouseholdFields(String city, String district, String address, String phone, String contactNote, String notes,
                              String douHeadName) {
}
