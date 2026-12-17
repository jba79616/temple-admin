package tw.temple.admin.scan;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import tw.temple.admin.order.OrderDtos.ItemInput;
import tw.temple.admin.scan.omr.MmRect;

public final class ScanDtos {

    private ScanDtos() {
    }

    /** 紙上的矩形（mm，A4 左上角為原點） */
    public record Rect(@NotNull Double x, @NotNull Double y, @NotNull Double w, @NotNull Double h) {
        public MmRect mm() {
            return new MmRect(x, y, w, h);
        }

        public static Rect of(MmRect r) {
            return new Rect(round(r.x()), round(r.y()), round(r.w()), round(r.h()));
        }

        private static double round(double v) {
            return Math.round(v * 100) / 100.0;
        }
    }

    /** 一個勾選框：勾了代表這位成員要安哪一種燈 */
    public record SnapBox(@NotNull Long lightTypeId, @NotNull @Valid Rect rect) {
    }

    /**
     * 申報單的一列：印好的成員（memberId）或給新成員手寫的空白列（newSlot 1、2、3）。
     * write 是手寫的格子（姓名、性別、生辰）、area 是確認畫面放大顯示的範圍，只有空白列有。
     */
    public record SnapRow(Long memberId, Integer newSlot, @NotNull List<@Valid SnapBox> boxes, List<@Valid Rect> write, @Valid Rect area) {
    }

    /** newRows：一般燈申報單這戶最後一頁印了幾列新成員空白列（0～3；只用最後一頁剩下的空間，不另外換頁），其他頁是 null */
    public record SnapPage(@Min(1) int page, @NotNull List<@Valid SnapRow> rows, @Min(0) @Max(3) Integer newRows) {
    }

    public record HouseholdSnapshot(@NotNull Long householdId, @NotEmpty @Size(max = 99) List<@Valid SnapPage> pages) {
    }

    /** 哪一張單：GENERAL 參加安斗申報單（光明、文昌、太歲勾選框）、BAGUA 八卦轉運斗單（手寫斗型編號，人看圖選） */
    public enum FormKind { GENERAL, BAGUA }

    /** 列印頁送來的快照：year 是這批單子要登記的年度；kind 沒給當 GENERAL */
    public record RegisterFormsRequest(@Min(1990) @Max(2100) int year, @Min(1) int layoutVersion, FormKind kind,
                                       @NotNull @Size(max = 5000) List<@Valid HouseholdSnapshot> households) {
        public FormKind kindOrGeneral() {
            return kind == null ? FormKind.GENERAL : kind;
        }
    }

    public record RegisteredForm(Long householdId, int householdNumber, int version) {
    }

    public record FormPrintView(Long id, int year, Long householdId, int householdNumber, int version, int layoutVersion, String kind,
                                int pageCount, List<SnapPage> pages, OffsetDateTime createdAt) {
    }

    /** 一個框的判讀：CHECKED 有勾、EMPTY 沒勾、UNCERTAIN 不確定（reason：faint、cross、filled、strike、scribble） */
    public record BoxResult(Long lightTypeId, String state, String reason, double dark, Rect rect) {
    }

    /** 一列的判讀；ink 是空白列的手寫格有沒有字 */
    public record RowResult(Long memberId, Integer newSlot, List<BoxResult> boxes, Boolean ink, Rect area) {
    }

    public record BatchSummary(Long id, String fileNames, LocalDate formDate, int pageCount, int processedPages, String status,
                               String error, OffsetDateTime createdAt, String createdBy, boolean filesDeleted, LocalDate deleteOn,
                               int households, int confirmed, int skipped, int pending, int problemPages) {
    }

    public record PageView(Long id, int pageIndex, String status, String problem, String qrText, boolean aligned, boolean manual,
                           Long draftId, Long householdId, Integer householdNumber, String headName, Integer pageNo, Integer pageTotal,
                           boolean hasImage, int uncertain) {
    }

    public record DraftSummary(Long id, Long householdId, Integer householdNumber, String headName, int year, String status,
                               Long orderId, int pages, Integer pageTotal, List<Integer> missingPages, int duplicatePages,
                               boolean manual, int checked, int uncertain, int newRowsWithInk, int baguaWritten, List<String> warnings) {
    }

    public record BatchDetail(BatchSummary batch, List<DraftSummary> drafts, List<PageView> pages) {
    }

    /** kind：這頁是哪一張單（GENERAL／BAGUA），手動指定又沒有快照時是 null */
    public record DraftPage(Long pageId, int pageIndex, Integer pageNo, Integer pageTotal, String kind, boolean aligned, boolean manual,
                            boolean duplicate, boolean hasImage, List<RowResult> rows) {
    }

    public record ExistingOrder(Long id, String kind, LocalDate registeredOn, int totalDue) {
    }

    public record DraftDetail(DraftSummary summary, Long batchId, LocalDate formDate, List<DraftPage> pages,
                              List<ExistingOrder> existingOrders, Long prevId, Long nextId, int position, int total) {
    }

    /** kind 沒給：用這戶最新印的那一份（不分一般或八卦斗） */
    public record AssignRequest(@NotNull Long householdId, @Min(1) @Max(99) Integer pageNo, FormKind kind) {
    }

    /** 確認畫面打的新成員（照手寫）與要安的燈 */
    public record NewMemberInput(@NotBlank @Size(max = 50) String name, String gender, String birthGanzhi, Integer birthMonth,
                                 Boolean birthMonthIsLeap, Integer birthDay, String birthHourBranch, List<Long> lightTypeIds) {
    }

    public record ConfirmRequest(LocalDate registeredOn, @NotNull List<@Valid ItemInput> items,
                                 List<@Valid NewMemberInput> newMembers) {
    }

    public record ConfirmResult(Long draftId, Long orderId, int totalDue, List<Long> newMemberIds) {
    }
}
