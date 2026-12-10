// @vitest-environment jsdom
import { act, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { MemberInput } from '../api/types'
import { blur, click, focus, key, mount, type, type Mounted } from '../testing/dom'
import BirthFields from './BirthFields'

let m: Mounted
let latest: MemberInput

function Harness({ initial = {} }: { initial?: Partial<MemberInput> }) {
  const [value, setValue] = useState<MemberInput>({ name: '王', ...initial })
  latest = value
  return (
    <>
      <BirthFields value={value} onChange={setValue} idPrefix="p0" />
      <input id="p0-region" />
    </>
  )
}

beforeEach(() => { m = mount() })
afterEach(() => m.unmount())

const byId = (id: string) => m.container.querySelector<HTMLInputElement>(`#${id}`)!
const options = () => [...m.container.querySelectorAll('[role="option"]')].map((o) => o.textContent)

describe('ganzhi year dropdown', () => {
  it('lists matching years as soon as one character is typed, with their ROC years', async () => {
    await m.render(<Harness />)
    await focus(byId('p0-gz'))
    await type(byId('p0-gz'), '甲')
    expect(byId('p0-gz').getAttribute('aria-expanded')).toBe('true')
    expect(options().map((o) => o!.slice(0, 2))).toEqual(['甲子', '甲戌', '甲申', '甲午', '甲辰', '甲寅'])
    expect(options()[0]).toContain('民國')
    await type(byId('p0-gz'), '子')
    expect(options().map((o) => o!.slice(0, 2))).toEqual(['甲子', '丙子', '戊子', '庚子', '壬子'])
  })

  it('arrow keys move, Enter takes it and the cursor goes to the month', async () => {
    await m.render(<Harness />)
    await focus(byId('p0-gz'))
    await type(byId('p0-gz'), '甲')
    await key(byId('p0-gz'), 'ArrowDown')
    await key(byId('p0-gz'), 'ArrowDown')
    await key(byId('p0-gz'), 'Enter')
    expect(latest.birthGanzhi).toBe('甲申')
    expect(byId('p0-gz').value).toBe('甲申')
    expect(document.activeElement?.id).toBe('p0-mo')
    expect(m.container.textContent).not.toContain('不是六十甲子裡的組合')
  })

  it('Tab takes the highlighted one; Esc cancels what was typed; a click picks too', async () => {
    await m.render(<Harness initial={{ birthGanzhi: '丙午' }} />)
    await focus(byId('p0-gz'))
    await type(byId('p0-gz'), '庚')
    await key(byId('p0-gz'), 'Tab')
    expect(latest.birthGanzhi).toBe('庚午')

    await type(byId('p0-gz'), '壬')
    await key(byId('p0-gz'), 'Escape')
    expect(byId('p0-gz').value).toBe('庚午')
    expect(latest.birthGanzhi).toBe('庚午')

    await type(byId('p0-gz'), '亥')
    const option = [...m.container.querySelectorAll('[role="option"]')].find((o) => o.textContent?.startsWith('辛亥'))!
    await act(async () => { option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })) })
    expect(latest.birthGanzhi).toBe('辛亥')
  })

  it('leaving by clicking elsewhere does not pick for you; invalid text is kept and flagged', async () => {
    await m.render(<Harness />)
    await focus(byId('p0-gz'))
    await type(byId('p0-gz'), '甲')
    await blur(byId('p0-gz'))
    expect(latest.birthGanzhi).toBe('甲')
    expect(m.container.textContent).toContain('不是六十甲子裡的組合')
    await click([...m.container.querySelectorAll('button')].find((b) => b.textContent === '吉')!)
    expect(latest.birthGanzhi).toBeNull()
  })
})

describe('hour dropdown', () => {
  it('typing an earthly branch or a clock hour shows the result to take with Enter, then jumps to the region', async () => {
    await m.render(<Harness />)
    await focus(byId('p0-hr'))
    await type(byId('p0-hr'), '13')
    expect(options()).toEqual(['未時13–15 點'])
    expect(m.container.textContent).toContain('未時（13–15 點）')
    await key(byId('p0-hr'), 'Enter')
    expect(latest.birthHourBranch).toBe('未')
    expect(document.activeElement?.id).toBe('p0-region')
  })

  it('down arrow on an empty field lists the twelve hours and 吉 to pick by keyboard', async () => {
    await m.render(<Harness />)
    await focus(byId('p0-hr'))
    await key(byId('p0-hr'), 'ArrowDown')
    expect(options()).toHaveLength(13)
    expect(options()[0]).toBe('子時23–1 點')
    await key(byId('p0-hr'), 'ArrowDown')
    await key(byId('p0-hr'), 'ArrowDown')
    await key(byId('p0-hr'), 'Tab')
    expect(latest.birthHourBranch).toBe('寅')
    expect(byId('p0-hr').value).toBe('寅')
  })

  it('unreadable text stays with a hint and does not change the value', async () => {
    await m.render(<Harness initial={{ birthHourBranch: '子' }} />)
    await focus(byId('p0-hr'))
    await type(byId('p0-hr'), '25')
    expect(options()).toEqual([])
    await key(byId('p0-hr'), 'Enter')
    expect(byId('p0-hr').value).toBe('25')
    expect(m.container.textContent).toContain('打地支（子、丑…）或鐘點 0–23')
    expect(latest.birthHourBranch).toBe('子')
    await type(byId('p0-hr'), '')
    await key(byId('p0-hr'), 'Enter')
    expect(latest.birthHourBranch).toBeNull()
  })
})
