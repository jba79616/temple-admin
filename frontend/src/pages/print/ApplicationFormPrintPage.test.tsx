// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApplicationForm, FormPerson } from '../../api/types'
import ApplicationFormPrint from './ApplicationFormPrint'

const { applicationForm } = vi.hoisted(() => ({ applicationForm: vi.fn() }))
vi.mock('../../api', () => ({ print: { applicationForm } }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const person = (name: string): FormPerson => ({ name, gender: 'M', ganzhi: null, leap: false, month: null, day: null, hour: null })

const bagua: ApplicationForm = {
  templeName: '無極聖殿', templeRegion: '雲林縣元長鄉', year: 2026, rocYear: 115, scope: 'BAGUA', title: '八卦轉運斗', baguaTypes: [],
  households: [{
    householdNumber: 437, headName: '陳添田',
    blocks: [{ address: '雲林縣元長鄉', people: [person('陳添田'), person('阮氏竺玲美'), person('潮震瑞好股份有限公司')] }],
  }],
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  applicationForm.mockReset()
})

async function renderAt(url: string) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/print/application-form" element={<ApplicationFormPrint />} /></Routes>
      </MemoryRouter>,
    )
  })
}

function nameCell(name: string): HTMLElement {
  const cell = [...container.querySelectorAll<HTMLElement>('[data-el="fname"]')].find((el) => el.textContent === name)
  if (!cell) throw new Error(`no name cell ${name}`)
  return cell
}

describe('ApplicationFormPrint', () => {
  it('prints the region before the temple name like the old form', async () => {
    applicationForm.mockResolvedValue(bagua)
    await renderAt('/print/application-form?scope=BAGUA&year=2026')

    expect(applicationForm).toHaveBeenCalledExactlyOnceWith('BAGUA', 2026, undefined, undefined)
    expect(container.querySelector('[data-form-sheet] [data-el="c"]')?.textContent).toBe('雲林縣元長鄉 無極聖殿八卦轉運斗')
  })

  it('shrinks a long name and wraps one that is still too long, inside the name column', async () => {
    applicationForm.mockResolvedValue(bagua)
    await renderAt('/print/application-form?scope=BAGUA&year=2026')

    expect(nameCell('陳添田').style.fontSize).toBe('20pt')
    expect(nameCell('阮氏竺玲美').style.fontSize).toBe('16pt')
    const wrapped = nameCell('潮震瑞好股份有限公司')
    expect(wrapped.style.fontSize).toBe('12pt')
    expect(wrapped.style.width).toBe('28.9mm')
    expect([...wrapped.children].map((line) => line.textContent)).toEqual(['潮震瑞好股', '份有限公司'])
    const rows = [...container.querySelectorAll<HTMLElement>('[data-band]')].filter((band) => band.querySelector('[data-el="fname"]'))
    expect(rows.map((row) => row.style.height)).toEqual(['8.6mm', '8.6mm', '11.2mm'])
  })
})
