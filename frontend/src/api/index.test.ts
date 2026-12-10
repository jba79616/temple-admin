import { afterEach, describe, expect, it, vi } from 'vitest'
import { registry } from './index'

afterEach(() => vi.unstubAllGlobals())

describe('registry api', () => {
  it('sends the search keyword only when there is one', async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response('{"items":[]}')))
    vi.stubGlobal('fetch', fetch)
    await registry.members(2, true, ' 臺北 ')
    await registry.households(0, false)
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([
      '/api/registry/members?page=2&size=10&lit=true&q=%E8%87%BA%E5%8C%97',
      '/api/registry/households?page=0&size=10&lit=false',
    ])
  })
})
