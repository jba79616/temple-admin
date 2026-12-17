import { describe, expect, it } from 'vitest'
import type { ChantSegment } from '../api/types'
import {
  EMPTY_EDIT, editProblem, editedDuration, formatClock, formatDuration, historyOf, joinPoints, keepRanges, looksUploaded, moveItem,
  normalizeEdit, parseSeconds, pushHistory, recordedLabel, redo, skipTarget, undo,
} from './chant'

const TEN = 10_000

describe('時間格式', () => {
  it('長度用分秒', () => {
    expect(formatDuration(45_000)).toBe('45 秒')
    expect(formatDuration(18 * 60_000 + 2_000)).toBe('18 分 02 秒')
    expect(formatDuration(3_720_000)).toBe('1 小時 02 分')
  })
  it('編輯畫面到十分之一秒', () => {
    expect(formatClock(62_500)).toBe('1:02.5')
    expect(formatClock(3_723_000)).toBe('1:02:03.0')
  })
  it('錄音時間用當地時間', () => {
    expect(recordedLabel('2025-01-10T09:30:00', 2025)).toBe('錄於 1/10 09:30')
    expect(recordedLabel(null)).toBe('')
  })
})

describe('剪輯清單（跟後端 EditList 一樣）', () => {
  it('整理：排序、合併重疊、夾在剪頭剪尾裡', () => {
    expect(normalizeEdit({ trimStartMs: -5, trimEndMs: 20_000, cuts: [{ startMs: 3_000, endMs: 2_000 }, { startMs: 2_500, endMs: 4_000 }] }, TEN))
      .toEqual({ trimStartMs: null, trimEndMs: null, cuts: [{ startMs: 2_000, endMs: 4_000 }] })
  })
  it('留下的區間、剪完長度與刪除點', () => {
    const edit = { trimStartMs: 500, trimEndMs: 9_000, cuts: [{ startMs: 6_000, endMs: 7_000 }, { startMs: 2_000, endMs: 3_000 }] }
    expect(keepRanges(edit, TEN)).toEqual([{ startMs: 500, endMs: 2_000 }, { startMs: 3_000, endMs: 6_000 }, { startMs: 7_000, endMs: 9_000 }])
    expect(editedDuration(edit, TEN)).toBe(6_500)
    expect(joinPoints(edit, TEN)).toEqual([1_500, 4_500])
    expect(editedDuration(EMPTY_EDIT, TEN)).toBe(TEN)
  })
  it('剩不到 1 秒不給存', () => {
    expect(editProblem({ trimStartMs: 5_000, trimEndMs: 5_500, cuts: [] }, TEN)).toBe('剪完至少要留 1 秒')
    expect(editProblem(EMPTY_EDIT, TEN)).toBeNull()
  })
  it('試聽剪完的結果時跳過剪掉的地方', () => {
    const edit = { trimStartMs: 1_000, trimEndMs: 9_000, cuts: [{ startMs: 4_000, endMs: 5_000 }] }
    expect(skipTarget(0, edit, TEN)).toBe(1_000)
    expect(skipTarget(2_000, edit, TEN)).toBeNull()
    expect(skipTarget(4_200, edit, TEN)).toBe(5_000)
    expect(skipTarget(9_000, edit, TEN)).toBe('end')
  })
})

describe('復原與重做', () => {
  it('一步一步退回去再做回來', () => {
    let h = historyOf(EMPTY_EDIT)
    const a = { ...EMPTY_EDIT, trimStartMs: 1_000 }
    const b = { ...a, cuts: [{ startMs: 2_000, endMs: 3_000 }] }
    h = pushHistory(pushHistory(h, a), b)
    h = undo(h)
    expect(h.present).toEqual(a)
    h = undo(h)
    expect(h.present).toEqual(EMPTY_EDIT)
    expect(undo(h)).toBe(h)
    h = redo(redo(h))
    expect(h.present).toEqual(b)
    expect(pushHistory(h, { ...b })).toBe(h)
  })
})

describe('排序與上傳前檢查', () => {
  it('↑↓ 只移一格，頭尾不動', () => {
    expect(moveItem([1, 2, 3], 1, -1)).toEqual([2, 1, 3])
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3])
  })
  it('同檔名同大小視為可能重複', () => {
    const seg = { asset: { filename: 'ZOOM0001.WAV', sizeBytes: 100 } } as ChantSegment
    expect(looksUploaded({ name: 'ZOOM0001.WAV', size: 100 }, [seg])).toBe(seg)
    expect(looksUploaded({ name: 'ZOOM0001.WAV', size: 101 }, [seg])).toBeUndefined()
  })
  it('秒數輸入到小數一位', () => {
    expect(parseSeconds('2', 0, 10_000)).toBe(2_000)
    expect(parseSeconds('0.5', 0, 5_000)).toBe(500)
    expect(parseSeconds('0.55', 0, 5_000)).toBeNull()
    expect(parseSeconds('11', 0, 10_000)).toBeNull()
  })
})
