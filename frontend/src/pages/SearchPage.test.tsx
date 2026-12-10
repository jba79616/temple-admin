// @vitest-environment jsdom
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flush, mount, type, type Mounted } from '../testing/dom'
import SearchPage from './SearchPage'

const { search, status } = vi.hoisted(() => ({ search: vi.fn(), status: vi.fn() }))
vi.mock('../api', () => ({ households: { search }, closings: { status } }))

let m: Mounted
beforeEach(() => {
  m = mount()
  status.mockResolvedValue(null)
  search.mockImplementation((q: string) => Promise.resolve(q ? [
    { id: 1, householdNumber: 12, headName: '林新庄', cityDistrict: '雲林縣元長鄉', address: '新吉村新庄88號', memberCount: 3, lanternCount: 2, phone: null, matchNote: null },
    { id: 2, householdNumber: 40, headName: '陳大同', cityDistrict: '雲林縣元長鄉', address: '客厝村1號', memberCount: 2, lanternCount: 0, phone: '05-1', matchNote: '成員 陳小妹住 臺北市大同區新庄88號' },
  ] : []))
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

describe('counter search page', () => {
  it('finds households by an address fragment and shows the full address and which member matched', async () => {
    await m.render(<MemoryRouter><SearchPage /></MemoryRouter>)
    const input = m.container.querySelector<HTMLInputElement>('#q')!
    expect(input.placeholder).toContain('地址')
    await type(input, '新庄88')
    await flush(200)
    expect(search).toHaveBeenLastCalledWith('新庄88')
    const rows = [...m.container.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent))
    expect(rows).toEqual([
      ['12', '林新庄', '雲林縣元長鄉新吉村新庄88號', '3 人', '2 盞', '—'],
      ['40', '陳大同', '雲林縣元長鄉客厝村1號成員 陳小妹住 臺北市大同區新庄88號', '2 人', '0 盞', '05-1'],
    ])
    expect(m.container.querySelector('thead')!.textContent).toContain('地址')
  })
})
