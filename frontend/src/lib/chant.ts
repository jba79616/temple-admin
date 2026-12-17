import type { ChantJob, ChantSegment, EditList, TimeRange } from '../api/types'
import { rocYear } from './roc'

/**
 * 頌經錄音畫面用的小工具。這裡只有時間、清單與文字的計算，不碰音訊本身（音訊都由後端 ffmpeg 處理）。
 * 剪輯清單的規則跟後端 EditList 一樣；畫面先算給人看，存檔時以後端整理過的為準。
 */

export const EMPTY_EDIT: EditList = { trimStartMs: null, trimEndMs: null, cuts: [] }
/** 跟後端一樣：剪完至少要留 1 秒 */
export const MIN_KEPT_MS = 1000

const pad = (n: number) => String(n).padStart(2, '0')

/** 「18 分 02 秒」「45 秒」「1 小時 02 分」 */
export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h} 小時 ${pad(m)} 分`
  if (m > 0) return `${m} 分 ${pad(s)} 秒`
  return `${s} 秒`
}

/** 編輯畫面的時間：「1:02.5」「1:02:03.0」 */
export function formatClock(ms: number): string {
  const tenths = Math.max(0, Math.round(ms / 100))
  const t = tenths % 10
  const total = Math.floor(tenths / 10)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}.${t}` : `${m}:${pad(s)}.${t}`
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** 錄音時間「錄於 1/10 09:30」；跨年時加民國年。沒有錄音時間回空字串。 */
export function recordedLabel(iso: string | null, year?: number): string {
  if (!iso) return ''
  const d = new Date(iso)
  const date = `${d.getMonth() + 1}/${d.getDate()}`
  const prefix = year !== undefined && d.getFullYear() !== year && d.getFullYear() !== year - 1 ? `${rocYear(d.getFullYear())}/` : ''
  return `錄於 ${prefix}${date} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 整理剪輯清單：夾在檔案長度內、刪除區間排序合併；剪頭是 0、剪尾是檔尾就存 null。跟後端 EditList.normalized 相同。 */
export function normalizeEdit(edit: EditList, durationMs: number): EditList {
  const clamp = (v: number) => Math.max(0, Math.min(durationMs, Math.round(v)))
  const start = clamp(edit.trimStartMs ?? 0)
  const end = clamp(edit.trimEndMs ?? durationMs)
  const sorted = edit.cuts
    .map((c) => ({ startMs: Math.max(start, clamp(Math.min(c.startMs, c.endMs))), endMs: Math.min(end, clamp(Math.max(c.startMs, c.endMs))) }))
    .filter((c) => c.endMs > c.startMs)
    .sort((a, b) => a.startMs - b.startMs)
  const cuts: TimeRange[] = []
  for (const c of sorted) {
    const last = cuts.at(-1)
    if (last && c.startMs <= last.endMs) last.endMs = Math.max(last.endMs, c.endMs)
    else cuts.push({ ...c })
  }
  return { trimStartMs: start === 0 ? null : start, trimEndMs: end === durationMs ? null : end, cuts }
}

export function isEmptyEdit(edit: EditList): boolean {
  return edit.trimStartMs === null && edit.trimEndMs === null && edit.cuts.length === 0
}

/** 原始檔上要留的區間 */
export function keepRanges(edit: EditList, durationMs: number): TimeRange[] {
  const e = normalizeEdit(edit, durationMs)
  const end = e.trimEndMs ?? durationMs
  const keep: TimeRange[] = []
  let cursor = e.trimStartMs ?? 0
  for (const c of e.cuts) {
    if (c.startMs > cursor) keep.push({ startMs: cursor, endMs: c.startMs })
    cursor = Math.max(cursor, c.endMs)
  }
  if (end > cursor) keep.push({ startMs: cursor, endMs: end })
  return keep
}

export function editedDuration(edit: EditList, durationMs: number): number {
  return keepRanges(edit, durationMs).reduce((sum, r) => sum + r.endMs - r.startMs, 0)
}

/** 剪輯清單合不合理；不合理回傳原因（跟後端一樣：至少留 1 秒）。 */
export function editProblem(edit: EditList, durationMs: number): string | null {
  return editedDuration(edit, durationMs) < MIN_KEPT_MS ? '剪完至少要留 1 秒' : null
}

/**
 * 試聽剪完的結果：播放器播的是原始錄音的試聽檔，播到被剪掉的地方就跳到那一段的結尾。
 * 回傳要跳去的時間；在剪尾之後回傳 'end'（停在這裡）；不用跳回 null。
 */
export function skipTarget(timeMs: number, edit: EditList, durationMs: number): number | 'end' | null {
  const e = normalizeEdit(edit, durationMs)
  if (e.trimEndMs !== null && timeMs >= e.trimEndMs - 30) return 'end'
  if (e.trimStartMs !== null && timeMs < e.trimStartMs) return e.trimStartMs
  for (const c of e.cuts) {
    if (timeMs >= c.startMs && timeMs < c.endMs - 30) return c.endMs
  }
  return null
}

/** 剪完的時間軸上，第幾個刪除點；給「聽刪除點前後」對到原始檔上的哪個刪除區間。 */
export function joinPoints(edit: EditList, durationMs: number): number[] {
  const keep = keepRanges(edit, durationMs)
  const points: number[] = []
  let at = 0
  for (let i = 0; i < keep.length - 1; i++) {
    at += keep[i].endMs - keep[i].startMs
    points.push(at)
  }
  return points
}

/** 剪輯的復原／重做：每次變更推一筆，過去的最多留 100 筆。 */
export interface History<T> { past: T[]; present: T; future: T[] }

export const historyOf = <T,>(present: T): History<T> => ({ past: [], present, future: [] })

export function pushHistory<T>(h: History<T>, next: T): History<T> {
  if (JSON.stringify(next) === JSON.stringify(h.present)) return h
  return { past: [...h.past, h.present].slice(-100), present: next, future: [] }
}

export function undo<T>(h: History<T>): History<T> {
  const prev = h.past.at(-1)
  return prev === undefined ? h : { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] }
}

export function redo<T>(h: History<T>): History<T> {
  const [next, ...rest] = h.future
  return next === undefined ? h : { past: [...h.past, h.present], present: next, future: rest }
}

/** ↑↓：把第 index 個往前（-1）或往後（+1）移一格。 */
export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  ;[next[index], next[to]] = [next[to], next[index]]
  return next
}

/** 檔名和大小都一樣的，多半是同一個檔；上傳前先問一聲（真正的判斷由後端用 sha256 做）。 */
export function looksUploaded(file: { name: string; size: number }, segments: ChantSegment[]): ChantSegment | undefined {
  return segments.find((s) => s.asset.filename === file.name && s.asset.sizeBytes === file.size)
}

/** 錄音筆、手機常見的聲音檔；其他格式後端也會試著讀。 */
export const AUDIO_ACCEPT = 'audio/*,.wav,.mp3,.m4a,.aac,.flac,.ogg,.wma,.amr,.3gp'

export function isAudioFile(file: { name: string; type: string }): boolean {
  return file.type.startsWith('audio/') || /\.(wav|mp3|m4a|aac|flac|ogg|wma|amr|3gp)$/i.test(file.name)
}

export function jobRunning(job: ChantJob | null | undefined): boolean {
  return !!job && (job.status === 'QUEUED' || job.status === 'RUNNING')
}

export function jobStatusText(job: ChantJob): string {
  switch (job.status) {
    case 'QUEUED': return '排隊中…'
    case 'RUNNING': return `處理中 ${Math.round((job.progress ?? 0) * 100)}%`
    case 'DONE': return '完成'
    case 'FAILED': return `失敗：${job.message ?? '處理失敗'}`
    case 'EXPIRED': return '檔案已清掉，要再匯出一次'
  }
}

/** 設定裡的秒數（可以有一位小數）轉毫秒；不合理回 null。 */
export function parseSeconds(text: string, min: number, max: number): number | null {
  const t = text.trim()
  if (!/^\d+(\.\d)?$/.test(t)) return null
  const ms = Math.round(Number(t) * 1000)
  return ms < min || ms > max ? null : ms
}

export const secondsText = (ms: number) => String(Number((ms / 1000).toFixed(1)))
