// 元件測試共用的小工具（jsdom + react-dom，沒有 testing-library）
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const setNativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!

export interface Mounted {
  container: HTMLDivElement
  render: (node: ReactNode) => Promise<void>
  unmount: () => void
}

export function mount(): Mounted {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  return {
    container,
    render: async (node) => { await act(async () => root.render(node)) },
    unmount: () => { act(() => root.unmount()); container.remove() },
  }
}

export async function type(input: HTMLInputElement, text: string) {
  await act(async () => {
    setNativeValue.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

export async function key(el: Element, keyName: string, init: KeyboardEventInit = {}) {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true, ...init }))
  })
}

export async function click(el: Element) {
  await act(async () => { (el as HTMLElement).click() })
}

export async function focus(el: HTMLElement) {
  await act(async () => { el.focus() })
}

export async function blur(el: HTMLElement) {
  await act(async () => { el.blur() })
}

/** 讓 setTimeout 的 debounce 跑完、promise 解開。 */
export async function flush(ms = 0) {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)) })
}

export const buttonByText = (root: ParentNode, text: string) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined

/** 照 DOM 順序列出 Tab 會停的欄位（tabIndex >= 0、沒 disabled、radio 同一組只算一個；Radix 的 radiogroup 本身是一站）。 */
export function tabStops(root: ParentNode): HTMLElement[] {
  const seenRadio = new Set<string>()
  return [...root.querySelectorAll<HTMLElement>('input, select, textarea, button, a[href], [role="radiogroup"][tabindex]')].filter((el) => {
    if (el.tabIndex < 0 || (el as HTMLInputElement).disabled || el.getAttribute('type') === 'hidden') return false
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      if (seenRadio.has(el.name)) return false
      seenRadio.add(el.name)
    }
    return true
  })
}

/** 用 <label> 的文字找它對應的欄位（FieldLabel 的 htmlFor）。 */
export function byLabel<T extends HTMLElement = HTMLInputElement>(root: ParentNode, text: string): T {
  const label = [...root.querySelectorAll('label')].find((l) => l.textContent?.trim() === text)
  if (!label) throw new Error(`找不到標籤「${text}」`)
  const el = label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input, select, button')
  if (!el) throw new Error(`標籤「${text}」沒有對應的欄位`)
  return el as T
}

/** shadcn（Radix）Select：用鍵盤打開，回傳選項文字，再按 Esc 關掉。 */
export async function selectOptions(trigger: HTMLElement): Promise<string[]> {
  await key(trigger, 'Enter')
  const texts = [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent ?? '')
  const content = document.querySelector('[role="listbox"]')
  if (content) await key(content, 'Escape')
  return texts
}

/** shadcn（Radix）Select：打開後在文字相同的選項上按 Enter。 */
export async function chooseOption(trigger: HTMLElement, text: string) {
  await key(trigger, 'Enter')
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent === text)
  if (!option) throw new Error(`下拉選單沒有「${text}」：${[...document.querySelectorAll('[role="option"]')].map((o) => o.textContent).join('、')}`)
  await key(option, 'Enter')
}
