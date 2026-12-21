import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { configs as configsApi } from '@/api'
import OffsetInput, { OFFSET_HINT } from '@/components/OffsetInput'
import { useAuth } from '@/lib/auth'
import { useConfig } from '@/lib/config'
import { edgeShifts } from '@/lib/labelEdge'
import { EDGE_HINT, EDGE_KEY, EDGE_MIN, edgeFromConfig, OFFSET_KEYS, offsetFromConfig, offsetText, parseEdge, parseOffset, type LabelOffset } from '@/lib/labelOffset'
import { cn } from '@/lib/utils'

/** 工具列上的三個數字：上下位移、邊緣安全距離（跟上下位移放在一起）、左右位移 */
type Axis = keyof LabelSettings
const AXES: Axis[] = ['y', 'edge', 'x']
const KEYS: Record<Axis, string> = { ...OFFSET_KEYS, edge: EDGE_KEY }
const PARSE: Record<Axis, (text: string) => number> = { y: parseOffset, x: parseOffset, edge: parseEdge }
const FROM_CONFIG: Record<Axis, (value: string | undefined) => number> = { y: offsetFromConfig, x: offsetFromConfig, edge: edgeFromConfig }

/** 整頁位移，加上第 1、9 排離紙邊的安全距離（mm） */
export interface LabelSettings extends LabelOffset { edge: number }
/** 停手多久後自動存（上下鍵連按時不用每下都存） */
export const SAVE_DELAY_MS = 800

type Status = 'idle' | 'saving' | 'saved' | 'error'

/**
 * 帖子標籤列印頁的位移：畫面上馬上照打的值移動，停手一下自動存到後端（所有電腦與伺服器轉 PDF 共用）。
 * 只有 ADMIN 能改（跟設定頁一樣）；STAFF 看得到目前的值。下載 PDF 前呼叫 flush，確定伺服器拿到的是畫面上的值。
 */
export function useLabelOffsetEditor() {
  const { configs, loaded, loadError, reload } = useConfig()
  const { me } = useAuth()
  const canEdit = me?.role === 'ADMIN'
  const value = (axis: Axis) => configs.find((c) => c.key === KEYS[axis])?.value
  const savedY = value('y')
  const savedX = value('x')
  const savedEdge = value('edge')
  const saved = useMemo<LabelSettings>(() => ({ y: FROM_CONFIG.y(savedY), x: FROM_CONFIG.x(savedX), edge: FROM_CONFIG.edge(savedEdge) }), [savedY, savedX, savedEdge])

  const [text, setText] = useState<Record<Axis, string>>(() => ({ y: offsetText(saved.y), x: offsetText(saved.x), edge: offsetText(saved.edge) }))
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')

  // 伺服器上的值變了（自己存完重讀、或別台電腦改了）：沒動過的欄位跟著換
  const previousSaved = useRef(saved)
  /** 這次已經送出去、但還沒重讀回來的值；連續兩次存（離開欄位＋下載前）時不重送 */
  const sent = useRef<Partial<LabelSettings>>({})
  useEffect(() => {
    const before = previousSaved.current
    previousSaved.current = saved
    sent.current = {}
    setText((prev) => {
      const next = { ...prev }
      AXES.forEach((a) => { if (PARSE[a](prev[a]) === before[a]) next[a] = offsetText(saved[a]) })
      return next
    })
  }, [saved])

  const parsed = { y: PARSE.y(text.y), x: PARSE.x(text.x), edge: PARSE.edge(text.edge) }
  const invalidAxes = AXES.filter((a) => Number.isNaN(parsed[a]))
  const invalid = invalidAxes.length > 0
  /** 畫面上套用的位移與安全距離：打錯的那一欄先用已存的值 */
  const use = (a: Axis) => (Number.isNaN(parsed[a]) ? saved[a] : parsed[a])
  const offset: LabelOffset = { y: use('y'), x: use('x') }
  const edge = use('edge')
  const settings: LabelSettings = { ...offset, edge }

  const latest = useRef({ settings, saved, canEdit })
  latest.current = { settings, saved, canEdit }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inflight = useRef<Promise<void>>(Promise.resolve())

  const saveNow = useCallback((): Promise<void> => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const run = inflight.current.catch(() => {}).then(async () => {
      const { settings: target, saved: current, canEdit: allowed } = latest.current
      const known = { ...current, ...sent.current }
      const changed = AXES.filter((a) => target[a] !== known[a])
      if (!allowed || changed.length === 0) return
      setStatus('saving')
      try {
        for (const a of changed) {
          await configsApi.update(KEYS[a], offsetText(target[a]))
          sent.current[a] = target[a]
        }
        await reload()
        setStatus('saved')
        setError('')
      } catch (e) {
        const message = e instanceof Error ? e.message : '儲存失敗'
        setStatus('error')
        setError(message)
        toast.error(`位移沒存到：${message}`)
        throw e
      }
    })
    inflight.current = run
    return run
  }, [reload])

  // 有改、而且打的值合格才排程自動存
  const dirty = canEdit && AXES.some((a) => settings[a] !== saved[a])
  useEffect(() => {
    if (!dirty) return
    timer.current = setTimeout(() => { saveNow().catch(() => {}) }, SAVE_DELAY_MS)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [dirty, offset.y, offset.x, edge, saveNow])

  // 關掉分頁前還沒存的值也送出去（不等結果）
  useEffect(() => () => { if (timer.current) saveNow().catch(() => {}) }, [saveNow])

  /** 下載 PDF 前：把還沒存的值存掉、等正在存的存完；存失敗就丟出去，讓下載停下來。 */
  const flush = useCallback(() => saveNow(), [saveNow])

  return {
    ready: loaded, loadError, canEdit, text, offset, edge, saved, invalid, invalidAxes, status, error, flush, pending: dirty,
    setText: (axis: Axis, value: string) => { setText((prev) => ({ ...prev, [axis]: value })); if (status !== 'saving') setStatus('idle') },
    blur: () => { if (dirty) saveNow().catch(() => {}) },
  }
}

export type LabelOffsetEditor = ReturnType<typeof useLabelOffsetEditor>

const AXIS_TEXT: Record<Axis, { name: string; aria: string }> = {
  y: { name: '上下位移', aria: '上下位移（公釐，正數往下）' },
  edge: { name: '邊緣安全距離', aria: '邊緣安全距離（公釐，第一排與最後一排的內容離紙邊至少這麼遠）' },
  x: { name: '左右位移', aria: '左右位移（公釐，正數往右）' },
}

/**
 * 列印頁工具列上的「上下位移 [ ] mm　邊緣安全距離 [ ] mm　左右位移 [ ] mm」與存檔狀態。
 * 安全距離大到第 1 排或第 9 排移到貼紙格邊還不夠時，另外提醒實際只剩多少。
 */
export function LabelOffsetControls({ editor }: { editor: LabelOffsetEditor }) {
  const { canEdit, invalid, invalidAxes, status, error, pending } = editor
  const shifts = edgeShifts(editor.edge, editor.offset.y)
  const short = [
    shifts.top.capped && `第一排離上緣只剩 ${shifts.top.paper.toFixed(1)}mm`,
    shifts.bottom.capped && `最後一排離下緣只剩 ${shifts.bottom.paper.toFixed(1)}mm`,
  ].filter(Boolean)
  // 還有沒存的改動（等停手或正在送）就是「儲存中」，每欄都存好才說已儲存
  const note = !canEdit ? '只有管理員能改位移'
    : invalid ? (invalidAxes.includes('edge') ? EDGE_HINT : OFFSET_HINT)
    : status === 'error' ? `沒存到：${error}`
    : status === 'saving' || pending ? '儲存中…'
    : status === 'saved' ? '已儲存，所有電腦與下載 PDF 都套用'
    : '正數往下、往右'
  return (
    <div data-label-offset="" className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {AXES.map((a) => (
        <span key={a} className="flex items-center gap-1.5 whitespace-nowrap">
          <label htmlFor={`label-offset-${a}`}>{AXIS_TEXT[a].name}</label>
          <OffsetInput id={`label-offset-${a}`} className="h-8" label={AXIS_TEXT[a].aria} value={editor.text[a]} fallback={editor.saved[a]} disabled={!canEdit}
            {...(a === 'edge' && { min: EDGE_MIN, parse: parseEdge })} onChange={(v) => editor.setText(a, v)} onBlur={editor.blur} />
          mm
        </span>
      ))}
      <span role="status" data-label-offset-status="" className={cn('text-xs', invalid || status === 'error' ? 'text-destructive' : 'text-muted-foreground')}>{note}</span>
      {short.length > 0 && <span data-label-edge-warning="" className="text-xs text-destructive">安全距離太大，內容已移到貼紙邊：{short.join('、')}</span>}
    </div>
  )
}
