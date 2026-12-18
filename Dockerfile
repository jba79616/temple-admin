# syntax=docker/dockerfile:1
# 整個系統一個映像：Node 22 建前端 → JDK 25 + Maven wrapper 打包 jar → JRE 25 執行。
# PDF 用 Playwright 自己的 Chromium（Linux arm64 沒有 Google Chrome），TEMPLE_PDF_CHANNELS=chromium。

FROM node:22-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/ ./
# vite.config.ts 的 outDir 是 ../backend/src/main/resources/static
RUN npm run build

FROM eclipse-temurin:25-jdk-noble AS backend
WORKDIR /src/backend
COPY backend/mvnw backend/pom.xml ./
COPY backend/.mvn .mvn
RUN --mount=type=cache,target=/root/.m2 \
    ./mvnw -B -q dependency:go-offline \
 && ./mvnw -B -q dependency:copy-dependencies -DincludeScope=runtime \
      -DincludeGroupIds=com.microsoft.playwright,com.google.code.gson,org.java-websocket,org.jspecify \
      -DoutputDirectory=/playwright-lib
COPY backend/src src
COPY --from=frontend /src/backend/src/main/resources/static src/main/resources/static
RUN --mount=type=cache,target=/root/.m2 \
    ./mvnw -B -q -Dmaven.test.skip=true package \
 && java -Djarmode=tools -jar target/temple-admin-*.jar extract --layers --launcher --destination /app

FROM eclipse-temurin:25-jre-noble
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    TZ=Asia/Taipei \
    PORT=8080 \
    TEMPLE_PDF_CHANNELS=chromium
# 這層只跟著 pom 的 Playwright 版本變：Chromium 與它的系統套件、中文字型（Noto Sans TC 等）。
# libatomic1 給 Playwright driver 內附的 node（安裝和執行時都要）。
COPY --from=backend /playwright-lib /tmp/playwright-lib
RUN apt-get update \
 && apt-get install -y --no-install-recommends libatomic1 fonts-noto-cjk \
 && java -cp '/tmp/playwright-lib/*' com.microsoft.playwright.CLI install --with-deps --no-shell chromium \
 && rm -rf /var/lib/apt/lists/* /tmp/playwright-lib \
 && useradd --system --create-home --uid 10001 temple
# 頌經錄音：ffmpeg（轉檔、統一音量、接段）。另一層，才不會跟著 Chromium 那層重建；Ubuntu noble 的 ffmpeg 6.1。
# /data/audio 是音檔資料夾，docker-compose 會把主機的 TEMPLE_AUDIO_DIR bind mount 到這裡（容器使用者 uid 10001 要能寫）。
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data/audio && chown temple:temple /data/audio
ENV TEMPLE_AUDIO_DIR=/data/audio
# 申報單掃描匯入：/data/scans 放上傳的掃描檔（含個資，保留天數到了自動刪），docker-compose 把主機的 TEMPLE_SCAN_DIR bind mount 到這裡。
RUN mkdir -p /data/scans && chown temple:temple /data/scans
ENV TEMPLE_SCAN_DIR=/data/scans
WORKDIR /app
COPY --from=backend /app/dependencies/ ./
COPY --from=backend /app/spring-boot-loader/ ./
COPY --from=backend /app/snapshot-dependencies/ ./
COPY --from=backend /app/application/ ./
USER temple
EXPOSE 8080
# Java 堆積最多用容器記憶體上限的 30%（docker-compose 的 mem_limit 4g → 約 1.2GB），其餘留給轉 PDF 的 Chromium 與 OpenCV。
# 2026-12-19 實測：申報單（全部的人）828 頁伺服器 PDF 尖峰約 3.1GB、310 頁掃描辨識約 2.5GB，都在 4GB 內。
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=30", "org.springframework.boot.loader.launch.JarLauncher"]
