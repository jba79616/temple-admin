// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfigView, MailingView } from '../../api/types'
import { cellPaddingTop, edgeShifts } from '@/lib/labelEdge'
import { marksKey } from '@/lib/labelReprint'
import { compareForMail } from '@/lib/mailing'
import { SAVE_DELAY_MS } from './LabelOffsetControls'
import LabelsPrint from './LabelsPrint'

const { list, update, reload } = vi.hoisted(() => ({ list: vi.fn(), update: vi.fn(), reload: vi.fn() }))
vi.mock('@/api', () => ({ mailing: { list }, configs: { update } }))
const state = vi.hoisted(() => ({ role: 'ADMIN', configs: [] as ConfigView[], loaded: true, loadError: '' }))
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ me: { role: state.role } }) }))
vi.mock('@/lib/config', () => ({ useConfig: () => ({ configs: state.configs, loaded: state.loaded, loadError: state.loadError, reload, currentYear: 2027, yearLabel: '民國 116 年 丁未' }) }))
const { ask } = vi.hoisted(() => ({ ask: vi.fn() }))
vi.mock('@/components/confirm', () => ({ useConfirm: () => ask }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const cfg = (key: string, value: string): ConfigView => ({ key, value, description: null })
const offsets = (y: string, x: string) => [cfg('label_offset_x', x), cfg('label_offset_y', y)]
const recipient = (id: number): MailingView => ({
  id, householdId: null, householdNumber: null, headName: null, recipientName: null, name: `收件人${id}`, zip: '100', city: null, district: null,
  address: `臺北市中正區某路${id}號`, active: true, overseas: false, version: 0, source: null, note: null,
})

let container: HTMLDivElement
let root: Root
let search = ''

function Search() {
  search = useLocation().search
  return null
}

beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  state.role = 'ADMIN'
  state.configs = offsets('0', '0')
  state.loaded = true
  state.loadError = ''
  list.mockResolvedValue(Array.from({ length: 20 }, (_, i) => recipient(i + 1)))
  reload.mockResolvedValue(undefined)
  // 跟真的後端一樣：存了之後重讀設定會拿到新值
  update.mockImplementation((key: string, value: string) => {
    state.configs = state.configs.map((c) => (c.key === key ? cfg(key, value) : c))
    return Promise.resolve(cfg(key, value))
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.resetAllMocks()
  vi.useRealTimers()
})

async function renderAt(url: string) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/print/labels" element={<><LabelsPrint /><Search /></>} /></Routes>
      </MemoryRouter>,
    )
  })
}

const sheets = () => [...container.querySelectorAll<HTMLElement>('.sheet')]
const grid = (sheet: HTMLElement) => sheet.querySelector<HTMLElement>('.grid')!
const input = (axis: 'y' | 'x' | 'edge') => container.querySelector<HTMLInputElement>(`#label-offset-${axis}`)!
const status = () => container.querySelector('[data-label-offset-status]')!.textContent
const button = (name: string) => [...container.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === name)

async function type(el: HTMLInputElement, text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function press(el: HTMLElement, key: string) {
  await act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
}

describe('帖子標籤的位移', () => {
  it('位移 0：格子容器只有原本的樣式，沒有 transform、紙張不裁切', async () => {
    await renderAt('/print/labels')
    expect(sheets()).toHaveLength(2)
    const g = grid(sheets()[0])
    expect(g.getAttribute('style')).toBe('grid-template-columns: repeat(2, 105mm); grid-auto-rows: 33mm;')
    expect(sheets()[0].className).not.toContain('overflow-hidden')
    expect(input('y').value).toBe('0')
    expect(input('x').value).toBe('0')
  })

  it('後端存的位移套在每一頁：整個格子平移、每格大小不變、固定 9 排，超出紙張的部分裁掉', async () => {
    state.configs = offsets('3', '-2')
    await renderAt('/print/labels')
    for (const sheet of sheets()) {
      const g = grid(sheet)
      expect(g.style.transform).toBe('translate(-2mm, 3mm)')
      expect(g.style.gridTemplateColumns).toBe('repeat(2, 105mm)')
      expect(g.style.gridAutoRows).toBe('33mm')
      expect(g.style.gridTemplateRows).toBe('repeat(9, 33mm)')
      expect(sheet.className).toContain('overflow-hidden')
    }
    expect(input('y').value).toBe('3')
    expect(input('x').value).toBe('-2')
  })

  it('設定還沒讀到前不畫紙張（伺服器轉 PDF 才不會抓到沒套位移的版面）；讀失敗就報錯', async () => {
    state.loaded = false
    await renderAt('/print/labels')
    expect(sheets()).toHaveLength(0)
    expect(container.textContent).toContain('載入中')
    state.loadError = '連不上伺服器'
    await renderAt('/print/labels')
    expect(container.querySelector('.page.error')!.textContent).toContain('連不上伺服器')
  })

  it('工具列上下鍵一次 0.5，畫面馬上移，停手後自動存到後端', async () => {
    vi.useFakeTimers()
    await renderAt('/print/labels')
    await press(input('y'), 'ArrowUp')
    await press(input('y'), 'ArrowUp')
    await press(input('x'), 'ArrowDown')
    expect(input('y').value).toBe('1')
    expect(input('x').value).toBe('-0.5')
    expect(grid(sheets()[0]).style.transform).toBe('translate(-0.5mm, 1mm)')
    expect(update).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(SAVE_DELAY_MS + 10) })
    expect(update).toHaveBeenCalledWith('label_offset_y', '1')
    expect(update).toHaveBeenCalledWith('label_offset_x', '-0.5')
    expect(reload).toHaveBeenCalled()
    expect(status()).toContain('已儲存')
  })

  it('離開欄位馬上存，之後的自動存不會重送；另一欄還沒存好前不說已儲存', async () => {
    vi.useFakeTimers()
    await renderAt('/print/labels')
    await press(input('y'), 'ArrowUp')
    await act(async () => { input('y').dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith('label_offset_y', '0.5')
    await press(input('x'), 'ArrowUp')
    expect(status()).toBe('儲存中…')
    await act(async () => { vi.advanceTimersByTime(SAVE_DELAY_MS + 10) })
    expect(update).toHaveBeenCalledTimes(2)
    expect(update).toHaveBeenLastCalledWith('label_offset_x', '0.5')
  })

  it('直接打數字也可以；超過範圍框變紅、不存，畫面用原本存的值', async () => {
    vi.useFakeTimers()
    state.configs = offsets('2', '0')
    await renderAt('/print/labels')
    await type(input('y'), '12')
    expect(input('y').getAttribute('aria-invalid')).toBe('true')
    expect(status()).toContain('-10 到 10')
    expect(grid(sheets()[0]).style.transform).toBe('translate(0mm, 2mm)')
    await act(async () => { vi.advanceTimersByTime(SAVE_DELAY_MS * 2) })
    expect(update).not.toHaveBeenCalled()
    // 打錯時按上下鍵，從存的值開始加減
    await press(input('y'), 'ArrowDown')
    expect(input('y').value).toBe('1.5')
    await type(input('y'), '-1.5')
    await act(async () => { vi.advanceTimersByTime(SAVE_DELAY_MS + 10) })
    expect(update).toHaveBeenCalledWith('label_offset_y', '-1.5')
  })

  it('上下鍵停在 ±10', async () => {
    state.configs = offsets('9.8', '-10')
    await renderAt('/print/labels')
    await press(input('y'), 'ArrowUp')
    expect(input('y').value).toBe('10')
    await press(input('y'), 'ArrowUp')
    expect(input('y').value).toBe('10')
    await press(input('x'), 'ArrowDown')
    expect(input('x').value).toBe('-10')
  })

  it('非管理員看得到位移、照樣套用，但欄位停用、不能改', async () => {
    state.role = 'STAFF'
    state.configs = offsets('1.5', '0')
    await renderAt('/print/labels')
    expect(input('y').disabled).toBe(true)
    expect(input('x').disabled).toBe(true)
    expect(input('y').value).toBe('1.5')
    expect(status()).toBe('只有管理員能改位移')
    expect(grid(sheets()[0]).style.transform).toBe('translate(0mm, 1.5mm)')
  })
})

describe('校正頁', () => {
  const calibration = () => container.querySelector<HTMLElement>('[data-calibration]')!
  const rulers = (kind: string) => [...calibration().querySelectorAll<SVGGElement>(`[data-ruler="${kind}"]`)]
  const tick = (ruler: Element, value: number) => ruler.querySelector<SVGLineElement>(`[data-tick="${value}"]`)!
  const label = (ruler: Element, value: number) => ruler.querySelector<SVGTextElement>(`[data-label="${value}"]`)!
  const num = (el: Element, attr: string) => Number(el.getAttribute(attr))

  it('?calibration=1 畫一張 A4 校正頁，不讀名單；標題、說明、目前位移都在', async () => {
    await renderAt('/print/labels?calibration=1')
    expect(list).not.toHaveBeenCalled()
    expect(sheets()).toHaveLength(1)
    expect(document.title).toBe('帖子標籤校正頁')
    const note = calibration().querySelector('[data-calibration-note]')!.textContent!
    expect(note).toContain('用白紙印這張，疊在標籤紙上對著光看。')
    expect(note).toContain('填好再印一張校正頁，撕線都對到 0 就對了。')
    expect(calibration().querySelector('[data-calibration-current]')!.textContent).toBe('目前：上下 +0.0mm、左右 +0.0mm')
    // 位移 0 時整張不平移
    expect(calibration().querySelector<HTMLElement>('.absolute.inset-0')!.getAttribute('style')).toBeNull()
  })

  it('16 把直尺的 0 對在 8 條橫撕線、左右兩欄中間；往下是正數', async () => {
    await renderAt('/print/labels?calibration=1')
    const vertical = rulers('vertical')
    expect(vertical).toHaveLength(16)
    expect(vertical.map((r) => num(r, 'data-tear'))).toEqual([33, 33, 66, 66, 99, 99, 132, 132, 165, 165, 198, 198, 231, 231, 264, 264])
    for (const r of vertical) {
      const tear = num(r, 'data-tear')
      expect(num(tick(r, 0), 'y1')).toBe(tear)
      expect(num(tick(r, 0), 'y2')).toBe(tear)
      expect([52.5, 157.5]).toContain((num(tick(r, 0), 'x1') + num(tick(r, 0), 'x2')) / 2)
      for (let v = -6; v <= 6; v++) {
        expect(num(tick(r, v), 'y1')).toBe(tear + v)
        expect(label(r, v).textContent).toBe(v === 0 ? '0' : v > 0 ? `+${v}` : `${v}`)
        expect(num(label(r, v), 'y')).toBe(tear + v)
      }
      expect(r.querySelectorAll('[data-tick]')).toHaveLength(13)
      expect(label(r, 0).getAttribute('font-weight')).toBe('700')
      expect(label(r, 3).getAttribute('font-weight')).toBe('400')
    }
  })

  it('3 把橫尺的 0 對在中間直撕線 105mm，在第 2、5、8 排中間；往右是正數', async () => {
    await renderAt('/print/labels?calibration=1')
    const horizontal = rulers('horizontal')
    expect(horizontal.map((r) => num(r, 'data-row'))).toEqual([2, 5, 8])
    for (const r of horizontal) {
      expect(num(tick(r, 0), 'x1')).toBe(105)
      for (let v = -6; v <= 6; v++) {
        expect(num(tick(r, v), 'x1')).toBe(105 + v)
        expect(num(label(r, v), 'x')).toBe(105 + v)
      }
      expect(label(r, 4).textContent).toBe('+4')
      expect(label(r, -4).textContent).toBe('-4')
    }
    expect(horizontal.map((r) => (num(tick(r, 0), 'y1') + num(tick(r, 0), 'y2')) / 2)).toEqual([49.5, 148.5, 247.5])
  })

  it('套用目前位移：整張一起平移，標出目前的值', async () => {
    state.configs = offsets('3', '-2')
    await renderAt('/print/labels?calibration=1')
    expect(calibration().querySelector<HTMLElement>('.absolute.inset-0')!.style.transform).toBe('translate(-2mm, 3mm)')
    expect(calibration().querySelector('[data-calibration-current]')!.textContent).toBe('目前：上下 +3.0mm、左右 -2.0mm')
    expect(calibration().className).toContain('overflow-hidden')
  })

  it('標籤頁按「印校正頁」：同一個點擊裡換成校正頁再叫出列印，網址加上 ?calibration=1；可以回到標籤', async () => {
    await renderAt('/print/labels')
    let printed: Element | null = null
    const print = vi.spyOn(window, 'print').mockImplementation(() => { printed = container.querySelector('[data-calibration]') })
    await act(async () => button('印校正頁')!.click())
    expect(print).toHaveBeenCalledTimes(1)
    expect(printed).not.toBeNull()
    expect(search).toBe('?calibration=1')
    expect(button('下載校正頁 PDF')).toBeDefined()
    await act(async () => button('回到標籤')!.click())
    expect(search).toBe('')
    expect(container.querySelector('[data-calibration]')).toBeNull()
    expect(sheets()).toHaveLength(2)
  })
})

describe('帖子標籤的版面', () => {
  it('每格位置固定：上內距、地址框固定兩行高、姓名空 5pt；郵遞區號和地址 15pt、字距 −2pt', async () => {
    await renderAt('/print/labels')
    const cells = [...container.querySelectorAll<HTMLElement>('[data-label-cell]')]
    expect(cells).toHaveLength(20)
    // 第 2～8 排不受邊緣安全距離影響
    const cell = cells[2]
    expect(cell.className).not.toContain('justify-center')
    expect(cell.style.padding).toBe('4.6mm 5.4mm 0px 0px')
    const [addr, name] = [...cell.children] as HTMLElement[]
    expect(addr.style.height).toBe('36pt')
    expect(addr.style.lineHeight).toBe('1.2')
    expect(addr.textContent).toMatch(/^100臺北市中正區某路\d+號$/)
    expect(addr.style.paddingLeft).toBe('19.1mm')
    expect(addr.style.fontSize).toBe('15pt')
    expect(addr.style.letterSpacing).toBe('-2pt')
    expect(addr.dataset.addressLines).toBe('1')
    expect(addr.querySelector('span')!.style.fontSize).toBe('15pt')
    expect(name.textContent).toMatch(/^收件人\d+$/)
    expect(name.style.marginTop).toBe('5pt')
  })
})

describe('邊緣安全距離', () => {
  const cells = () => [...container.querySelectorAll<HTMLElement>('[data-label-cell]')]
  const paddingTop = (cell: HTMLElement) => cell.style.padding.split(' ')[0]
  const warning = () => container.querySelector('[data-label-edge-warning]')?.textContent ?? ''

  it('預設 7mm：每頁第 1 排整組往下、第 9 排整組往上，第 2～8 排與左右、字級都不動', async () => {
    const { top, bottom } = edgeShifts(7, 0)
    expect(top.mm).toBeGreaterThan(0)
    expect(bottom.mm).toBeGreaterThan(0)
    await renderAt('/print/labels')
    expect(input('edge').value).toBe('7')
    const all = cells()
    // 第一頁 18 張、第二頁 2 張（也是第 1 排）
    const pad = all.map(paddingTop)
    const first = `${cellPaddingTop(0, { top, bottom })}mm`
    const last = `${cellPaddingTop(17, { top, bottom })}mm`
    expect(parseFloat(first)).toBeCloseTo(4.6 + top.mm, 3)
    expect(parseFloat(last)).toBeCloseTo(4.6 - bottom.mm, 3)
    expect(pad.slice(0, 2)).toEqual([first, first])
    expect(new Set(pad.slice(2, 16))).toEqual(new Set(['4.6mm']))
    expect(pad.slice(16, 18)).toEqual([last, last])
    expect(pad.slice(18)).toEqual(pad.slice(0, 2))
    for (const c of all) expect(c.style.padding.endsWith(' 5.4mm 0px 0px')).toBe(true)
    expect(warning()).toBe('')
  })

  it('跟上下位移疊加：整頁往下 1mm 時第一排少移 1mm、最後一排多移 1mm', async () => {
    state.configs = [...offsets('1', '0'), cfg('label_edge_margin', '7')]
    await renderAt('/print/labels')
    const shifts = edgeShifts(7, 1)
    expect(shifts.top.px).toBe(edgeShifts(7, 0).top.px - 4)
    expect(shifts.bottom.px).toBe(edgeShifts(7, 0).bottom.px + 4)
    expect(paddingTop(cells()[0])).toBe(`${cellPaddingTop(0, shifts)}mm`)
    expect(paddingTop(cells()[17])).toBe(`${cellPaddingTop(17, shifts)}mm`)
    expect(grid(sheets()[0]).style.transform).toBe('translate(0mm, 1mm)')
  })

  it('設成 0 就跟原本一樣；工具列改了馬上移、停手後存到 label_edge_margin', async () => {
    vi.useFakeTimers()
    state.configs = [...offsets('0', '0'), cfg('label_edge_margin', '0')]
    await renderAt('/print/labels')
    expect(new Set(cells().map(paddingTop))).toEqual(new Set(['4.6mm']))
    await type(input('edge'), '7.5')
    expect(paddingTop(cells()[0])).not.toBe('4.6mm')
    await act(async () => { vi.advanceTimersByTime(SAVE_DELAY_MS + 10) })
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith('label_edge_margin', '7.5')
  })

  it('負數、超過 10 框變紅、不存；上下鍵停在 0', async () => {
    vi.useFakeTimers()
    state.configs = [...offsets('0', '0'), cfg('label_edge_margin', '0.5')]
    await renderAt('/print/labels')
    await press(input('edge'), 'ArrowDown')
    await press(input('edge'), 'ArrowDown')
    expect(input('edge').value).toBe('0')
    await type(input('edge'), '-1')
    expect(input('edge').getAttribute('aria-invalid')).toBe('true')
    expect(status()).toContain('邊緣安全距離請填 0 到 10')
    await act(async () => { vi.advanceTimersByTime(SAVE_DELAY_MS * 2) })
    expect(update).not.toHaveBeenCalled()
  })

  it('安全距離大到貼紙格擋住時提醒實際剩多少，內容不超出格子', async () => {
    state.configs = [...offsets('0', '0'), cfg('label_edge_margin', '10')]
    await renderAt('/print/labels')
    expect(warning()).toContain('最後一排離下緣只剩')
    expect(parseFloat(paddingTop(cells()[17]))).toBeCloseTo(4.6 - 17 * 25.4 / 96, 3)
  })

  it('校正頁的工具列也有這一欄，跟上下位移放在一起', async () => {
    await renderAt('/print/labels?calibration=1')
    const fields = [...container.querySelectorAll('[data-label-offset] input')].map((e) => e.id)
    expect(fields).toEqual(['label-offset-y', 'label-offset-edge', 'label-offset-x'])
  })
})

describe('帖子標籤的長地址', () => {
  it('兩行地址照樣 15pt、姓名位置不變；15pt 要三行以上才縮字（字距照比例），郵遞區號不縮', async () => {
    list.mockResolvedValue([
      { ...recipient(1), address: '臺北市中正區中華路2段313巷1之18號' },
      { ...recipient(2), address: '臺北市信義區永春里忠孝東路五段790巷62弄6號4樓' },
      { ...recipient(3), address: '臺北市信義區永春里忠孝東路五段790巷62弄6號4樓之1再加上很多很多很多很多很多很多很多很多很多字' },
    ])
    await renderAt('/print/labels')
    const addrs = [...container.querySelectorAll<HTMLElement>('[data-address-pt]')]
    const byText = (t: string) => addrs.find((a) => a.textContent!.includes(t))!
    expect(byText('313巷').dataset).toMatchObject({ addressPt: '15', addressLines: '1' })
    expect(byText('4樓').dataset).toMatchObject({ addressPt: '15', addressLines: '2' })
    const longest = byText('很多很多')
    const pt = Number(longest.dataset.addressPt)
    expect(pt).toBeLessThan(15)
    expect(longest.dataset.addressLines).toBe('2')
    expect(longest.style.letterSpacing).toBe(`${-2 * pt / 15}pt`)
    expect(longest.querySelector('span')!.style.fontSize).toBe('15pt')
    // 地址框高度不跟著字級變，姓名的位置每張一樣
    expect(new Set(addrs.map((a) => a.style.height))).toEqual(new Set(['36pt']))
  })
})

describe('補印印壞的', () => {
  /** 名單照寄送順序排好後的 id（測試資料的地址排序跟 id 不一定一樣） */
  const ordered = () => Array.from({ length: 20 }, (_, i) => recipient(i + 1)).sort(compareForMail).map((r) => r.id)
  const stored = () => JSON.parse(localStorage.getItem(marksKey(2027)) ?? '[]') as number[]
  const markCell = (id: number) => container.querySelector<HTMLButtonElement>(`[data-label-mark-cell="${id}"]`)!
  const names = (sheet: HTMLElement) => [...sheet.querySelectorAll<HTMLElement>('[data-label-cell]')].map((c) => (c.dataset.labelBlank !== undefined ? null : c.lastElementChild!.textContent))

  it('整份標籤的工具列按「標記印壞的」進到標記模式，格子標出第幾頁、第幾排、左右', async () => {
    await renderAt('/print/labels')
    await act(async () => button('標記印壞的')!.click())
    expect(search).toBe('?mark=1')
    expect(container.querySelector('[data-label-marker]')).not.toBeNull()
    expect(container.querySelectorAll('[data-label-mark-page]')).toHaveLength(2)
    const ids = ordered()
    expect(markCell(ids[0]).getAttribute('aria-label')).toBe(`第 1 頁 第 1 排 左 收件人${ids[0]}`)
    expect(markCell(ids[17]).getAttribute('aria-label')).toBe(`第 1 頁 第 9 排 右 收件人${ids[17]}`)
    expect(markCell(ids[18]).getAttribute('aria-label')).toBe(`第 2 頁 第 1 排 左 收件人${ids[18]}`)
  })

  it('點格子標記、再點取消；存在 localStorage（依年度），重新整理還在', async () => {
    await renderAt('/print/labels?mark=1')
    const ids = ordered()
    await act(async () => markCell(ids[17]).click())
    await act(async () => markCell(ids[0]).click())
    expect(markCell(ids[0]).getAttribute('aria-pressed')).toBe('true')
    expect(stored()).toEqual([ids[17], ids[0]])
    expect(container.querySelector('[data-label-mark-count]')!.textContent).toBe('已標記 2 張')
    // 已標記清單依整份的順序
    const listed = [...container.querySelectorAll('[data-label-marked-list] li')].map((li) => li.textContent)
    expect(listed[0]).toContain('第 1 頁 第 1 排 左')
    expect(listed[1]).toContain('第 1 頁 第 9 排 右')

    await act(async () => markCell(ids[17]).click())
    expect(stored()).toEqual([ids[0]])

    act(() => root.unmount())
    root = createRoot(container)
    await renderAt('/print/labels?mark=1')
    expect(markCell(ids[0]).getAttribute('aria-pressed')).toBe('true')
    expect(localStorage.getItem(marksKey(2026))).toBeNull()
  })

  it('用姓名或地址搜尋後標記；清單裡可一張張移除，也可全部清除', async () => {
    await renderAt('/print/labels?mark=1')
    const box = container.querySelector<HTMLInputElement>('input[aria-label="搜尋姓名或地址"]')!
    await type(box, '收件人7')
    const results = container.querySelector('[data-label-search-results]')!
    expect(results.textContent).toContain('收件人7')
    await act(async () => [...results.querySelectorAll('button')].find((b) => b.textContent === '標記')!.click())
    expect(stored()).toEqual([7])

    await type(box, '某路12號')
    await act(async () => [...container.querySelector('[data-label-search-results]')!.querySelectorAll('button')].find((b) => b.textContent === '標記')!.click())
    expect(stored()).toEqual([7, 12])

    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="移除 收件人7"]')!.click())
    expect(stored()).toEqual([12])

    ask.mockResolvedValue(true)
    await act(async () => button('全部清除')!.click())
    expect(ask).toHaveBeenCalled()
    expect(localStorage.getItem(marksKey(2027))).toBeNull()
  })

  it('預覽只印標記的：網址帶 id 與起始格（伺服器轉 PDF 看不到 localStorage）', async () => {
    const ids = ordered()
    localStorage.setItem(marksKey(2027), JSON.stringify([ids[3], ids[1]]))
    await renderAt('/print/labels?mark=1&start=5')
    expect(container.querySelector('[data-label-reprint-summary]')!.textContent).toBe('2 張，前面空 4 格，共 1 頁')
    await act(async () => button('預覽／列印標記的')!.click())
    expect(search).toBe(`?only=${ids[1]}.${ids[3]}&start=5`)
    expect(sheets()).toHaveLength(1)
    expect(names(sheets()[0])).toEqual([null, null, null, null, `收件人${ids[1]}`, `收件人${ids[3]}`])
  })

  it('只印標記的：前面留空、依整份順序排，第 1／9 排避邊跟整份一樣；不認得的 id 提醒不印', async () => {
    const ids = ordered()
    await renderAt(`/print/labels?only=${ids[5]}.999.${ids[2]}.${ids[9]}&start=17`)
    const pages = sheets()
    expect(pages).toHaveLength(2)
    expect(names(pages[0]).slice(16)).toEqual([`收件人${ids[2]}`, `收件人${ids[5]}`])
    expect(names(pages[1])).toEqual([`收件人${ids[9]}`])
    expect(container.querySelector('[data-print-notice]')!.textContent).toContain('1 張標記已不在寄送名單')
    const edges = edgeShifts(7, 0)
    const pad = (sheet: HTMLElement, i: number) => sheet.querySelectorAll<HTMLElement>('[data-label-cell]')[i].style.padding.split(' ')[0]
    expect(pad(pages[0], 16)).toBe(`${cellPaddingTop(16, edges)}mm`)
    expect(pad(pages[1], 0)).toBe(`${cellPaddingTop(0, edges)}mm`)
    expect(cellPaddingTop(16, edges)).toBeLessThan(4.6)
    expect(cellPaddingTop(0, edges)).toBeGreaterThan(4.6)
    expect(document.title).toBe('帖子標籤補印 3 張')
  })
})
