// @vitest-environment jsdom
import { useState } from 'react'
import { getCoreRowModel } from '@tanstack/react-table'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buttonByText, click, flush, key, mount, type, type Mounted } from '../testing/dom'
import { DataTable, Pager, useDataTable } from './DataTable'

let m: Mounted | undefined
afterEach(() => { m?.unmount(); m = undefined })

const rows = [{ id: 1, name: '甲' }, { id: 2, name: '乙' }]
let renders = 0

// 頁面每次 render 都切一個新陣列給表格（像 rows.slice(page * size, ...)），表格不能因此自己排 setState 一直重繪。
function SlicedTable() {
  const [n, setN] = useState(0)
  renders++
  const table = useDataTable({ data: rows.slice(0), columns: [{ accessorKey: 'name', header: '名' }], getRowId: (r) => String(r.id), getCoreRowModel: getCoreRowModel() })
  return <><button type="button" onClick={() => setN(n + 1)}>點 {n}</button><DataTable table={table} empty="空" /></>
}

it('does not loop when the page hands the table a new array every render', async () => {
  m = mount()
  await m.render(<SlicedTable />)
  renders = 0
  await flush(50)
  expect(renders).toBe(0)
  await click(buttonByText(m.container, '點')!)
  await flush(50)
  expect(renders).toBe(1)
  expect(m.container.textContent).toContain('乙')
})

describe('Pager', () => {
  function Harness({ pages = 20, onPage }: { pages?: number; onPage: (p: number) => void }) {
    const [page, setPage] = useState(0)
    return <Pager page={page} pages={pages} total={pages * 10} onPage={(p) => { onPage(p); setPage(p) }} />
  }
  const btn = (label: string) => m!.container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
  const jumpBox = () => m!.container.querySelector<HTMLInputElement>('input[aria-label="跳到第幾頁"]')!
  const status = () => m!.container.textContent!.match(/共 \d+ 筆 · 第 \d+ \/ 共 \d+ 頁/)![0]

  it('jumps to a typed page with Enter, clamped to the last page, and ignores blank or text', async () => {
    const onPage = vi.fn()
    m = mount()
    await m.render(<Harness onPage={onPage} />)
    expect(status()).toBe('共 200 筆 · 第 1 / 共 20 頁')
    await type(jumpBox(), '7')
    await key(jumpBox(), 'Enter')
    expect(status()).toBe('共 200 筆 · 第 7 / 共 20 頁')
    expect(jumpBox().value).toBe('')
    await type(jumpBox(), '999')
    await key(jumpBox(), 'Enter')
    expect(status()).toBe('共 200 筆 · 第 20 / 共 20 頁')
    onPage.mockClear()
    await type(jumpBox(), '')
    await key(jumpBox(), 'Enter')
    await type(jumpBox(), '下一頁')
    await key(jumpBox(), 'Enter')
    expect(onPage).not.toHaveBeenCalled()
  })

  it('has first, previous, numbered, next and last buttons', async () => {
    m = mount()
    await m.render(<Harness onPage={vi.fn()} />)
    expect(btn('第一頁').disabled).toBe(true)
    expect(btn('上一頁').disabled).toBe(true)
    await click(btn('最後一頁'))
    expect(status()).toBe('共 200 筆 · 第 20 / 共 20 頁')
    expect(btn('下一頁').disabled).toBe(true)
    expect(btn('第 20 頁').getAttribute('aria-current')).toBe('page')
    await click(btn('第 17 頁'))
    expect(status()).toBe('共 200 筆 · 第 17 / 共 20 頁')
    await click(btn('上一頁'))
    await click(btn('第一頁'))
    expect(status()).toBe('共 200 筆 · 第 1 / 共 20 頁')
  })
})
