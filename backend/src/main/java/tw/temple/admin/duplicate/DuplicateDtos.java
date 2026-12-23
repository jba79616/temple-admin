package tw.temple.admin.duplicate;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class DuplicateDtos {

    private DuplicateDtos() {
    }

    /** LIKELY 很可能（有同姓名同生辰的）、POSSIBLE 可能（只有同姓名同地址）。 */
    public enum Level { LIKELY, POSSIBLE }

    public enum ReasonKind { BIRTH, ADDRESS }

    /** 這幾位姓名相同，而且生辰年月日（或住址）也相同。 */
    public record Reason(ReasonKind kind, List<Long> memberIds) {
    }

    public record YearLanterns(int year, List<String> lanterns) {
    }

    /** lanterns：目前年度在前；系統年度已調成明年時，日曆上今年的也列。 */
    public record Person(Long id, Long householdId, Integer householdNumber, String headName, String name, String gender, boolean head,
                         String cityDistrict, String address, String phone, String birthText, List<YearLanterns> lanterns) {
    }

    /** key 是這一組現在的資料的雜湊，標「不是重複」時帶回來，資料變了就不收。 */
    public record Group(String key, Level level, List<Reason> reasons, List<Person> people) {
    }

    public record DismissRequest(@NotBlank String key) {
    }

    public record UndoDismissRequest(@NotEmpty @Size(max = 200) List<@NotNull Long> memberIds) {
    }

    public record CheckPerson(@NotNull @Size(max = 50) String name, String birthGanzhi, Integer birthMonth, Boolean birthMonthIsLeap,
                              Integer birthDay) {
    }

    /** memberId：正在修改的那位，自己不算重複。 */
    public record CheckRequest(Long memberId, @NotNull @Size(max = 60) List<@Valid CheckPerson> people) {
    }

    /** name 是正要存的人；people 是已經在籍、同姓名同生辰的人。 */
    public record Match(String name, List<Person> people) {
    }
}
