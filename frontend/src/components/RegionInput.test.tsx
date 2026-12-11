// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blur, focus, key, mount, type, type Mounted } from '../testing/dom'
import RegionInput from './RegionInput'

let m: Mounted
let onChange: ReturnType<typeof vi.fn>

function Harness({ city = null, district = null }: { city?: string | null; district?: string | null }) {
  const [value, setValue] = useState({ city, district })
  return (
    <>
      <RegionInput id="r" city={value.city} district={value.district} blankLabel="＝沿用戶" nextFieldId="addr"
        onChange={(patch) => { onChange(patch); setValue(patch) }} />
      <input id="addr" />
      <input id="phone" />
    </>
  )
}

beforeEach(async () => {
  m = mount()
  onChange = vi.fn()
})
afterEach(() => m.unmount())

const input = () => m.container.querySelector<HTMLInputElement>('#r')!
const options = () => [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent)

describe('RegionInput', () => {
  it('lists matching city + township pairs as you type and Enter picks the highlighted one, then jumps to the address', async () => {
    await m.render(<Harness />)
    await focus(input())
    await type(input(), '長')
    expect(input().getAttribute('aria-expanded')).toBe('true')
    expect(options().slice(0, 2)).toEqual(['屏東縣 長治鄉908', '臺東縣 長濱鄉962'])
    expect(options()).toContain('雲林縣 元長鄉655')

    await key(input(), 'ArrowDown')
    expect(document.querySelector('[aria-selected="true"]')!.textContent).toBe('臺東縣 長濱鄉962')
    await key(input(), 'ArrowUp')
    await key(input(), 'ArrowUp') // 從第一筆往上繞到最後一筆
    await key(input(), 'ArrowDown')
    await key(input(), 'Enter')

    expect(onChange).toHaveBeenLastCalledWith({ city: '屏東縣', district: '長治鄉' })
    expect(document.activeElement?.id).toBe('addr')
    expect(input().value).toBe('屏東縣 長治鄉')
    expect(m.container.textContent).toContain('郵遞區號 908')
  })

  it('finds 臺 names when 台 is typed and can pick just the city', async () => {
    await m.render(<Harness />)
    await focus(input())
    await type(input(), '台西')
    expect(options()[0]).toBe('雲林縣 臺西鄉636')
    await type(input(), '雲林')
    expect(options()[0]).toBe('雲林縣（只填縣市）')
    await key(input(), 'Enter')
    expect(onChange).toHaveBeenLastCalledWith({ city: '雲林縣', district: null })
    expect(input().value).toBe('雲林縣')
  })

  it('Tab takes the highlighted option and moves on normally', async () => {
    await m.render(<Harness />)
    await focus(input())
    await type(input(), '元長')
    await key(input(), 'Tab')
    expect(onChange).toHaveBeenLastCalledWith({ city: '雲林縣', district: '元長鄉' })
  })

  it('clearing the field blanks city and township; Escape or leaving with unknown text keeps the old value', async () => {
    await m.render(<Harness city="新北市" district="新莊區" />)
    expect(input().value).toBe('新北市 新莊區')
    expect(m.container.textContent).toContain('郵遞區號 242')

    await focus(input())
    await type(input(), '火星')
    expect(options()).toEqual([])
    await blur(input())
    expect(onChange).not.toHaveBeenCalled()
    expect(input().value).toBe('新北市 新莊區')

    await focus(input())
    await type(input(), '元')
    await key(input(), 'Escape')
    expect(input().value).toBe('新北市 新莊區')
    expect(onChange).not.toHaveBeenCalled()

    await type(input(), '')
    await key(input(), 'Enter')
    expect(onChange).toHaveBeenLastCalledWith({ city: null, district: null })
    expect(m.container.textContent).toContain('空白＝沿用戶')
  })

  it('does not pick while an IME is still composing', async () => {
    await m.render(<Harness />)
    await focus(input())
    await type(input(), '元')
    await key(input(), 'Enter', { isComposing: true } as KeyboardEventInit)
    expect(onChange).not.toHaveBeenCalled()
  })

  // review G3：反白的那一項要捲進清單可見範圍、aria-activedescendant 要指到它；以前都慢一步（指到上一項）
  it('keeps aria-activedescendant on the highlighted option and scrolls that one into view', async () => {
    const scrolled: string[] = []
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) { scrolled.push(this.textContent ?? '') })
    await m.render(<Harness />)
    await focus(input())
    await type(input(), '區')
    for (let i = 0; i < 9; i++) await key(input(), 'ArrowDown')
    const selected = document.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')!
    expect(selected.textContent).toBe(options()[9])
    expect(input().getAttribute('aria-activedescendant')).toBe(selected.id)
    expect(scrolled.at(-1)).toBe(selected.textContent)
    spy.mockRestore()
  })

  // review N1：cmdk 會把清單的 aria-label 蓋成 "Suggestions"、id 換成自己的
  it('names the list and points aria-controls at it', async () => {
    await m.render(<Harness />)
    await focus(input())
    await type(input(), '長')
    const list = document.querySelector<HTMLElement>('[role="listbox"]')!
    expect(list.getAttribute('aria-label')).toBe('符合的縣市鄉鎮市區')
    expect(input().getAttribute('aria-controls')).toBe(list.id)
  })
})

