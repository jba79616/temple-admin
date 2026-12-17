package tw.temple.admin.scan;

import java.time.OffsetDateTime;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import tw.temple.admin.config.TempleClock;
import tw.temple.admin.systemconfig.ConfigService;

/**
 * 掃描檔含個資：上傳後保留「設定 → 掃描檔保留天數」（預設 90 天），每天凌晨 3:30 和開機時把到期的整批檔案刪掉。
 * 只刪資料夾裡的 PDF 和影像；辨識結果、草稿、開好的單都留著。
 */
@Configuration
@EnableScheduling
public class ScanRetention {

    private static final Logger log = LoggerFactory.getLogger(ScanRetention.class);

    private final ScanBatchRepository batches;
    private final ScanPageRepository pages;
    private final ScanStorage storage;
    private final ConfigService config;
    private final TempleClock clock;

    public ScanRetention(ScanBatchRepository batches, ScanPageRepository pages, ScanStorage storage, ConfigService config, TempleClock clock) {
        this.batches = batches;
        this.pages = pages;
        this.storage = storage;
        this.config = config;
        this.clock = clock;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        purge();
    }

    @Scheduled(cron = "0 30 3 * * *", zone = "${temple.zone:Asia/Taipei}")
    public void nightly() {
        purge();
    }

    /** 回傳刪了幾批 */
    @Transactional
    public int purge() {
        OffsetDateTime now = clock.now();
        OffsetDateTime before = now.minusDays(config.scanRetentionDays());
        int n = 0;
        for (ScanBatch b : batches.findByFilesDeletedAtIsNullAndCreatedAtBefore(before)) {
            if (b.getStatus() == ScanBatch.Status.PROCESSING) {
                continue;
            }
            try {
                storage.deleteBatch(b.getId());
                pages.clearImages(b.getId());
                b.filesDeleted(now);
                n++;
            } catch (RuntimeException e) {
                log.warn("刪除第 {} 批掃描檔失敗", b.getId(), e);
            }
        }
        if (n > 0) {
            log.info("已刪除 {} 批超過 {} 天的掃描檔", n, config.scanRetentionDays());
        }
        return n;
    }
}
