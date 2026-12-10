// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blur, buttonByText, click, focus, key, mount, type, type Mounted } from '../testing/dom'
import RocDateInput from './RocDateInput'

let m: Mounted
let onChange: ReturnType<typeof vi.fn>

function Harness({ initial = '2026-05-10', max = '2026-12-11' }: { initial?: string; max?: string }) {
  const [value, setValue] = useState(initial)
  return <RocDateInput id="d" label="登記日（民國）" value={value} max={max} onChange={(v) => { onChange(v); setValue(v) }} />
}

beforeEach(() => {
  m = mount()
  onChange = vi.fn()
})
afterEach(() => m.unmount())

const input = () => m.container.querySelector<HTMLInputElement>('#d')!
const calButton = () => m.container.querySelector<HTMLButtonElement>('button[aria-label="登記日（民國）：開月曆"]')!
const day = (roc: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="民國 ${roc}"]`)!

describe('RocDateInput', () => {
  it('shows the stored western date as ROC and is a plain text box, so arrow keys do not change it', async () => {
    await m.render(<Harness />)
    expect(input().type).toBe('text')
    expect(input().value).toBe('115/05/10')
    await focus(input())
    await key(input(), 'ArrowUp')
    await key(input(), 'ArrowDown')
    expect(input().value).toBe('115/05/10')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('takes typed ROC dates on Enter or when leaving the field, storing western ISO', async () => {
    await m.render(<Harness />)
    await focus(input())
    await type(input(), '1150601')
    expect(onChange).not.toHaveBeenCalled() // 打字中不換算
    await key(input(), 'Enter')
    expect(onChange).toHaveBeenLastCalledWith('2026-06-01')
    expect(input().value).toBe('115/06/01')

    await type(input(), '115/7/3')
    await blur(input())
    expect(onChange).toHaveBeenLastCalledWith('2026-07-03')
    expect(input().value).toBe('115/07/03')
  })

  it('says what is wrong with unreadable or future dates and keeps the old value', async () => {
    await m.render(<Harness />)
    await focus(input())
    await type(input(), '115/2/30')
    await blur(input())
    expect(m.container.textContent).toContain('看不懂這個日期')
    expect(input().getAttribute('aria-invalid')).toBe('true')
    await type(input(), '116/1/1')
    await key(input(), 'Enter')
    expect(m.container.textContent).toContain('不能晚於 115/12/11')
    expect(onChange).not.toHaveBeenCalled()
    await key(input(), 'Escape')
    expect(input().value).toBe('115/05/10')
  })

  it('opens a ROC calendar on the current month, picks a day by click, and blocks days after max', async () => {
    await m.render(<Harness />)
    await click(calButton())
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('民國 115 年 5 月')
    expect(day('115/05/10').closest('td')!.getAttribute('aria-selected')).toBe('true')
    await click(day('115/05/20'))
    expect(onChange).toHaveBeenLastCalledWith('2026-05-20')
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    await click(calButton())
    await click(document.querySelector('button[aria-label="上個月"]')!)
    expect(document.body.textContent).toContain('民國 115 年 4 月')
    for (let i = 0; i < 8; i++) {
      const next = document.querySelector<HTMLButtonElement>('button[aria-label="下個月"]')!
      if (next.getAttribute('aria-disabled') !== 'true') await click(next)
    }
    expect(document.body.textContent).toContain('民國 115 年 12 月')
    expect(document.querySelector<HTMLButtonElement>('button[aria-label="下個月"]')!.getAttribute('aria-disabled')).toBe('true')
    expect(day('115/12/12').disabled).toBe(true)
    expect(day('115/12/11').disabled).toBe(false)
  })

  it('crosses the year boundary in ROC and closes with Escape or 關閉', async () => {
    await m.render(<Harness initial="2026-01-15" />)
    await click(calButton())
    await click(document.querySelector('button[aria-label="上個月"]')!)
    expect(document.body.textContent).toContain('民國 114 年 12 月')
    await key(document.querySelector('[role="dialog"]')!, 'Escape')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    await click(calButton())
    await key(calButton(), 'Escape') // 焦點還在日曆按鈕上也能關
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    await click(calButton())
    await click(buttonByText(document, '關閉')!)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
})
