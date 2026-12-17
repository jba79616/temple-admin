import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { login } from './helpers'

/**
 * 頌經錄音：上傳三段音量差很多的合成音（測試自己產生的正弦波 WAV，不是真的錄音）→ 自動排序、↑↓ → 匯出這一燈與全部燈種 → 下載，
 * 檢查檔名、ID3 標題、長度，並用 ffmpeg 量每一段的響度都在 -16 ±1 LU。
 * 量響度要 ffmpeg：E2E_FFMPEG 是指令前綴（例如 "docker run --rm -v $PWD:$PWD temple-admin:chant-new ffmpeg"），沒設就用 PATH 上的 ffmpeg。
 * 用「目前年度＋1」的光明燈，開始前把那一格的錄音清掉（會真的刪資料，只能對測試資料庫跑）。
 */

const SECONDS = 6
const RATE = 44_100

/** 單聲道 16-bit PCM WAV：頻率 hz、振幅 volume（0～1）。 */
function wav(hz: number, volume: number): Buffer {
  const n = SECONDS * RATE
  const buf = Buffer.alloc(44 + n * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8)
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34)
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / RATE) * volume * 32_000), 44 + i * 2)
  return buf
}

/** ID3v2.3 的 TIT2（標題），UTF-16 帶 BOM 或 ISO-8859-1。 */
function id3Title(file: Buffer): string | null {
  if (file.subarray(0, 3).toString('latin1') !== 'ID3') return null
  const size = (file[6] << 21) | (file[7] << 14) | (file[8] << 7) | file[9]
  let p = 10
  while (p + 10 < 10 + size) {
    const id = file.subarray(p, p + 4).toString('latin1')
    const len = file.readUInt32BE(p + 4)
    if (len === 0) break
    if (id === 'TIT2') {
      const body = file.subarray(p + 11, p + 10 + len)
      return file[p + 10] === 1 ? new TextDecoder('utf-16').decode(body).replace(/\0+$/, '') : body.toString('latin1').replace(/\0+$/, '')
    }
    p += 10 + len
  }
  return null
}

/** ebur128 的整合響度；結果印在 stderr。 */
function measure(file: string, from: number, length: number): number {
  const prefix = (process.env.E2E_FFMPEG ?? 'ffmpeg').split(' ')
  const r = spawnSync(prefix[0], [...prefix.slice(1), '-nostdin', '-hide_banner', '-nostats', '-ss', String(from), '-t', String(length),
    '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' })
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`
  const values = [...text.matchAll(/^\s*I:\s+(-?[\d.]+) LUFS/gm)].map((m) => Number(m[1]))
  if (r.status !== 0 || values.length === 0) throw new Error(`量響度需要 ffmpeg（E2E_FFMPEG）：${r.error?.message ?? text.slice(-500)}`)
  return values.at(-1)!
}

async function clearSlot(page: Page, year: number, slot: string) {
  const view = await (await page.request.get(`/api/chant/years/${year}`)).json() as { slots: { slot: string; version: number; segments: { id: number }[] }[] }
  let s = view.slots.find((x) => x.slot === slot)!
  for (const seg of s.segments) {
    const res = await page.request.delete(`/api/chant/segments/${seg.id}?version=${s.version}`)
    expect(res.ok()).toBe(true)
    s = await res.json()
  }
  if (s.segments.length === 0 && s.version >= 0) {
    // 段間接法回到預設，片頭片尾拿掉（樣板會帶到別的年度，測試用的那一年自己清乾淨）
    const view2 = await (await page.request.get(`/api/chant/years/${year}`)).json() as { slots: { slot: string; version: number; programId: number | null }[] }
    const cur = view2.slots.find((x) => x.slot === slot)!
    if (cur.programId !== null) {
      const res = await page.request.put(`/api/chant/years/${year}/slots/${slot}/settings`, {
        data: { version: cur.version, joinMode: 'GAP', gapMs: 2000, fadeMs: 500, crossfadeMs: 1500 },
      })
      expect(res.ok()).toBe(true)
      let v = (await res.json()).version as number
      for (const part of ['intro', 'outro']) {
        const r = await page.request.delete(`/api/chant/years/${year}/slots/${slot}/${part}?version=${v}`)
        expect(r.ok()).toBe(true)
        v = (await r.json()).version
      }
    }
  }
}

test('upload three tones of different loudness, reorder, export and download normalized MP3s', async ({ page }, info) => {
  test.setTimeout(240_000)
  await login(page)
  const configs = await (await page.request.get('/api/configs')).json() as { key: string; value: string }[]
  const year = Number(configs.find((c) => c.key === 'current_year')!.value) + 1
  const roc = year - 1911
  const types = await (await page.request.get('/api/light-types')).json() as { id: number; name: string }[]
  const slot = String(types.find((t) => t.name === '光明燈')!.id)
  await clearSlot(page, year, slot)

  await page.goto('/chant')
  await page.getByRole('combobox', { name: '年度' }).click()
  await page.getByRole('option', { name: `民國 ${roc} 年` }).click()
  await expect(page.getByRole('heading', { name: `民國 ${roc} 年　頌經錄音` })).toBeVisible()
  const card = page.getByTestId(`slot-${slot}`)
  await expect(card).toContainText('還沒有錄音')

  // 檔名故意不照順序選：10 是最小聲、2 最大聲、3 中間
  await card.getByLabel('上傳錄音').setInputFiles([
    { name: 'ZOOM0010.WAV', mimeType: 'audio/wav', buffer: wav(220, 0.02) },
    { name: 'ZOOM0002.WAV', mimeType: 'audio/wav', buffer: wav(260, 0.6) },
    { name: 'ZOOM0003.WAV', mimeType: 'audio/wav', buffer: wav(240, 0.12) },
  ])
  const names = card.getByTestId('segment-name')
  await expect(names).toHaveText(['ZOOM0002.WAV', 'ZOOM0003.WAV', 'ZOOM0010.WAV'])
  await expect(card).toContainText(`3 段 · 總長約 22 秒`)

  // ↑↓ 調順序，再改回自動排序
  await card.getByRole('button', { name: '第 3 段往上移' }).click()
  await expect(names).toHaveText(['ZOOM0002.WAV', 'ZOOM0010.WAV', 'ZOOM0003.WAV'])
  await card.getByRole('button', { name: '改回自動排序' }).click()
  await expect(names).toHaveText(['ZOOM0002.WAV', 'ZOOM0003.WAV', 'ZOOM0010.WAV'])

  // 同一個檔再傳一次：提示並略過
  await card.getByLabel('上傳錄音').setInputFiles([{ name: 'ZOOM0003.WAV', mimeType: 'audio/wav', buffer: wav(240, 0.12) }])
  await page.getByRole('button', { name: '還是上傳' }).click()
  await expect(page.getByText('已經上傳過了，沒有重複加入')).toBeVisible()
  await expect(names).toHaveCount(3)

  // 試聽檔好了才能剪輯與試聽
  await expect(card.getByRole('button', { name: '試聽第 1 段' })).toBeEnabled({ timeout: 30_000 })

  // 匯出這一燈 → 下載 MP3
  await card.getByRole('button', { name: '匯出這一燈' }).click()
  const mp3Name = new RegExp(`^\\d{2}_光明燈_民國${roc}年\\.mp3`)
  const link = card.getByRole('link', { name: mp3Name })
  await expect(link).toBeVisible({ timeout: 120_000 })
  const download = await Promise.all([page.waitForEvent('download'), link.click()]).then(([d]) => d)
  expect(download.suggestedFilename()).toMatch(mp3Name)
  const dir = path.join(info.outputDir, 'chant')
  mkdirSync(dir, { recursive: true })
  const file = path.join(dir, download.suggestedFilename())
  await download.saveAs(file)
  const bytes = readFileSync(file)
  expect(id3Title(bytes)).toBe(`光明燈 頌經 民國${roc}年`)
  // 6 秒 ×3 加 2 個 2 秒的間隔；128k CBR 約 16 KB／秒
  expect(bytes.length).toBeGreaterThan(20 * 15_000)
  expect(bytes.length).toBeLessThan(24 * 17_000)
  // 每段（避開 0.5 秒淡入淡出）都調到 -16 ±1 LU；原始音量差了 30 dB 左右
  for (const start of [0.6, 8.6, 16.6]) {
    expect(Math.abs(measure(file, start, 4.8) - -16)).toBeLessThanOrEqual(1)
  }

  // 全部燈種一起匯出 → ZIP
  await page.getByRole('button', { name: '全部燈種一起匯出 MP3' }).click()
  const zipLink = page.getByRole('link', { name: new RegExp(`祈安錄頌經_民國${roc}年\\.zip`) })
  await expect(zipLink).toBeVisible({ timeout: 120_000 })
  const zip = await Promise.all([page.waitForEvent('download'), zipLink.click()]).then(([d]) => d)
  expect(zip.suggestedFilename()).toBe(`祈安錄頌經_民國${roc}年.zip`)
  const zipFile = path.join(dir, zip.suggestedFilename())
  await zip.saveAs(zipFile)
  const zipBytes = readFileSync(zipFile)
  expect(zipBytes.subarray(0, 2).toString('latin1')).toBe('PK')
  expect(zipBytes.includes(Buffer.from(`祈安錄頌經_民國${roc}年/${download.suggestedFilename()}`, 'utf8'))).toBe(true)
})
