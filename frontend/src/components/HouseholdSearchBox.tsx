import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { SearchIcon } from 'lucide-react'
import { households } from '@/api'
import type { HouseholdSummary } from '@/api/types'
import { cn } from '@/lib/utils'
import { Command, CommandItem, CommandList } from '@/components/ui/command'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'

const SHOWN = 8

export const summaryAddress = (h: Pick<HouseholdSummary, 'cityDistrict' | 'address'>) => `${h.cityDistrict ?? ''}${h.address ?? ''}`

interface Props {
  id: string
  label: string
  placeholder?: string
  autoFocus?: boolean
  /** 頁首的版本在右邊顯示「/」快捷鍵提示 */
  shortcut?: boolean
  className?: string
}

/**
 * 隨時換戶用的小搜尋框（頁首、存檔成功橫幅）：姓名、地址、電話、戶號都能打，下面列出前幾筆，
 * 上下鍵選、Enter 開啟（沒選就開第一筆）、Esc 清掉。換頁走 router，戶頁有未存檔的勾選時照樣會先問。
 */
export default function HouseholdSearchBox({ id, label, placeholder = '姓名、地址、電話或戶號', autoFocus, shortcut, className }: Props) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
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
  const current = rows[Math.min(active, rows.length - 1)]

  function go(h: HouseholdSummary) {
    setQ('')
    setResults({ q: '', rows: [] })
    navigate(`/households/${h.id}`)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length > 0) {
      e.preventDefault()
      setActive((i) => (Math.min(i, rows.length - 1) + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (rows.length > 0) go(current)
      else if (query) households.search(query).then((found) => { if (found[0]) go(found[0]) }).catch(() => {})
    } else if (e.key === 'Escape') {
      setQ('')
    }
  }

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <InputGroup className={cn('bg-background', className)}>
          <InputGroupAddon><SearchIcon /></InputGroupAddon>
          <InputGroupInput ref={inputRef} id={id} type="search" aria-label={label} role="combobox" aria-autocomplete="list" aria-expanded={open}
            placeholder={placeholder} value={q} autoComplete="off" autoFocus={autoFocus}
            onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
          {shortcut && !q && <InputGroupAddon align="inline-end" className="max-md:hidden"><Kbd>/</Kbd></InputGroupAddon>}
        </InputGroup>
      </PopoverAnchor>
      <PopoverContent align="start" className="w-[max(var(--radix-popover-trigger-width),22rem)] max-w-[calc(100vw-1rem)] p-0"
        onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => { if (inputRef.current?.closest('[data-slot=input-group]')?.contains(e.target as Node)) e.preventDefault() }}>
        <Command shouldFilter={false} loop value={current ? String(current.id) : ''}
          onValueChange={(v) => { const i = rows.findIndex((h) => String(h.id) === v); if (i >= 0) setActive(i) }}>
          <CommandList aria-label="符合的戶" className="max-h-96">
            {rows.map((h) => (
              <CommandItem key={h.id} value={String(h.id)} className="items-start justify-between gap-3 py-2 [&>svg:last-child]:hidden"
                onMouseDown={(e) => e.preventDefault()} onSelect={() => go(h)}>
                <span className="min-w-0">
                  <span className="text-muted-foreground tabular-nums">戶 {h.householdNumber}</span>{' '}
                  <b className="font-semibold">{h.headName ?? '（無戶長）'}</b>
                  <span className="block truncate text-xs text-muted-foreground">{summaryAddress(h) || '—'}{h.matchNote ? `｜${h.matchNote}` : ''}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{h.memberCount} 人</span>
              </CommandItem>
            ))}
            {rows.length === 0 && <div role="option" aria-selected={false} aria-disabled="true" className="px-3 py-4 text-center text-sm text-muted-foreground">找不到符合的戶</div>}
            {results.rows.length > SHOWN && <div role="option" aria-selected={false} aria-disabled="true" className="px-3 py-2 text-xs text-muted-foreground">還有 {results.rows.length - SHOWN} 戶，請多打幾個字</div>}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
