# 跑後端測試用的 JDK 映像：JDK 25＋ffmpeg（ChantAudioTest 用 ffmpeg 產生合成音）。
# bin/run-tests.sh 用這個檔的雜湊當 tag（temple-test-jdk:<雜湊>），這個檔沒改就不會重 build。
# 原始碼、~/.m2 都是執行時掛載進去，改程式不用重 build 這個映像。
FROM eclipse-temurin:25-jdk
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
