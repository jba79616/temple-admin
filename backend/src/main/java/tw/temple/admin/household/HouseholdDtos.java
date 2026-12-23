package tw.temple.admin.household;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;

public final class HouseholdDtos {

    private HouseholdDtos() {
    }

    public record MemberInput(@NotBlank @Size(max = 50) String name, String gender, @Size(max = 10) String city,
                              @Size(max = 10) String district, @Size(max = 200) String address, @Size(max = 20) String phone,
                              String birthGanzhi, Integer birthMonth, Boolean birthMonthIsLeap, Integer birthDay,
                              String birthHourBranch, Integer sortOrder) {

        public MemberFields toFields() {
            return new MemberFields(name.trim(), blankToNull(gender), blankToNull(city), blankToNull(district),
                blankToNull(address), blankToNull(phone), blankToNull(birthGanzhi), birthMonth,
                Boolean.TRUE.equals(birthMonthIsLeap), birthDay, blankToNull(birthHourBranch), sortOrder);
        }
    }

    /**
     * douHeadName：申報單的斗首，空白＝用戶長。
     * head 與 others 只在新增戶時用：head 是第一位成員（自動設為戶長），others 是同一次存檔一起建立的其他成員，依序排在戶長後面。
     */
    public record HouseholdInput(@Size(max = 10) String city, @Size(max = 10) String district, @Size(max = 200) String address,
                                 @Size(max = 20) String phone, @Size(max = 100) String contactNote, String notes,
                                 @Valid MemberInput head, @Size(max = 50) String douHeadName,
                                 @Size(max = 50) List<@Valid MemberInput> others) {

        public HouseholdInput(String city, String district, String address, String phone, String contactNote, String notes,
                              MemberInput head, String douHeadName) {
            this(city, district, address, phone, contactNote, notes, head, douHeadName, null);
        }

        /** 沒有斗首（用戶長）時的簡寫。 */
        public HouseholdInput(String city, String district, String address, String phone, String contactNote, String notes,
                              MemberInput head) {
            this(city, district, address, phone, contactNote, notes, head, null);
        }

        public HouseholdFields toFields() {
            return new HouseholdFields(blankToNull(city), blankToNull(district), blankToNull(address), blankToNull(phone),
                blankToNull(contactNote), blankToNull(notes), blankToNull(douHeadName));
        }
    }

    /** matchNote：搜尋時符合的是戶長以外的成員（姓名或成員自己的地址）時，說明是哪一位，例如「成員 林志偉住 臺北市大同區…」。 */
    public record HouseholdSummary(Long id, Integer householdNumber, String headName, String cityDistrict, String address,
                                   int memberCount, long lanternCount, String phone, String matchNote) {
    }

    public record MemberView(Long id, Long householdId, String name, String gender, boolean head, int sortOrder, String city,
                             String district, String address, String phone, String birthGanzhi, String birthBranch,
                             Integer birthMonth, boolean birthMonthIsLeap, Integer birthDay, String birthHourBranch,
                             String zodiac, String taisui, String birthText, boolean deleted) {
    }

    public record RecordView(Long memberId, Long lightTypeId, int unitPrice) {
    }

    /** 戶頁「照去年」用：{@code year} 是去年（資料來源的年度），紀錄只有這戶現在在籍成員的，不分當時掛在哪一戶。 */
    public record LastYearView(int year, List<RecordView> records) {
    }

    /** withHousehold：跟著整戶一起刪的，復原整戶時會一起回來。 */
    public record DeletedMemberView(Long id, String name, String gender, String birthText, OffsetDateTime deletedAt, String deleteReason,
                                    boolean withHousehold) {
    }

    /** headName：整戶已刪除時是刪除前的戶長；deletedAt 有值就是整戶已刪除。 */
    public record HouseholdDetail(Long id, Integer householdNumber, String city, String district, String address, String phone,
                                  String contactNote, String notes, String douHeadName, int year, List<MemberView> members,
                                  List<RecordView> records, List<DeletedMemberView> deletedMembers, String headName,
                                  OffsetDateTime deletedAt, String deleteReason) {
    }

    public record DeleteMemberRequest(@NotBlank @Size(max = 100) String reason, Long newHeadId) {
    }

    public record DeleteHouseholdRequest(@NotBlank @Size(max = 100) String reason) {
    }

    /** 某個安燈年度的有效燈數與收款；payments 是收款筆數，amount 是合計。 */
    public record YearActivity(int year, long lanterns, long payments, long amount) {
    }

    /** 刪除整戶前的提醒：會一起刪的在籍成員數、今年（系統年度與日曆年取早的）起每年的燈與收款。 */
    public record HouseholdDeletePreview(int memberCount, List<YearActivity> years) {
    }

    public record MoveMemberRequest(@NotNull Long householdId) {
    }

    static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
