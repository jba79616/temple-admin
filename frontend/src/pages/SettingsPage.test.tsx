// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfigView } from '../api/types'
import { ConfirmProvider } from '../components/confirm'
import { chooseOption, selectOptions } from '../testing/dom'
import SettingsPage, { PRAYER_MONTHS, descriptionHint, yearChangeConfirmText, yearFromRoc } from './SettingsPage'

const { update, taisui, rebuild, reload } = vi.hoisted(() => ({ update: vi.fn(), taisui: vi.fn(), rebuild: vi.fn(), reload: vi.fn() }))
vi.mock('../api', () => ({ configs: { update, taisui }, admin: { rebuild } }))
const state = vi.hoisted(() => ({ role: 'ADMIN', configs: [] as ConfigView[] }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ me: { role: state.role } }) }))
vi.mock('../lib/config', () => ({ useConfig: () => ({ configs: state.configs, reload }) }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const cfg = (key: string, value: string): ConfigView => ({ key, value, description: null })
const baseConfigs = (prayerMonth = '十二') => [cfg('current_year', '2027'), cfg('prayer_month', prayerMonth), cfg('temple_name', '某某宮')]

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  state.role = 'ADMIN'
  state.configs = baseConfigs()
  taisui.mockResolvedValue(null)
  reload.mockResolvedValue(undefined)
  update.mockImplementation((key: string, value: string) => Promise.resolve(cfg(key, value)))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.resetAllMocks()
})

async function render() {
  await act(async () => {
    root.render(<ConfirmProvider><SettingsPage /></ConfirmProvider>)
  })
}

const yearInput = () => container.querySelector<HTMLInputElement>('#cfg-current_year')!
const monthSelect = () => container.querySelector<HTMLButtonElement>('#cfg-prayer_month')!
const saveIn = (el: Element) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '儲存')!
const yearSaveButton = () => saveIn(yearInput().closest('div')!)
const monthSaveButton = () => saveIn(monthSelect().parentElement!)
const dialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]')
/** 確認框：按確定（改年度）或取消 */
async function answer(ok: boolean) {
  const button = [...dialog()!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === (ok ? '改年度' : '取消'))!
  await click(button)
}
const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`)

async function click(el: HTMLElement) {
  await act(async () => el.click())
}

async function choose(trigger: HTMLElement, value: string) {
  await chooseOption(trigger, `${value}月`)
}

async function type(el: HTMLInputElement, text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function press(el: HTMLElement, key: string) {
  await act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
}

describe('目前年度', () => {
  it('民國年數字欄，旁邊寫干支與西元；沒有 ±1 按鈕', async () => {
    await render()
    expect(byTestId('year-current')!.textContent).toBe('民國 116 年 丁未')
    expect(container.textContent).toContain('（西元 2027）')
    expect(yearInput().type).toBe('number')
    expect(yearInput().value).toBe('116')
    expect(byTestId('year-text')!.textContent).toBe('年 丁未（西元 2027）')
    expect(yearSaveButton().disabled).toBe(true)
    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).not.toContain('+1 年')
    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).not.toContain('−1 年')
  })

  it('上下鍵加減一年，旁邊的干支西元即時跟著變，存回 DB 的是西元', async () => {
    await render()
    await press(yearInput(), 'ArrowUp')
    await press(yearInput(), 'ArrowUp')
    expect(yearInput().value).toBe('118')
    expect(byTestId('year-text')!.textContent).toBe('年 己酉（西元 2029）')
    await press(yearInput(), 'ArrowDown')
    expect(yearInput().value).toBe('117')
    expect(byTestId('year-pending')!.textContent).toContain('民國 117 年 戊申（西元 2028）')
    expect(update).not.toHaveBeenCalled() // 按儲存才改

    await click(yearSaveButton())
    await answer(true)
    expect(update).toHaveBeenCalledWith('current_year', '2028')
    expect(reload).toHaveBeenCalled()
  })

  it('直接打民國年也可以，打錯會提示且不能存', async () => {
    await render()
    await type(yearInput(), '120')
    expect(byTestId('year-text')!.textContent).toBe('年 辛亥（西元 2031）')
    await click(yearSaveButton())
    await answer(true)
    expect(update).toHaveBeenCalledWith('current_year', '2031')

    await type(yearInput(), '2027')
    expect(container.textContent).toContain('請輸入民國年（79 到 189）')
    expect(byTestId('year-text')!.textContent).toBe('年')
    expect(yearSaveButton().disabled).toBe(true)
    await type(yearInput(), '')
    expect(yearSaveButton().disabled).toBe(true)
  })

  it('上下鍵停在 79 到 189 之間', async () => {
    await render()
    await type(yearInput(), '189')
    await press(yearInput(), 'ArrowUp')
    expect(yearInput().value).toBe('189')
    await type(yearInput(), '79')
    await press(yearInput(), 'ArrowDown')
    expect(yearInput().value).toBe('79')
  })

  it('儲存前二次確認，確認框寫清楚從哪一年改成哪一年與效果；取消就不存', async () => {
    await render()
    await press(yearInput(), 'ArrowUp')
    await click(yearSaveButton())
    const message = dialog()!.textContent!
    expect(message).toContain('從民國 116 年（丁未）改成民國 117 年（戊申）')
    expect(message).toContain('新年度的勾選一開始全空')
    expect(message).toContain('民國 116 年與更早的紀錄完整保留')
    expect(message).not.toContain('西元')
    await answer(false)
    expect(dialog()).toBeNull()
    expect(update).not.toHaveBeenCalled()
  })

  it('確認文字往回改也寫對；民國年換西元', () => {
    expect(yearChangeConfirmText(2027, 2026)).toContain('從民國 116 年（丁未）改成民國 115 年（丙午）')
    expect(yearFromRoc(' 116 ')).toBe(2027)
    expect(yearFromRoc('')).toBeNaN()
    expect(yearFromRoc('2027')).toBeNaN()
  })

  it('非管理員只看得到民國年，沒有輸入欄與按鈕', async () => {
    state.role = 'STAFF'
    await render()
    expect(byTestId('year-current')!.textContent).toBe('民國 116 年 丁未')
    expect(container.querySelector('#cfg-current_year')).toBeNull()
    expect([...container.querySelectorAll('button')].filter((b) => b.textContent === '儲存').length).toBe(0)
  })
})

describe('祈福文月份', () => {
  it('下拉選單是正月到十二月，選項文字照列印印出的樣子', async () => {
    await render()
    expect(await selectOptions(monthSelect())).toEqual(['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'])
    expect(PRAYER_MONTHS).toEqual(['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'])
    expect(monthSelect().textContent).toBe('十二月')
    expect(byTestId('month-unknown')).toBeNull()
  })

  it('存回 DB 的是列印用的中文數字（不含「月」字），不用確認', async () => {
    await render()
    expect(monthSaveButton().disabled).toBe(true)
    await choose(monthSelect(), '正')
    await click(monthSaveButton())
    expect(update).toHaveBeenCalledWith('prayer_month', '正')
    await choose(monthSelect(), '十一')
    await click(monthSaveButton())
    expect(update).toHaveBeenLastCalledWith('prayer_month', '十一')
    expect(dialog()).toBeNull()
  })

  it('現有值不在選項裡時照樣顯示並提示，改選後可以存', async () => {
    state.configs = baseConfigs('臘')
    await render()
    expect(monthSelect().textContent).toBe('臘月（不在選項裡）')
    expect((await selectOptions(monthSelect()))[0]).toBe('臘月（不在選項裡）')
    expect(byTestId('month-unknown')!.textContent).toContain('目前存的是「臘」')
    await choose(monthSelect(), '十二')
    await click(monthSaveButton())
    expect(update).toHaveBeenCalledWith('prayer_month', '十二')
  })
})

describe('欄位說明', () => {
  it('說明跟標題相同就不顯示，以標題開頭只顯示多出來的部分', () => {
    expect(descriptionHint('祈福文月份', '祈福文月份')).toBe('')
    expect(descriptionHint('寺廟名稱（列印用）', '寺廟名稱（列印用）')).toBe('')
    expect(descriptionHint('寺廟地址', '寺廟地址（選填）')).toBe('（選填）')
    expect(descriptionHint('犯太歲的關係', '哪些關係算犯太歲')).toBe('哪些關係算犯太歲')
    expect(descriptionHint('寺廟地址', null)).toBe('')
  })

  it('畫面上的標題不重複說明', async () => {
    state.configs = [cfg('prayer_month', '十二'), { key: 'temple_name', value: '某某宮', description: '寺廟名稱（列印用）' }, { key: 'temple_address', value: '', description: '寺廟地址（選填）' }]
    await render()
    const labels = [...container.querySelectorAll('[data-slot="field-label"]')].map((l) => l.textContent)
    expect(labels).toEqual(['祈福文月份', '寺廟名稱（列印用）', '寺廟地址（選填）'])
  })

  it('儲存按鈕不縮也不換行', async () => {
    await render()
    const saves = [...container.querySelectorAll('button')].filter((b) => b.textContent === '儲存')
    expect(saves.length).toBe(3)
    saves.forEach((b) => {
      expect(b.className).toContain('whitespace-nowrap')
      expect(b.className).toContain('shrink-0')
    })
  })
})

describe('帖子標籤位置微調', () => {
  const offsetConfigs = (y = '0', x = '0') => [cfg('current_year', '2027'), cfg('label_offset_x', x), cfg('label_offset_y', y), cfg('prayer_month', '十二')]
  const offsetInput = (axis: 'y' | 'x') => container.querySelector<HTMLInputElement>(`#cfg-label_offset_${axis}`)!
  const offsetSave = () => saveIn(offsetInput('y').closest('div')!)

  it('上下、左右合成一欄，數字欄跟年度欄同一套（number、置中）', async () => {
    state.configs = offsetConfigs('3', '-2')
    await render()
    expect([...container.querySelectorAll('label')].filter((l) => l.textContent === '帖子標籤位置微調')).toHaveLength(1)
    expect(offsetInput('y').type).toBe('number')
    expect(offsetInput('y').className).toContain('text-center')
    expect(offsetInput('y').value).toBe('3')
    expect(offsetInput('x').value).toBe('-2')
    expect(offsetSave().disabled).toBe(true)
    expect(container.textContent).toContain('正數往下')
    expect(container.textContent).toContain('印校正頁')
  })

  it('上下鍵一次 0.5，按儲存才存，只送有改的那個', async () => {
    state.configs = offsetConfigs()
    await render()
    await press(offsetInput('y'), 'ArrowUp')
    await press(offsetInput('y'), 'ArrowUp')
    await press(offsetInput('y'), 'ArrowDown')
    expect(offsetInput('y').value).toBe('0.5')
    expect(update).not.toHaveBeenCalled()
    await click(offsetSave())
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith('label_offset_y', '0.5')
    expect(reload).toHaveBeenCalled()
    expect(dialog()).toBeNull()
  })

  it('打的值存成最簡寫法（+3、3.0 都存 3）；超過範圍提示且不能存', async () => {
    state.configs = offsetConfigs()
    await render()
    // 照校正頁打「+3」：「+」被略過（數字欄不接受開頭的 +），打出來是 3
    const plus = new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true })
    await act(async () => { offsetInput('x').dispatchEvent(plus) })
    expect(plus.defaultPrevented).toBe(true)
    await type(offsetInput('x'), '3.0')
    await click(offsetSave())
    expect(update).toHaveBeenCalledWith('label_offset_x', '3')
    await type(offsetInput('x'), '10.5')
    expect(offsetInput('x').getAttribute('aria-invalid')).toBe('true')
    expect(container.textContent).toContain('請填 -10 到 10 的公釐數')
    expect(offsetSave().disabled).toBe(true)
  })

  it('邊緣安全距離在同一欄，跟位移一起按儲存；不收負數', async () => {
    state.configs = [...offsetConfigs(), cfg('label_edge_margin', '7')]
    await render()
    expect([...container.querySelectorAll('label')].filter((l) => l.textContent === '帖子標籤位置微調')).toHaveLength(1)
    const edge = container.querySelector<HTMLInputElement>('#cfg-label_edge_margin')!
    expect(edge.value).toBe('7')
    expect(container.textContent).toContain('只移第一排（往下）和最後一排（往上）')
    await type(edge, '-1')
    expect(container.textContent).toContain('邊緣安全距離請填 0 到 10')
    expect(offsetSave().disabled).toBe(true)
    await type(edge, '6.5')
    await click(offsetSave())
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith('label_edge_margin', '6.5')
  })

  it('非管理員看得到目前的值，欄位停用、沒有儲存', async () => {
    state.role = 'STAFF'
    state.configs = offsetConfigs('1.5', '0')
    await render()
    expect(offsetInput('y').value).toBe('1.5')
    expect(offsetInput('y').disabled).toBe(true)
    expect(offsetInput('x').disabled).toBe(true)
    expect(offsetSave()).toBeUndefined()
  })
})
