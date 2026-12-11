// @vitest-environment jsdom
import { useState } from 'react'
import { getCoreRowModel } from '@tanstack/react-table'
import { afterEach, expect, it } from 'vitest'
import { buttonByText, click, flush, mount, type Mounted } from '../testing/dom'
import { DataTable, useDataTable } from './DataTable'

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
