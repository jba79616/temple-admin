package tw.temple.admin.order;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import tw.temple.admin.household.Household;
import tw.temple.admin.household.HouseholdDtos.RecordView;
import tw.temple.admin.household.HouseholdDtos.YearActivity;
import tw.temple.admin.household.HouseholdLightRecords;
import tw.temple.admin.order.AnnualLightRecordRepository.YearCount;
import tw.temple.admin.order.PaymentRepository.YearPayments;

@Component
class AnnualHouseholdLightRecords implements HouseholdLightRecords {

    private final AnnualLightRecordRepository records;
    private final PaymentRepository payments;

    AnnualHouseholdLightRecords(AnnualLightRecordRepository records, PaymentRepository payments) {
        this.records = records;
        this.payments = payments;
    }

    @Override
    public long countActive(Long householdId, int year) {
        return records.countByHouseholdIdAndYearAndActiveTrueAndMemberDeletedAtIsNull(householdId, year);
    }

    @Override
    public List<RecordView> activeRecords(Long householdId, int year) {
        return records.findByHouseholdIdAndYearAndActiveTrue(householdId, year).stream()
            .map(r -> new RecordView(r.getMember().getId(), r.getLightType().getId(), r.getUnitPrice()))
            .toList();
    }

    @Override
    public List<RecordView> activeRecordsOfMembers(Collection<Long> memberIds, int year) {
        if (memberIds.isEmpty()) {
            return List.of();
        }
        return records.findByYearAndMemberIdInAndActiveTrue(year, memberIds).stream()
            .map(r -> new RecordView(r.getMember().getId(), r.getLightType().getId(), r.getUnitPrice()))
            .toList();
    }

    @Override
    public List<YearActivity> activitySince(Long householdId, int fromYear) {
        Map<Integer, Long> lanterns = records.countActiveByYearSince(householdId, fromYear).stream()
            .collect(Collectors.toMap(YearCount::year, YearCount::count));
        Map<Integer, YearPayments> paid = payments.sumByYearSince(householdId, fromYear).stream()
            .collect(Collectors.toMap(YearPayments::year, Function.identity()));
        return Stream.concat(lanterns.keySet().stream(), paid.keySet().stream()).distinct().sorted()
            .map(year -> {
                YearPayments p = paid.get(year);
                return new YearActivity(year, lanterns.getOrDefault(year, 0L), p == null ? 0 : p.count(), p == null ? 0 : p.amount());
            })
            .toList();
    }

    @Override
    public void moveActiveRecordsOfMember(Long memberId, int year, Household target) {
        for (AnnualLightRecord record : records.findByMemberIdAndYearAndActiveTrue(memberId, year)) {
            record.moveTo(target);
            records.save(record);
        }
    }
}
