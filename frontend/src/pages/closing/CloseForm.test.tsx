// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DaySummary } from '../../api/types'
import { ConfirmProvider } from '../../components/confirm'
import { buttonByText, click, flush, key, mount, type, type Mounted } from '../../testing/dom'
import CloseForm from './CloseForm'

const SUMMARY: DaySummary = { date: '2026-12-11', from: null, systemCash: 3000, closed: false, closedThrough: null, payments: [] }

let m: Mounted
let onClose: ReturnType<typeof vi.fn>
beforeEach(() => { onClose = vi.fn(); m = mount() })
afterEach(() => m.unmount())

function Harness() {
  const [counted, setCounted] = useState('')
  return <ConfirmProvider><CloseForm summary={SUMMARY} confirmNote="" counted={counted} onCounted={setCounted} note="" onNote={() => {}} closing={false} onClose={onClose} /></ConfirmProvider>
}

const alert = () => document.querySelector<HTMLElement>('[role=alertdialog]')

// review G6：以前在實點欄按 Enter 就跳確認框、焦點在「確認日結」，Enter、Enter 就日結了；日結後整天不能再開單
it('does not start closing the day from Enter in the cash field', async () => {
  await m.render(<Harness />)
  const cash = m.container.querySelector<HTMLInputElement>('#cc')!
  await type(cash, '3000')
  await key(cash, 'Enter')
  await flush()
  expect(alert()).toBeNull()
  expect(onClose).not.toHaveBeenCalled()
})

it('asks with the focus on cancel, and closes only when confirm is clicked', async () => {
  await m.render(<Harness />)
  await type(m.container.querySelector<HTMLInputElement>('#cc')!, '3000')
  await click(buttonByText(m.container, '完成日結')!)
  expect(alert()?.textContent).toContain('確認日結')
  expect(document.activeElement?.textContent).toBe('取消')
  await click(buttonByText(alert()!, '確認日結')!)
  await flush()
  expect(onClose).toHaveBeenCalledTimes(1)
})
