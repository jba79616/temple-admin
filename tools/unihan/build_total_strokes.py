"""從 Unicode Unihan 的 kTotalStrokes 產生頌經名冊排序用的筆畫表（backend/src/main/resources/unihan/total-strokes.bin）。

用法：
  curl -LO https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip && unzip Unihan.zip Unihan_IRGSources.txt
  python3 -I tools/unihan/build_total_strokes.py Unihan_IRGSources.txt backend/src/main/resources/unihan/total-strokes.bin

kTotalStrokes 有兩個值時，第一個是 zh-Hans、第二個是 zh-Hant（UAX #38），這裡取台灣用的第二個。
檔案格式（big-endian）：'UTS1'、Unicode 版本字串（UTF-8，前面一個 byte 長度）、區塊數 int32，
每個區塊 起始碼位 int32、長度 int32、每個碼位一個 byte 的筆畫數（0 表示 Unihan 沒有這個字的筆畫）。
碼位相隔超過 GAP 就切新區塊，沒有資料的空洞不佔空間。
"""
import re
import struct
import sys

GAP = 256


def main(src, dst):
    strokes = {}
    version = ''
    with open(src, encoding='utf-8') as f:
        for line in f:
            if line.startswith('#'):
                m = re.match(r'# Unicode Version (\S+)', line)
                if m:
                    version = m.group(1)
                continue
            parts = line.rstrip('\n').split('\t')
            if len(parts) == 3 and parts[1] == 'kTotalStrokes':
                values = [int(v) for v in parts[2].split()]
                value = values[1] if len(values) > 1 else values[0]
                if not 0 < value < 256:
                    raise SystemExit(f'unexpected stroke count {parts}')
                strokes[int(parts[0][2:], 16)] = value
    if not version:
        raise SystemExit('no Unicode version line in ' + src)
    blocks = []
    for cp in sorted(strokes):
        if blocks and cp - (blocks[-1][0] + len(blocks[-1][1])) <= GAP:
            start, data = blocks[-1]
            data.extend([0] * (cp - start - len(data)))
            data.append(strokes[cp])
        else:
            blocks.append((cp, bytearray([strokes[cp]])))
    v = version.encode()
    with open(dst, 'wb') as out:
        out.write(b'UTS1' + bytes([len(v)]) + v + struct.pack('>i', len(blocks)))
        for start, data in blocks:
            out.write(struct.pack('>ii', start, len(data)))
            out.write(data)
    print(f'Unicode {version}: {len(strokes)} characters in {len(blocks)} blocks -> {dst}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
