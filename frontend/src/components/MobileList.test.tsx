// @vitest-environment jsdom
import { getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClosingView, OrderView } from '../api/types'
import ClosingHistory from '../pages/closing/ClosingHistory'
import type { ClosingAmend } from '../pages/closing/useClosingAmend'
import HouseholdOrders from '../pages/household/HouseholdOrders'
import { buttonByText, click, mount, type Mounted } from '../testing/dom'
import { DataTable } from './DataTable'
import { MobileItem } from './MobileList'

const LONG = '陳俊文 光明燈；陳俊文 八卦轉運斗（舊資料）；林杏娟 光明燈；林杏娟 八卦轉運斗（舊資料）；胡萩容 光明燈'
const order = (id: number, over: Partial<OrderView> = {}) => ({
  id, kind: 'IMPORT', status: 'ACTIVE', registeredOn: '2026-01-01', totalDue: 14_000, balance: 0, createdBy: '管理員',
  items: LONG.split('；').map((t, i) => {
    const [memberName, lightTypeName] = t.split(' ')
    return { id: i, memberName, lightTypeName, action: 'ADD', reversal: false }
  }),
  payments: [], ...over,
}) as unknown as OrderView

let m: Mounted
beforeEach(() => { m = mount() })
afterEach(() => { m.unmount(); vi.unstubAllGlobals() })

describe('household orders on a phone', () => {
  it('shows each order as a card with number, date, status, amount and the full content, and keeps the table for desktop', async () => {
    await m.render(<MemoryRouter><HouseholdOrders orders={[order(3450), order(3449, { status: 'VOIDED', balance: 300 })]} /></MemoryRouter>)
    const cards = [...m.container.querySelectorAll<HTMLElement>('[data-mobile-list] [data-mobile-item]')]
    expect(cards).toHaveLength(2)
    expect(cards[0].textContent).toContain('#3450')
    expect(cards[0].textContent).toContain('115/01/01')
    expect(cards[0].textContent).toContain('NT$ 14,000')
    expect(cards[0].textContent).toContain('已結清')
    expect(cards[0].textContent).toContain(LONG)
    expect(cards[1].textContent).toContain('已作廢')
    expect(cards[1].textContent).toContain('差額 NT$ 300')
    // 手機清單只在 md 以下顯示、桌面表格包在 md 以上才顯示的區塊裡
    expect(m.container.querySelector('[data-mobile-list]')!.className).toContain('md:hidden')
    expect(m.container.querySelector('[data-desktop-only] table')).not.toBeNull()
  })

  it('says so when there are no orders', async () => {
    await m.render(<MemoryRouter><HouseholdOrders orders={[]} /></MemoryRouter>)
    expect(m.container.querySelector('[data-mobile-list]')!.textContent).toBe('尚無單據')
  })
})

describe('closing history amend form', () => {
  const history: ClosingView[] = [{ closingDate: '2026-12-10', systemCash: 2100, countedCash: 2000, difference: -100, closedBy: '管理員', closedAt: '', note: null, originalCountedCash: null, amendReason: null, amendedBy: null, amendedAt: null }]
  const amendOf = (date: string | null) => ({ date, cash: '2000', setCash: vi.fn(), cashInput: { current: null }, cashError: null, reason: '', setReason: vi.fn(), busy: false, canSubmit: false, start: vi.fn(), submit: vi.fn(), cancel: vi.fn() }) as unknown as ClosingAmend

  it.each([[390, 'the card'], [1440, 'the table']])('at %ipx draws the form only once, inside %s', async (width) => {
    vi.stubGlobal('innerWidth', width)
    await m.render(<ClosingHistory history={history} amend={amendOf('2026-12-10')} />)
    expect(m.container.querySelectorAll('#amend-cash')).toHaveLength(1)
    const inCard = !!m.container.querySelector('[data-mobile-item] #amend-cash')
    expect(inCard).toBe(width < 768)
  })

  it('starts amending from the card on a phone', async () => {
    vi.stubGlobal('innerWidth', 390)
    const amend = amendOf(null)
    await m.render(<ClosingHistory history={history} amend={amend} />)
    await click(buttonByText(m.container.querySelector('[data-mobile-list]')!, '修改實點')!)
    expect(amend.start).toHaveBeenCalledWith(history[0])
  })
})

describe('DataTable with a mobile renderer', () => {
  function Audit({ rows }: { rows: { id: number; what: string; diff: string }[] }) {
    const table = useReactTable({ data: rows, columns: [{ accessorKey: 'what', header: '表' }, { accessorKey: 'diff', header: '變更' }], getRowId: (r) => String(r.id), getCoreRowModel: getCoreRowModel() })
    return <DataTable table={table} empty="沒有紀錄" renderMobile={({ original: r }) => <MobileItem key={r.id} title={r.what}>{r.diff}</MobileItem>} />
  }

  it('keeps the table for desktop and lists one card per row with the long text in full width', async () => {
    const diff = 'city: 新北市 → 雲林縣；district: 板橋區 → 元長鄉；address: 民生路三段315號26樓 → 新庄88號'
    await m.render(<Audit rows={[{ id: 1, what: '戶 #942', diff }]} />)
    expect(m.container.querySelector('[data-desktop-only] table')!.textContent).toContain(diff)
    const card = m.container.querySelector('[data-mobile-list] [data-mobile-item]')!
    expect(card.textContent).toBe(`戶 #942${diff}`)
  })

  it('says there is nothing in the card list too', async () => {
    await m.render(<Audit rows={[]} />)
    expect(m.container.querySelector('[data-mobile-list]')!.textContent).toBe('沒有紀錄')
  })
})
