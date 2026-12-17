// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChantAsset, ChantJob, ChantSegment, ChantSlot, ChantYear } from '../api/types'
import { ConfirmProvider } from '../components/confirm'
import { buttonByText, click, flush, mount, type Mounted } from '../testing/dom'
import ChantPage, { needsPolling } from './ChantPage'

const api = vi.hoisted(() => ({
  year: vi.fn(), upload: vi.fn(), reorder: vi.fn(), exportAll: vi.fn(), exportSlot: vi.fn(), seams: vi.fn(), remove: vi.fn(),
  previewUrl: (id: number) => `/preview/${id}`, originalUrl: (id: number) => `/original/${id}`,
  fileUrl: (job: number, i: number) => `/jobs/${job}/files/${i}`,
}))
vi.mock('../api', () => ({ chant: api }))
const state = vi.hoisted(() => ({ role: 'ADMIN' }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ me: { role: state.role } }) }))
vi.mock('../lib/config', () => ({ useConfig: () => ({ currentYear: 2027 }) }))

const asset = (id: number, filename: string, extra: Partial<ChantAsset> = {}): ChantAsset => ({
  id, filename, durationMs: 1_082_000, sizeBytes: 345_000_000, codec: 'pcm_s16le', sampleRate: 48_000, channels: 2,
  recordedAt: '2027-01-10T09:30:00', fileModifiedAt: null, previewReady: true, missing: false, ...extra,
})
const segment = (id: number, filename: string, position: number): ChantSegment => ({
  id, position, asset: asset(id * 10, filename), edit: { trimStartMs: null, trimEndMs: null, cuts: [] }, editedMs: 1_082_000, joinPointsMs: [],
})
const slot = (key: string, name: string, number: number, segments: ChantSegment[] = [], extra: Partial<ChantSlot> = {}): ChantSlot => ({
  slot: key, name, number, programId: segments.length ? number : null, version: 3, joinMode: 'GAP', gapMs: 2000, fadeMs: 500, crossfadeMs: 1500,
  targetLufs: -16, manualOrder: false, intro: asset(900, '開經偈.wav', { durationMs: 70_000 }), outro: null, segments,
  totalMs: 3_000_000, lastExport: null, lastSeams: null, ...extra,
})
const doneJob: ChantJob = {
  id: 7, kind: 'EXPORT', year: 2027, status: 'DONE', progress: null, message: null, numericNames: false, allLamps: true, slots: ['1', 'BAGUA'],
  files: [
    { index: 0, name: '祈安錄頌經_民國116年.zip', sizeBytes: 60_000_000, durationMs: 0, slot: null, marks: [] },
    { index: 1, name: '01_光明燈_民國116年.mp3', sizeBytes: 50_000_000, durationMs: 3_000_000, slot: '1', marks: [] },
  ],
  createdAt: '2027-01-12T14:00:00', finishedAt: '2027-01-12T14:05:00',
}
const yearView = (extra: Partial<ChantYear> = {}): ChantYear => ({
  year: 2027,
  slots: [
    slot('1', '光明燈', 1, [segment(1, '250110_0930.WAV', 1), segment(2, '250110_1005.WAV', 2)]),
    slot('3', '太歲燈', 2),
    slot('BAGUA', '八卦轉運斗', 3),
  ],
  exports: [doneJob], audioDir: '/data/audio', storageProblem: null, ffmpeg: 'ffmpeg version 6.1.1', ...extra,
})

let m: Mounted

beforeEach(() => {
  m = mount()
  state.role = 'ADMIN'
  api.year.mockResolvedValue(yearView())
})

afterEach(() => {
  m.unmount()
  vi.clearAllMocks()
})

const render = async () => {
  await m.render(<ConfirmProvider><ChantPage /></ConfirmProvider>)
  await flush()
}

describe('頌經錄音頁', () => {
  it('每種燈一張卡片，照燈種排序，八卦轉運斗合成一張排最後', async () => {
    await render()
    expect(m.container.textContent).toContain('民國 116 年　頌經錄音')
    const cards = [...m.container.querySelectorAll('[data-testid^="slot-"]')].map((c) => c.getAttribute('aria-label'))
    expect(cards).toEqual(['光明燈', '太歲燈', '八卦轉運斗'])
    const names = [...m.container.querySelectorAll('[data-testid="segment-name"]')].map((n) => n.textContent)
    expect(names).toEqual(['250110_0930.WAV', '250110_1005.WAV'])
    expect(m.container.textContent).toContain('錄於 1/10 09:30')
    expect(m.container.textContent).toContain('開經偈.wav')
    expect(m.container.textContent).toContain('2 段 · 總長約 50 分 00 秒')
  })

  it('全部燈種匯出做完後上方列出 ZIP 與各燈 MP3，燈種卡片上只列自己那一燈的 MP3', async () => {
    const view = yearView()
    view.slots[0].lastExport = doneJob
    api.year.mockResolvedValue(view)
    await render()
    const downloads = (root: ParentNode) => [...root.querySelectorAll('a[download]')].map((a) => a.getAttribute('download')).filter((n) => !n?.endsWith('.WAV'))
    expect(downloads(m.container)).toEqual(['祈安錄頌經_民國116年.zip', '01_光明燈_民國116年.mp3', '01_光明燈_民國116年.mp3'])
    expect(downloads(m.container.querySelector('[data-testid="slot-1"]')!)).toEqual(['01_光明燈_民國116年.mp3'])
  })

  it('只有管理員看得到刪除；櫃台可以排序', async () => {
    await render()
    expect(m.container.querySelector('[aria-label="刪除第 1 段"]')).not.toBeNull()
    m.unmount()
    m = mount()
    state.role = 'STAFF'
    await render()
    expect(m.container.querySelector('[aria-label="刪除第 1 段"]')).toBeNull()
    api.reorder.mockResolvedValue(yearView().slots[0])
    await click(m.container.querySelector('[aria-label="第 2 段往上移"]')!)
    expect(api.reorder).toHaveBeenCalledWith(2027, '1', 3, [2, 1])
  })

  it('選好幾個檔時一個一個照順序上傳', async () => {
    const order: string[] = []
    api.upload.mockImplementation(async (_y: number, _s: string, file: File, progress: (f: number) => void) => {
      order.push(file.name)
      progress(0.5)
      return { slot: yearView().slots[1], segmentId: 1, duplicate: false, notice: null }
    })
    await render()
    const input = m.container.querySelector<HTMLInputElement>('[data-testid="slot-3"] input[aria-label="上傳錄音"]')!
    const files = [new File(['a'], 'ZOOM0001.WAV', { type: 'audio/wav' }), new File(['b'], 'ZOOM0002.WAV', { type: 'audio/wav' })]
    Object.defineProperty(input, 'files', { value: files })
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
    await flush()
    expect(order).toEqual(['ZOOM0001.WAV', 'ZOOM0002.WAV'])
    expect(api.upload).toHaveBeenCalledWith(2027, '3', files[0], expect.any(Function))
  })

  it('音檔資料夾不能寫或沒有 ffmpeg 時，頁面最上面說清楚', async () => {
    api.year.mockResolvedValue(yearView({ storageProblem: '音檔資料夾 /data/audio 無法寫入', ffmpeg: null }))
    await render()
    expect(m.container.textContent).toContain('音檔資料夾 /data/audio 無法寫入')
    expect(m.container.textContent).toContain('找不到 ffmpeg')
  })

  it('全部燈種一起匯出', async () => {
    api.exportAll.mockResolvedValue({ ...doneJob, status: 'QUEUED' })
    await render()
    await click(buttonByText(m.container, '全部燈種一起匯出 MP3')!)
    expect(api.exportAll).toHaveBeenCalledWith(2027, false)
  })
})

describe('什麼時候要一直重新讀', () => {
  it('有工作在跑或試聽檔還沒好', () => {
    expect(needsPolling(yearView())).toBe(false)
    expect(needsPolling(yearView({ exports: [{ ...doneJob, status: 'RUNNING' }] }))).toBe(true)
    const notReady = yearView()
    notReady.slots[0].segments[0].asset.previewReady = false
    expect(needsPolling(notReady)).toBe(true)
    expect(needsPolling({ ...notReady, ffmpeg: null })).toBe(false)
  })
})
