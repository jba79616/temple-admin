// @vitest-environment jsdom
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HouseholdDetail, LightType, MemberView } from '../../api/types'
import LanternMatrix from '../../components/LanternMatrix'
import { buttonByText, click, mount, type Mounted } from '../../testing/dom'
import { useLanternEdits } from './useLanternEdits'

const type = (id: number, name: string, price: number, over: Partial<LightType> = {}): LightType => ({
  id, category: 'GENERAL', name, shortName: name.slice(0, 2), price, taisui: false, sortOrder: id, active: true, legacyCode: null, ...over,
})
const TYPES = [type(1, '光明燈', 300), type(2, '太歲燈', 500, { taisui: true }), type(3, '文昌燈', 400), type(9, '乾', 1000, { category: 'BAGUA' })]
const member = (id: number, name: string, head = false) => ({ id, name, head, gender: 'M', birthText: '吉', zodiac: null, taisui: null }) as MemberView
const DETAIL = {
  id: 1, householdNumber: 5, members: [member(11, '王大', true), member(12, '王二'), member(13, '王三')],
  // 王大今年已安光明燈：全戶安光明時不重複收費
  records: [{ memberId: 11, lightTypeId: 1, unitPrice: 300 }],
} as HouseholdDetail

/** 跟戶頁同樣的接法：useLanternEdits 的狀態接到矩陣的「全戶」列，下面顯示應收。 */
function Harness() {
  const edits = useLanternEdits(DETAIL, TYPES)
  const { reset } = edits
  useEffect(() => reset(DETAIL.records), [reset])
  return (
    <>
      <LanternMatrix members={DETAIL.members} lightTypes={edits.visibleTypes} cells={edits.cells} onToggle={edits.toggle}
        showPrice={false} showBagua={false} fillAll={{ isOn: edits.fillOn, count: edits.fillCount, onToggle: edits.toggleFill }} />
      <output id="due">{edits.changes.due}</output>
      <output id="adds">{edits.changes.adds.map((a) => `${a.member.name}${a.type.name}`).join(',')}</output>
    </>
  )
}

let m: Mounted
beforeEach(() => { m = mount() })
afterEach(() => m.unmount())

const due = () => m.container.querySelector('#due')!.textContent
const adds = () => m.container.querySelector('#adds')!.textContent
const chip = (label: string) => m.container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!

describe('whole-household lantern buttons', () => {
  it('shows one button per general lantern (not bagua) with how many people it would add', async () => {
    await m.render(<Harness />)
    const fillButtons = [...m.container.querySelectorAll('button[aria-label^="全戶安"]')].map((b) => b.getAttribute('aria-label'))
    expect(fillButtons).toEqual(['全戶安光明燈', '全戶安太歲燈', '全戶安文昌燈'])
    expect(chip('全戶安光明燈').textContent).toContain('＋2 人')
    expect(chip('全戶安文昌燈').textContent).toContain('＋3 人')
    expect(m.container.textContent).toContain('全戶（3 人）')
  })

  it('ticks everyone who does not have it yet, without charging the one already lit, and the due updates', async () => {
    await m.render(<Harness />)
    await click(chip('全戶安光明燈'))
    expect(adds()).toBe('王二光明燈,王三光明燈')
    expect(due()).toBe('600')
    expect(chip('全戶安光明燈').getAttribute('aria-pressed')).toBe('true')
    expect(chip('王大 光明燈').className).toContain('chip-existing')

    await click(chip('全戶安文昌燈'))
    expect(due()).toBe('1800')
  })

  it('pressing again cancels only what that button ticked', async () => {
    await m.render(<Harness />)
    await click(chip('王二 文昌燈')) // 先手動勾王二文昌
    await click(chip('全戶安文昌燈'))
    expect(due()).toBe('1200')
    await click(chip('王三 文昌燈')) // 中途手動取消王三
    expect(due()).toBe('800')
    await click(chip('全戶安文昌燈'))
    expect(adds()).toBe('王二文昌燈')
    expect(due()).toBe('400')
    expect(chip('全戶安文昌燈').getAttribute('aria-pressed')).toBe('false')
  })

  it('leaves a lantern marked for cancelling alone and is disabled when everyone has it', async () => {
    await m.render(<Harness />)
    await click(chip('王大 光明燈')) // 本次取消王大的光明燈
    expect(due()).toBe('-300')
    await click(chip('全戶安光明燈'))
    expect(chip('王大 光明燈').className).toContain('chip-remove')
    expect(due()).toBe('300')

    await click(chip('全戶安光明燈'))
    await click(chip('王大 光明燈')) // 復原成已安
    await click(chip('王二 光明燈'))
    await click(chip('王三 光明燈'))
    expect(chip('全戶安光明燈').disabled).toBe(true)
    expect(chip('全戶安光明燈').textContent).toContain('都已安')
    expect(buttonByText(m.container, '全戶太歲燈')!.disabled).toBe(false)
  })
})
