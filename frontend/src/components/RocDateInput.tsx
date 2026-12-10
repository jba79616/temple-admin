import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { monthCells, parseRocDate, rocDate, rocYear, todayIso } from '../lib/roc'

interface Props {
  id: string
  label: string
  /** 西元 ISO（yyyy-mm-dd） */
  value: string
  onChange: (iso: string) => void
  /** 最晚可選的日期（西元 ISO），例如今天 */
  max?: string
}

const WEEKDAYS = '日一二三四五六'

/**
 * 民國日期欄：直接打 115/5/10、1150510 等（見 parseRocDate），離開欄位或按 Enter 才換算，顯示成 115/05/10；
 * 是一般文字框，上下鍵不會改日期。旁邊的日曆按鈕跳出民國年月曆，點一天就選好（手機上也是點這個）。
 */
export default function RocDateInput({ id, label, value, onChange, max }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => monthOf(value))
  const [alignRight, setAlignRight] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const dialogId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function accept(iso: string) {
    setDraft(null)
    setError('')
    if (iso !== value) onChange(iso)
  }

  function commit() {
    if (draft === null) return
    const iso = parseRocDate(draft)
    if (!iso) setError('看不懂這個日期，請打民國年月日，例如 115/5/10 或 1150510')
    else if (max && iso > max) setError(`不能晚於 ${rocDate(max)}`)
    else accept(iso)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') { e.preventDefault(); commit() }
    if (e.key === 'Escape') { setDraft(null); setError('') }
  }

  function toggleCalendar() {
    setView(monthOf(value))
    // 右邊放不下 300px 的月曆就改成靠右對齊（例如收款日在畫面右側）
    const left = wrapRef.current?.getBoundingClientRect().left ?? 0
    setAlignRight(left + 316 > window.innerWidth)
    setOpen(!open)
  }

  function step(delta: number) {
    setView(({ year, month }) => {
      const m = month + delta
      return { year: year + Math.floor((m - 1) / 12), month: ((m - 1 + 12) % 12) + 1 }
    })
  }

  const today = todayIso()
  return (
    <div className="fld date-fld" ref={wrapRef} onKeyDown={(e) => { if (e.key === 'Escape' && open) setOpen(false) }}>
      <label className="small muted" htmlFor={id}>{label}</label>
      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <input id={id} className="inp num" style={{ width: 130 }} autoComplete="off" placeholder="115/5/10" aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined} value={draft ?? rocDate(value)}
          onChange={(e) => { setDraft(e.target.value); setError('') }} onBlur={commit} onKeyDown={onKeyDown} />
        <button type="button" className="btn btn-sm cal-btn" aria-label={`${label}：開月曆`} aria-expanded={open} aria-controls={dialogId} onClick={toggleCalendar}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        </button>
      </div>
      {error && <span id={`${id}-err`} className="error small">{error}</span>}
      {open && (
        <div id={dialogId} className={`cal ${alignRight ? 'cal-right' : ''}`} role="dialog" aria-label={`${label}月曆`}>
          <div className="cal-head">
            <button type="button" className="btn btn-sm" aria-label="上個月" onClick={() => step(-1)}>‹</button>
            <strong>民國 {rocYear(view.year)} 年 {view.month} 月</strong>
            <button type="button" className="btn btn-sm" aria-label="下個月" onClick={() => step(1)} disabled={!!max && `${view.year}-${String(view.month).padStart(2, '0')}` >= max.slice(0, 7)}>›</button>
          </div>
          <div className="cal-grid" role="grid">
            {WEEKDAYS.split('').map((w) => <span key={w} className="cal-wd">{w}</span>)}
            {monthCells(view.year, view.month).map((iso, i) => iso === null ? <span key={i} /> : (
              <button key={iso} type="button" className={`cal-day ${iso === value ? 'cal-on' : ''} ${iso === today ? 'cal-today' : ''}`}
                aria-label={`民國 ${rocDate(iso)}`} aria-pressed={iso === value} disabled={!!max && iso > max}
                onClick={() => { accept(iso); setOpen(false) }}>
                {Number(iso.slice(8))}
              </button>
            ))}
          </div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn btn-sm" onClick={() => { accept(today); setOpen(false) }} disabled={!!max && today > max}>今天</button>
            <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>關閉</button>
          </div>
        </div>
      )}
    </div>
  )
}

function monthOf(iso: string) {
  const [y, m] = (iso || todayIso()).split('-').map(Number)
  return { year: y, month: m }
}
