// @vitest-environment jsdom
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '../components/confirm'
import { browser } from '../lib/pdf'
import { buttonByText, click, flush, mount, type Mounted } from '../testing/dom'
import PrintPage from './PrintPage'

const api = vi.hoisted(() => ({ types: vi.fn(), cardsByYear: vi.fn(), batches: vi.fn(), unprinted: vi.fn() }))
vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  lightTypes: { list: api.types },
  print: { cardsByYear: api.cardsByYear, wenshuBatches: api.batches, markCardsPrinted: vi.fn() },
  reprint: { summary: api.unprinted },
}))
vi.mock('../lib/config', () => ({ useConfig: () => ({ currentYear: 2026, configs: [{ key: 'prayer_month', value: '十' }] }) }))

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

let m: Mounted
let cookies: string
let tab: { location: { href: string }; close: () => void }
const order: string[] = []
beforeEach(() => {
  order.length = 0
  vi.stubGlobal('navigator', { ...navigator, userAgent: IPHONE, maxTouchPoints: 5 })
  cookies = ''
  vi.spyOn(browser, 'cookie').mockImplementation(() => cookies)
  tab = { location: { href: '' }, close: vi.fn() }
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
  api.types.mockResolvedValue([{ id: 1, category: 'GENERAL', name: '光明燈', shortName: '光明', price: 300, taisui: false, sortOrder: 1, active: true, legacyCode: null }])
  api.batches.mockResolvedValue([])
  api.unprinted.mockResolvedValue({ year: 2026, rocYear: 115, kinds: [{ kind: 'CARD', label: '安燈卡', unit: '張', matched: 3, unprinted: 3 }], chantSheets: [], withdrawals: [], batches: [] })
  api.cardsByYear.mockImplementation(async () => {
    order.push(`ids (tab ${tab.location.href ? 'already pointed at the PDF' : 'still blank'})`)
    return { cards: [{ recordId: 1, orderItemId: 2 }, { recordId: 3, orderItemId: 4 }] }
  })
  m = mount()
})
afterEach(() => { m.unmount(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function downloadCardsOnIphone() {
  await m.render(<MemoryRouter><ConfirmProvider><PrintPage /></ConfirmProvider></MemoryRouter>)
  await flush(10)
  await click(m.container.querySelector<HTMLButtonElement>('#as-pdf')!)
  await click(buttonByText(m.container, '安燈卡')!)
  await vi.waitFor(() => expect(tab.location.href).toContain('token='))
  return new URL(tab.location.href, 'http://x').searchParams.get('token')!
}

// review G5：以前 iPhone 開了分頁就說「已下載」、顯示標記按鈕；轉檔失敗時照按標記，那批卡會漏印
it('on an iPhone offers to mark the cards only after the server says the PDF is ready', async () => {
  const token = await downloadCardsOnIphone()
  // review N4：先抓好要標記的卡，才讓分頁去轉檔，名單不會比 PDF 新
  expect(order).toEqual(['ids (tab still blank)'])
  expect(m.container.textContent).not.toContain('印好後再按標記')
  cookies = `temple_pdf=${token}`
  await vi.waitFor(() => expect(m.container.textContent).toContain('已在新分頁開啟 2 張安燈卡的 PDF，確認 PDF 正常、印好後再按標記。'), { timeout: 2000 })
  expect(buttonByText(m.container, '已印好')).toBeDefined()
})

it('on an iPhone shows the failure and no mark button when the conversion fails', async () => {
  const token = await downloadCardsOnIphone()
  cookies = `temple_pdf_failed=${token}`
  await vi.waitFor(() => expect(m.container.textContent).toContain('PDF 轉檔失敗'), { timeout: 2000 })
  expect(m.container.textContent).not.toContain('印好後再按標記')
})

it('opens the 疏文 name list with 天運 dated in this lunar year (the ceremony year), not the lantern year', async () => {
  vi.useFakeTimers({ now: new Date('2027-03-01T10:00:00+08:00'), toFake: ['Date'] })
  try {
    await m.render(<MemoryRouter><ConfirmProvider><PrintPage /></ConfirmProvider></MemoryRouter>)
    await flush(10)
    await click(buttonByText(m.container, '疏文')!)
    const [path] = vi.mocked(window.open).mock.lastCall!
    const query = new URL(String(path), 'http://x').searchParams
    expect(query.get('year')).toBe('2026')
    expect(query.get('petitionYear')).toBe('丁未')
  } finally {
    vi.useRealTimers()
  }
})
