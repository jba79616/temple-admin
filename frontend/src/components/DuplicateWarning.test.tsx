// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DuplicateCheckPerson } from '../api/types'
import { buttonByText, click, flush, mount, type Mounted } from '../testing/dom'
import { useDuplicateWarning } from './DuplicateWarning'

const { check } = vi.hoisted(() => ({ check: vi.fn() }))
vi.mock('../api', () => ({ duplicates: { check } }))

const BORN: DuplicateCheckPerson = { name: '王大', birthGanzhi: '甲子', birthMonth: 1, birthMonthIsLeap: false, birthDay: 1 }
const MATCH = { name: '王大', people: [{ id: 1, householdId: 10, householdNumber: 100, headName: '王父', name: '王大', cityDistrict: '雲林縣元長鄉', address: '中正路1號', birthText: '甲子年 1月 1日 吉時 生' }] }

let m: Mounted
const done = vi.fn()
beforeEach(() => { m = mount() })
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function ask(people: DuplicateCheckPerson[], memberId?: number) {
  function Probe() {
    const { confirmSave, dialog } = useDuplicateWarning()
    return <><button type="button" onClick={() => { confirmSave(people, memberId).then(done) }}>存</button>{dialog}</>
  }
  await m.render(<Probe />)
  await click(buttonByText(m.container, '存')!)
  await flush()
}
const dialog = () => document.querySelector<HTMLElement>('[role=alertdialog]')

describe('duplicate warning before saving', () => {
  it('lists who is already there, and the answer decides whether to save', async () => {
    check.mockResolvedValue([MATCH])
    await ask([BORN], 7)
    expect(check).toHaveBeenCalledWith([BORN], 7)
    expect(done).not.toHaveBeenCalled()
    expect(dialog()?.textContent).toContain('戶 100（戶長 王父）')
    expect(dialog()?.textContent).toContain('雲林縣元長鄉中正路1號')
    await click(buttonByText(dialog()!, '仍要存檔')!)
    expect(done).toHaveBeenCalledWith(true)
    expect(done).toHaveBeenCalledTimes(1)
    await click(buttonByText(m.container, '存')!)
    await flush()
    await click(buttonByText(dialog()!, '返回修改')!)
    expect(done).toHaveBeenLastCalledWith(false)
  })

  it('never blocks: no match, an incomplete birth, or a failed check all go straight on', async () => {
    check.mockResolvedValue([])
    await ask([BORN])
    expect(done).toHaveBeenLastCalledWith(true)
    check.mockClear()
    await ask([{ ...BORN, birthDay: null }])
    expect(check).not.toHaveBeenCalled()
    expect(done).toHaveBeenCalledTimes(2)
    check.mockRejectedValue(new Error('斷線'))
    await ask([BORN])
    expect(done).toHaveBeenCalledTimes(3)
    expect(done).toHaveBeenLastCalledWith(true)
    expect(dialog()).toBeNull()
  })
})
