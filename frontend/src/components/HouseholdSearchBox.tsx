import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { households } from '../api'
import type { HouseholdSummary } from '../api/types'

const SHOWN = 8

export const summaryAddress = (h: Pick<HouseholdSummary, 'cityDistrict' | 'address'>) => `${h.cityDistrict ?? ''}${h.address ?? ''}`

interface Props {
  id: string
  label: string
  placeholder?: string
  autoFocus?: boolean
  className?: string
}

/**
 * 隨時換戶用的小搜尋框（頁首、存檔成功橫幅）：姓名、地址、電話、戶號都能打，下面列出前幾筆，
 * 上下鍵選、Enter 開啟（沒選就開第一筆）、Esc 清掉。換頁走 router，戶頁有未存檔的勾選時照樣會先問。
 */
export default function HouseholdSearchBox({ id, label, placeholder = '姓名、地址、電話或戶號', autoFocus, className = 'inp' }: Props) {
  const listId = useId()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<{ q: string; rows: HouseholdSummary[] }>({ q: '', rows: [] })
  const [active, setActive] = useState(0)
  const [focused, setFocused] = useState(false)
  const query = q.trim()

  useEffect(() => {
    if (!query) return
    let stale = false
    const handle = setTimeout(() => {
      households.search(query).then((rows) => { if (!stale) { setResults({ q: query, rows }); setActive(0) } }).catch(() => {})
    }, 150)
    return () => { stale = true; clearTimeout(handle) }
  }, [query])

  const rows = query && results.q === query ? results.rows.slice(0, SHOWN) : []
  const open = focused && !!query && results.q === query

  function go(h: HouseholdSummary) {
    setQ('')
    setResults({ q: '', rows: [] })
    navigate(`/households/${h.id}`)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length > 0) {
      e.preventDefault()
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (rows.length > 0) go(rows[Math.min(active, rows.length - 1)])
      else if (query) households.search(query).then((found) => { if (found[0]) go(found[0]) }).catch(() => {})
    } else if (e.key === 'Escape') {
      setQ('')
    }
  }

  return (
    <div className="combo search-box">
      <label className="sr-only" htmlFor={id}>{label}</label>
      <input id={id} type="search" className={className} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open && rows.length > 0 ? `${listId}-${Math.min(active, rows.length - 1)}` : undefined}
        placeholder={placeholder} value={q} autoComplete="off" autoFocus={autoFocus}
        onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
      {open && (
        <ul id={listId} role="listbox" className="combo-list" aria-label="符合的戶">
          {rows.map((h, i) => (
            <li key={h.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className={i === active ? 'combo-on' : ''}
              onMouseDown={(e) => { e.preventDefault(); go(h) }} onMouseMove={() => { if (i !== active) setActive(i) }}>
              <span style={{ minWidth: 0 }}>
                <span className="num muted">戶 {h.householdNumber}</span> <b>{h.headName ?? '（無戶長）'}</b>
                <span className="combo-sub" style={{ display: 'block' }}>{summaryAddress(h) || '—'}{h.matchNote ? `｜${h.matchNote}` : ''}</span>
              </span>
              <span className="small muted" style={{ whiteSpace: 'nowrap' }}>{h.memberCount} 人</span>
            </li>
          ))}
          {rows.length === 0 && <li role="option" aria-selected={false} aria-disabled="true" className="muted">找不到符合的戶</li>}
          {results.rows.length > SHOWN && <li role="option" aria-selected={false} aria-disabled="true" className="muted small">還有 {results.rows.length - SHOWN} 戶，請多打幾個字</li>}
        </ul>
      )}
    </div>
  )
}
