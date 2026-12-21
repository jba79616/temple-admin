// @vitest-environment jsdom
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrintBatch, ReprintSummary, ReprintUnit } from '../api/types'
import { ConfirmProvider } from '../components/confirm'
import { TooltipProvider } from '../components/ui/tooltip'
import { buttonByText, click, flush, key, mount, type, type Mounted } from '../testing/dom'
import ReprintPage from './ReprintPage'

const api = vi.hoisted(() => ({
  summary: vi.fn(), units: vi.fn(), create: vi.fn(), printed: vi.fn(), undo: vi.fn(), discard: vi.fn(), markAll: vi.fn(), withdrawn: vi.fn(),
}))
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../api')>()), reprint: api }))
vi.mock('../lib/config', () => ({ useConfig: () => ({ currentYear: 2027, configs: [{ key: 'prayer_month', value: '十二' }] }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const batch = (over: Partial<PrintBatch>): PrintBatch => ({
  id: 1, year: 2027, kind: 'CARD', kindLabel: '安燈卡', unit: '張', source: 'REPRINT', status: 'PENDING', description: '還沒印的',
  createdAt: '2027-01-05T10:00:00+08:00', createdBy: '管理員', printedAt: null, printedBy: null, undoneAt: null, count: 3, newCount: 3,
  chantFrom: null, chantTo: null, undoBlocked: null, ...over,
})

const summary: ReprintSummary = {
  year: 2027, rocYear: 116,
  kinds: [
    { kind: 'CARD', label: '安燈卡', unit: '張', matched: 3, unprinted: 3 },
    { kind: 'BAGUA_CARD', label: '八卦小卡', unit: '張', matched: 0, unprinted: 0 },
    { kind: 'WENSHU', label: '制星補運文疏', unit: '張', matched: 0, unprinted: 0 },
    { kind: 'NAME_LIST', label: '疏文', unit: '人', matched: 2, unprinted: 2 },
    { kind: 'CHANT', label: '頌經名冊', unit: '人', matched: 2, unprinted: 2 },
  ],
  chantSheets: [{ key: '1', title: '光明', lastNumber: 1432 }, { key: 'BAGUA', title: '八卦', lastNumber: 0 }],
  withdrawals: [{ kind: 'CARD', kindLabel: '安燈卡', householdNumber: 12, name: '張作廢', light: '光明燈', chantNumber: null,
    printedAt: '2027-01-02T09:00:00+08:00', reason: '燈已取消', itemIds: [55] }],
  batches: [
    batch({ id: 9, kind: 'CHANT', kindLabel: '頌經名冊', unit: '人', count: 2, newCount: 2, chantFrom: 1433, chantTo: 1434 }),
    batch({ id: 8, kind: 'BAGUA_CARD', kindLabel: '八卦小卡', count: 5, newCount: 5 }),
    batch({ id: 7, status: 'PRINTED', printedAt: '2027-01-04T10:00:00+08:00', printedBy: '管理員' }),
    batch({ id: 6, kind: 'CHANT', kindLabel: '頌經名冊', unit: '人', status: 'PRINTED', printedAt: '2027-01-03T10:00:00+08:00',
      chantFrom: 1430, chantTo: 1432, undoBlocked: '名冊後面已經有別批接著編號，只能從最後一批開始取消' }),
  ],
}

const units: ReprintUnit[] = [
  { key: 'r1', sheet: null, householdNumber: 12, name: '王新來', light: '光明燈', registeredOn: '2027-01-03', printedAt: null, chantNumber: null },
  { key: 'r2', sheet: null, householdNumber: 12, name: '王新來', light: '補財庫', registeredOn: '2027-01-03', printedAt: null, chantNumber: null },
  { key: 'r3', sheet: null, householdNumber: 15, name: '李後到', light: '文昌燈', registeredOn: '2027-01-04', printedAt: null, chantNumber: null },
]

let m: Mounted
beforeEach(() => {
  api.summary.mockResolvedValue(summary)
  api.units.mockResolvedValue(units)
  api.create.mockResolvedValue([batch({ id: 10 })])
  api.printed.mockResolvedValue(batch({ id: 9, status: 'PRINTED' }))
  api.withdrawn.mockResolvedValue({ withdrawn: 1 })
  api.markAll.mockResolvedValue(batch({ id: 11, source: 'ALL', status: 'PRINTED' }))
  vi.spyOn(window, 'open').mockReturnValue(null)
  m = mount()
})
afterEach(() => { m.unmount(); vi.restoreAllMocks(); vi.clearAllMocks() })

async function render() {
  await m.render(<MemoryRouter><TooltipProvider><ConfirmProvider><ReprintPage /></ConfirmProvider></TooltipProvider></MemoryRouter>)
  await flush(10)
}

const row = (kind: string) => m.container.querySelector<HTMLElement>(`[data-kind="${kind}"]`)!
const checkbox = (root: ParentNode, label: string) => root.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!
const dialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]')!

describe('ReprintPage', () => {
  it('shows what is still unprinted per kind and ticks the kinds that have someone to print', async () => {
    await render()
    expect(api.summary).toHaveBeenCalledWith(2027, { mode: 'UNPRINTED' })
    expect(row('CARD').textContent).toContain('3 張')
    expect(row('CHANT').textContent).toContain('2 人')
    expect(checkbox(row('CARD'), '印安燈卡').getAttribute('data-state')).toBe('checked')
    expect(checkbox(row('CHANT'), '印頌經名冊').getAttribute('data-state'), '已經有待印的名冊批，不預先勾').toBe('unchecked')
    expect(row('CHANT').textContent).toContain('已有待印的批 #9')
    expect(checkbox(row('BAGUA_CARD'), '印八卦小卡').getAttribute('data-state')).toBe('unchecked')
    expect(checkbox(row('BAGUA_CARD'), '印八卦小卡').disabled).toBe(true)
    expect(m.container.textContent).toContain('目前光明到第 1432 號')
    expect(buttonByText(row('CHANT'), '整份名冊已印好')).toBeDefined()
    expect(buttonByText(row('CARD'), '全部標成已印')).toBeDefined()
  })

  it('creates one batch per ticked kind, leaving out the people unticked in the list', async () => {
    await render()
    await click(buttonByText(row('CARD'), '名單')!)
    expect(api.units).toHaveBeenCalledWith(2027, 'CARD', { mode: 'UNPRINTED' })
    const list = m.container.querySelector('#units-CARD')!
    expect(list.textContent).toContain('王新來')
    expect(list.textContent).toContain('116/01/03')
    await click(checkbox(list, '印 李後到 文昌燈'))
    expect(row('CARD').textContent).toContain('剔除 1')
    await click(checkbox(row('NAME_LIST'), '印疏文'))

    await click(buttonByText(m.container, '產生補印（1 種）')!)
    expect(api.create).toHaveBeenCalledWith(2027, ['CARD'], { mode: 'UNPRINTED' }, { CARD: ['r3'] })
    expect(api.summary).toHaveBeenCalledTimes(2)
  })

  it('opens a pending batch on the existing print page and marks it printed only after confirming', async () => {
    await render()
    const pending = m.container.querySelector<HTMLElement>('[data-batch="9"]')!
    expect(pending.textContent).toContain('新編 第 1433～1434 號')
    await click(buttonByText(pending, '列印頁')!)
    expect(window.open).toHaveBeenCalledWith('/print/chant-list?batch=9', '_blank', 'noopener')

    await click(buttonByText(pending, '印好了')!)
    expect(dialog().textContent).toContain('名冊會記下 第 1433～1434 號，下次補印從第 1435 號接著編')
    expect(api.printed).not.toHaveBeenCalled()
    await click(buttonByText(dialog(), '印好了')!)
    await flush()
    expect(api.printed).toHaveBeenCalledWith(9)
  })

  it('opens a pending 八卦小卡 batch for men, women or 性別未填 separately, and still marks the whole batch printed', async () => {
    await render()
    const pending = m.container.querySelector<HTMLElement>('[data-batch="8"]')!
    expect(m.container.textContent).toContain('八卦小卡男女用不同顏色的紙，男、女各印一份')
    const pick = async (button: string, item: string) => {
      await key(buttonByText(pending, button)!, 'Enter')
      const menu = document.querySelector('[role=menu]')!
      expect([...menu.querySelectorAll('[role=menuitem]')].map((i) => i.textContent)).toEqual(['男', '女', '性別未填'])
      await click([...menu.querySelectorAll('[role=menuitem]')].find((i) => i.textContent === item)!)
    }
    await pick('列印頁', '女')
    expect(window.open).toHaveBeenCalledWith('/print/bagua-cards?batch=8&gender=F', '_blank', 'noopener')
    await pick('列印頁', '男')
    expect(window.open).toHaveBeenCalledWith('/print/bagua-cards?batch=8&gender=M', '_blank', 'noopener')

    await click(buttonByText(pending, '印好了')!)
    await click(buttonByText(dialog(), '印好了')!)
    await flush()
    expect(api.printed).toHaveBeenCalledWith(8)
  })

  it('lists cancelled lamps that were printed and records them as pulled out', async () => {
    await render()
    expect(m.container.textContent).toContain('燈取消了，但單子已經印過：請抽掉（1）')
    const done = buttonByText(m.container, '已抽掉（0）')!
    expect(done.disabled).toBe(true)
    await click(checkbox(m.container, '安燈卡 張作廢 已抽掉'))
    await click(buttonByText(m.container, '已抽掉（1）')!)
    expect(api.withdrawn).toHaveBeenCalledWith([55])
  })

  it('lets a printed batch be undone for a paper jam, but not a chant batch that later batches number after', async () => {
    await render()
    const jammed = m.container.querySelector<HTMLElement>('[data-batch="7"]')!
    expect(jammed.textContent).toContain('已印')
    expect(buttonByText(jammed, '取消已印標記')!.disabled).toBe(false)
    const blocked = m.container.querySelector<HTMLElement>('[data-batch="6"]')!
    expect(buttonByText(blocked, '取消已印標記')!.disabled).toBe(true)

    await click(buttonByText(jammed, '取消已印標記')!)
    expect(dialog().textContent).toContain('卡紙、印壞要重印時用')
  })

  it('records the whole chant list only after an explicit confirmation', async () => {
    await render()
    await click(buttonByText(row('CHANT'), '整份名冊已印好')!)
    expect(dialog().textContent).toContain('從 1 號重新記下每個人的序號')
    await click(buttonByText(dialog(), '記下整份名冊')!)
    await flush()
    expect(api.markAll).toHaveBeenCalledWith(2027, 'CHANT')
  })

  it('finds people by household numbers to reprint', async () => {
    await render()
    await click(m.container.querySelector('#reprint-mode-HOUSEHOLD')!)
    expect(m.container.textContent).toContain('請輸入戶號')
    await type(m.container.querySelector<HTMLInputElement>('#reprint-households')!, '12, 15')
    await flush(350)
    expect(api.summary).toHaveBeenLastCalledWith(2027, { mode: 'HOUSEHOLD', households: [12, 15] })
    expect(m.container.textContent).toContain('找到（其中還沒印）')
  })
})
