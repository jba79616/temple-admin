// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { plainDigit, shiftDigit, shortcutBlocked } from './shortcuts'

const ev = (target: Element, init: Partial<KeyboardEvent> = {}) =>
  ({ key: '1', ctrlKey: false, metaKey: false, altKey: false, isComposing: false, target, ...init }) as KeyboardEvent

afterEach(() => { document.body.innerHTML = '' })

describe('shortcutBlocked', () => {
  it('lets a key through on a lamp button but not in text boxes or while composing', () => {
    document.body.innerHTML = '<button id="b"></button><input id="i"><textarea id="t"></textarea><div contenteditable="true" id="c"></div>'
    const el = (id: string) => document.getElementById(id)!
    expect(shortcutBlocked(ev(el('b')))).toBe(false)
    expect(shortcutBlocked(ev(el('i')))).toBe(true)
    expect(shortcutBlocked(ev(el('t')))).toBe(true)
    expect(shortcutBlocked(ev(el('c')))).toBe(true)
    expect(shortcutBlocked(ev(el('b'), { isComposing: true }))).toBe(true)
    expect(shortcutBlocked(ev(el('b'), { key: 'Process' }))).toBe(true)
    expect(shortcutBlocked(ev(el('b'), { ctrlKey: true }))).toBe(true)
  })

  it('is blocked while a dialog, menu, popover or list is open, but not by one that is closing', () => {
    document.body.innerHTML = '<button id="b"></button><div role="dialog" data-state="open"></div>'
    const b = document.getElementById('b')!
    expect(shortcutBlocked(ev(b))).toBe(true)
    document.body.innerHTML = '<button id="b"></button><div role="menu" data-state="open"></div>'
    expect(shortcutBlocked(ev(document.getElementById('b')!))).toBe(true)
    document.body.innerHTML = '<button id="b"></button><div data-slot="popover-content" data-state="closed"><div role="listbox"></div></div>'
    expect(shortcutBlocked(ev(document.getElementById('b')!))).toBe(false)
    document.body.innerHTML = '<button id="b"></button><div role="listbox"></div>'
    expect(shortcutBlocked(ev(document.getElementById('b')!))).toBe(true)
  })
})

describe('digits', () => {
  it('reads Shift+digit from the physical key and plain digits from the key', () => {
    expect(shiftDigit({ shiftKey: true, code: 'Digit3' })).toBe(3)
    expect(shiftDigit({ shiftKey: false, code: 'Digit3' })).toBeNull()
    expect(shiftDigit({ shiftKey: true, code: 'KeyS' })).toBeNull()
    expect(plainDigit({ shiftKey: false, key: '2' })).toBe(2)
    expect(plainDigit({ shiftKey: true, key: '2' })).toBeNull()
    expect(plainDigit({ shiftKey: false, key: '0' })).toBeNull()
  })
})
