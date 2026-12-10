package tw.temple.admin.config;

import java.io.IOException;
import java.time.Duration;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    /**
     * Vite 產出的 assets/ 檔名帶內容雜湊，內容變了檔名就變，可以讓瀏覽器快取一年不再問。
     * 沒設的話 Spring Security 預設對每個回應都下 no-store，列印頁每開一次分頁就重新下載 JS、CSS 與字型。
     */
    static final CacheControl HASHED_ASSETS = CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable();
    /** fonts/ 是列印用的霞鶩文楷（5.5MB，檔名固定），快取 30 天；換字型時請換檔名。 */
    static final CacheControl FONTS = CacheControl.maxAge(Duration.ofDays(30)).cachePublic();

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        // 比 /** 具體，先比對；找不到檔案照樣 404，不會落到 index.html。index.html 與 API 維持不快取。
        registry.addResourceHandler("/assets/**").addResourceLocations("classpath:/static/assets/").setCacheControl(HASHED_ASSETS);
        registry.addResourceHandler("/fonts/**").addResourceLocations("classpath:/static/fonts/").setCacheControl(FONTS);
        // index.html（含 SPA 路由的回退與「/」）不能快取：jar 裡檔案的 Last-Modified 固定是 1980 年，
        // 瀏覽器會自己推算成可以快取好幾年，部署新版後還拿舊的 index.html、引用已經不存在的 assets 檔。
        registry.addResourceHandler("/**")
            .addResourceLocations("classpath:/static/")
            .setCacheControl(CacheControl.noStore())
            .resourceChain(true)
            .addResolver(new PathResourceResolver() {
                @Override
                protected Resource getResource(String resourcePath, Resource location) throws IOException {
                    Resource requested = location.createRelative(resourcePath);
                    if (requested.exists() && requested.isReadable()) {
                        return requested;
                    }
                    if (resourcePath.startsWith("api/") || isMissingAsset(resourcePath)) {
                        return null;
                    }
                    Resource index = new ClassPathResource("/static/index.html");
                    return index.exists() ? index : null;
                }
            });
    }

    /** Vite 的產出只有 assets/、fonts/ 兩個目錄和根目錄的檔案；SPA 路由都是不帶副檔名的多段路徑。 */
    private static boolean isMissingAsset(String path) {
        return path.startsWith("assets/") || path.startsWith("fonts/") || (!path.contains("/") && path.contains("."));
    }
}
