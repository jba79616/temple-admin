package tw.temple.admin.order;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import tw.temple.admin.common.Amounts;
import tw.temple.admin.light.LightCategory;

public final class OrderDtos {

    private OrderDtos() {
    }

    public record ItemInput(@NotNull Long memberId, @NotNull Long lightTypeId, @NotNull ItemAction action,
                            @PositiveOrZero @Max(Amounts.MAX) Integer unitPrice,
                            @Size(max = 100) String overrideReason) {
    }

    public record CreateOrderRequest(Integer year, @NotNull Long householdId, LocalDate registeredOn, LocalDate receivedOn,
                                     @Size(max = 200) String note, @NotEmpty List<@Valid ItemInput> items) {
    }

    public record CreateCorrectionRequest(Long householdId, LocalDate registeredOn, LocalDate receivedOn,
                                          @NotBlank @Size(max = 200) String reason, @NotNull Settlement settlement,
                                          @NotEmpty List<@Valid ItemInput> items) {
    }

    public record VoidRequest(@NotBlank @Size(max = 200) String reason) {
    }

    /** lightCategory 讓單據頁知道這張單有沒有八卦斗（要不要顯示「列印本單八卦小卡」）。 */
    public record ItemView(Long id, Long memberId, String memberName, Long lightTypeId, String lightTypeName, LightCategory lightCategory,
                           ItemAction action, int unitPrice, String overrideReason, boolean reversal, OffsetDateTime createdAt) {
    }

    public record PaymentView(Long id, PaymentKind kind, int amount, LocalDate receivedOn, LocalDate postedOn, String receivedBy,
                              String note, OffsetDateTime createdAt) {
    }

    public record OrderView(Long id, OrderKind kind, OrderStatus status, int year, Long householdId, Integer householdNumber,
                            String headName, LocalDate registeredOn, LocalDate postedOn, int totalDue, long paid, long balance,
                            Long correctsOrderId, List<Long> correctedByOrderIds, String note, String createdBy,
                            OffsetDateTime createdAt, String voidedBy, OffsetDateTime voidedAt, String voidReason, boolean closed,
                            List<ItemView> items, List<PaymentView> payments) {
    }
}
