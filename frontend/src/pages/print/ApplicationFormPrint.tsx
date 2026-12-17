import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { print as printApi, scan as scanApi } from '@/api'
import type { ApplicationForm, BaguaType, FormBlock, FormHousehold, FormKind, FormLamp, FormPerson, FormScope, SnapRow } from '@/api/types'
import { GENDER } from '@/lib/labels'
import { printName } from '@/lib/names'
import { rocYear } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { FORM, mm, PT_MM as PT_MM_, SCAN_FORM } from './layout'
import { PrintMessage, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'
import { CheckGlyph, Markers, QrMark, qrText, toPaper } from './scanForm'

const SCOPE_LABEL: Record<FormScope, string> = { ALL: '全部的人', LIT: '該年有安光明／文昌／太歲的戶', BAGUA: '該年有安八卦斗的戶' }

/** 各段高度（mm）。一頁只有一個住址區塊時放得下的列數和以前一樣：一般燈 24 列、八卦斗 23 列。 */
const TITLE_H = { general: 8.5, bagua: 37.0 }
const NUMBER_H = 10.8
const HEAD_H = 7.9
const ADDRESS_H = 16.8
const ROW_H = { general: 9.5, bagua: 8.6 }
const ROWS_ONE_BLOCK = { general: 24, bagua: 23 }

/** 名字欄：左緣 27.7mm、寬 28.9mm，右邊接性別欄（一般燈 58.6mm、八卦斗 57.5mm），不能蓋過去。 */
const NAME_L = 27.7
const NAME_W = 28.9
const NAME_PT = 20
/** 放不下先縮字，最小約原字級六成；還放不下才在名字欄內換行，那一列跟著變高。 */
export const NAME_MIN_PT = 12
const NAME_LINE_H = 5.0
const NAME_PAD = 1.2
const PT_MM = PT_MM_

export interface NameLayout { pt: number; lines: string[] }

/** 楷體的中文字一個字寬（1em），半形英數與符號約半個字寬。 */
function charEm(c: string): number {
  const code = c.codePointAt(0) ?? 0
  return code < 0x2e80 || (code >= 0xff61 && code <= 0xffdc) ? 0.5 : 1
}

const emWidth = (chars: string[]) => chars.reduce((sum, c) => sum + charEm(c), 0)

/**
 * 名字在名字欄的字級與分行：20pt 放得下就照印；放不下縮到剛好放得下（以 0.5pt 為單位）；
 * 縮到 NAME_MIN_PT 還放不下就用 NAME_MIN_PT 換成幾行，各行盡量一樣長。
 */
export function nameLayout(name: string): NameLayout {
  const chars = Array.from(name)
  const em = emWidth(chars)
  const fit = em === 0 ? NAME_PT : NAME_W / (em * PT_MM)
  if (fit >= NAME_PT) return { pt: NAME_PT, lines: [name] }
  if (fit >= NAME_MIN_PT) return { pt: Math.floor(fit * 2) / 2, lines: [name] }
  const perLine = NAME_W / (NAME_MIN_PT * PT_MM)
  const count = Math.ceil(em / perLine)
  const even = wrap(chars, Math.min(perLine, Math.ceil(em / count)))
  return { pt: NAME_MIN_PT, lines: even.length <= count ? even : wrap(chars, perLine) }
}

function wrap(chars: string[], limit: number): string[] {
  const lines: string[] = []
  let line: string[] = []
  for (const c of chars) {
    if (line.length > 0 && emWidth(line) + charEm(c) > limit) {
      lines.push(line.join(''))
      line = []
    }
    line.push(c)
  }
  if (line.length > 0) lines.push(line.join(''))
  return lines
}

/** 一列的高度：名字換行時依行數加高，其他欄跟著置中。分頁和畫面都用這個算。 */
export function rowHeight(kind: 'general' | 'bagua', p: FormPerson): number {
  const lines = nameLayout(printName(p.name)).lines.length
  return lines > 1 ? Math.max(ROW_H[kind], lines * NAME_LINE_H + NAME_PAD) : ROW_H[kind]
}

interface Xs { g: number; y: number; yl: number; leap: number; m: number; mw: number; ml: number; d: number; dl: number; h: number; hl: number }
const X_GENERAL: Xs = { g: 58.6, y: 72.5, yl: 86.4, leap: 96.3, m: 103.2, mw: 7.2, ml: 110.9, d: 118.2, dl: 125.2, h: 131.8, hl: 139.0 }
const X_BAGUA: Xs = { g: 57.5, y: 70.9, yl: 84.8, leap: 92.3, m: 99.3, mw: 6.9, ml: 106.4, d: 113.6, dl: 120.7, h: 127.2, hl: 134.4 }

/**
 * 一張紙。可掃描版另外有：newRows 這張最後印幾列新成員空白列（0～3，只有一戶的最後一張有），
 * page / pages 是這一戶的第幾張、共幾張（印進 QR）。
 */
export interface Sheet { household: FormHousehold; blocks: FormBlock[]; newRows?: number; page?: number; pages?: number }

/** 一個絕對定位的字框；b 粗體、i 斜體、r 靠右、c 置中、fname 名字欄（超出裁掉，不蓋到性別、生辰）。 */
const EL_CLASS: Record<string, string> = { b: 'font-bold', i: 'italic', r: 'text-right', c: 'text-center', fname: 'overflow-hidden' }

function El({ l, t, w, h, pt = 20, lh, cls = '', children }: { l: number; t: number; w: number; h: number; pt?: number; lh?: number; cls?: string; children?: ReactNode }) {
  return (
    <div className={cn('absolute whitespace-nowrap tabular-nums', cls.split(' ').map((c) => EL_CLASS[c]))} data-el={cls || undefined}
      style={{ left: mm(l), top: mm(t), width: mm(w), height: mm(h), fontSize: `${pt}pt`, lineHeight: mm(lh ?? h) }}>{children}</div>
  )
}

/** 信眾勾選的圓角方框；light 是新成員空白列用的淡灰細框 */
function Box({ l, t, w, h, light }: { l: number; t: number; w: number; h: number; light?: boolean }) {
  return <div className="absolute border-solid border-black" data-box={light ? 'light' : undefined}
    style={{ left: mm(l), top: mm(t), width: mm(w), height: mm(h), borderWidth: mm(light ? SCAN_FORM.blank.boxBorder : FORM.boxBorder), borderRadius: mm(FORM.boxRadius),
      ...(light ? { borderColor: SCAN_FORM.blank.color } : {}) }} />
}

/** 手寫格的淡灰底線 */
function Guide({ l, t, w }: { l: number; t: number; w: number }) {
  return <div className="absolute" style={{ left: mm(l), top: mm(t), width: mm(w), borderTop: `${mm(SCAN_FORM.guide.width)} solid ${SCAN_FORM.guide.color}` }} />
}

function Line({ l, t, w }: { l: number; t: number; w: number }) {
  return <div className="absolute border-black" style={{ left: mm(l), top: mm(t), width: mm(w), borderTopWidth: mm(FORM.lineBorder) }} />
}

function Band({ h, children }: { h: number; children: ReactNode }) {
  return <div className="relative" data-band="" style={{ width: mm(FORM.width), height: mm(h) }}>{children}</div>
}

/** 八卦轉運斗頁首的 22 型對照：編號加型名直書 */
function Legend({ types }: { types: BaguaType[] }) {
  const g = FORM.legend
  return (
    <div className="absolute grid border-solid border-black"
      style={{ left: mm(g.left), top: mm(g.top), width: mm(g.width), height: mm(g.height), borderLeftWidth: mm(FORM.legendBorder), gridTemplateColumns: `repeat(${Math.max(types.length, 1)}, 1fr)` }}>
      {types.map((t, i) => (
        <div key={t.code ?? i} className="flex flex-col items-center border-solid border-black" style={{ borderRightWidth: mm(FORM.legendBorder) }}>
          <span className="font-['Noto_Sans_TC',Arial,sans-serif] font-bold" style={{ fontSize: `${g.numberPt}pt`, lineHeight: mm(g.numberLineHeight) }}>{t.code ?? String(i + 1).padStart(2, '0')}</span>
          <span className="leading-none [text-orientation:upright] [writing-mode:vertical-rl]" style={{ fontSize: `${g.namePt}pt` }}>{t.name}</span>
        </div>
      ))}
    </div>
  )
}

function Name({ name, h }: { name: string; h: number }) {
  const { pt, lines } = nameLayout(name)
  if (lines.length === 1) return <El l={NAME_L} t={0.3} w={NAME_W} h={8.5} pt={pt} cls="fname">{name}</El>
  const height = lines.length * NAME_LINE_H
  return (
    <El l={NAME_L} t={(h - height) / 2} w={NAME_W} h={height} pt={pt} lh={NAME_LINE_H} cls="fname">
      {lines.map((line, i) => <div key={i}>{line}</div>)}
    </El>
  )
}

/** dy：名字換行加高的列，其他欄往下移到置中。 */
function Birth({ p, x, h, dy }: { p: FormPerson; x: Xs; h: number; dy: number }) {
  return (
    <>
      <Name name={printName(p.name)} h={h} />
      <El l={x.g} t={0.2 + dy} w={9.2} h={8.5}>{GENDER[p.gender ?? ''] ?? ''}</El>
      <El l={x.y} t={0.2 + dy} w={13.4} h={8.5}>{p.ganzhi ?? '吉'}</El>
      <El l={x.yl} t={0.2 + dy} w={7.1} h={8.5}>年</El>
      <El l={x.leap} t={0.2 + dy} w={6.9} h={8.5}>{p.leap ? '閏' : ''}</El>
      <El l={x.m} t={0.2 + dy} w={x.mw} h={8.5} cls="r">{p.month ?? '吉'}</El>
      <El l={x.ml} t={dy} w={7.1} h={8.5}>月</El>
      <El l={x.d} t={0.2 + dy} w={6.9} h={8.5} cls="r">{p.day ?? '吉'}</El>
      <El l={x.dl} t={dy} w={7.1} h={8.5}>日</El>
      <El l={x.h} t={dy} w={7.4} h={8.5}>{p.hour ?? '吉'}</El>
      <El l={x.hl} t={dy} w={14.3} h={8.5}>時生</El>
    </>
  )
}

/** 三個勾選框的左緣（光明、文昌、太歲）、大小、離列頂的距離 */
const LAMP_BOX_L = [0.9, 9.7, 18.3]
const LAMP_BOX = { w: 8.1, h: 7.8, t: 0.3 }
/** 新成員空白列的手寫格（左緣、寬）：姓名、性別、生辰（一整格，不再印年月日時生），底線在列頂下 GUIDE_T */
const WRITE_SLOTS = [
  { l: NAME_L, w: NAME_W }, { l: X_GENERAL.g, w: 11.9 }, { l: X_GENERAL.y, w: 153.3 - X_GENERAL.y },
]
const GUIDE_T = 8.4
const NEW_AREA_W = 160

function NewMemberHead() {
  return (
    <Band h={SCAN_FORM.newHeadHeight}>
      <div className="contents" style={{ color: SCAN_FORM.blank.text }}>
        {['光', '文', '太'].map((c, i) => <El key={c} l={2.5 + i * 8.8} t={0.8} w={5.0} h={5.9} pt={14} cls="b">{c}</El>)}
        <El l={NAME_L} t={0.8} w={150} h={5.9} pt={13} cls="b">新安的人請寫在下面：姓名、性別、生辰</El>
      </div>
    </Band>
  )
}

/** 一列新成員空白列：淡灰細框和底線，不印字 */
function NewMemberRow() {
  return (
    <Band h={ROW_H.general}>
      {LAMP_BOX_L.map((l) => <Box key={l} l={l} t={LAMP_BOX.t} w={LAMP_BOX.w} h={LAMP_BOX.h} light />)}
      {WRITE_SLOTS.map((g) => <Guide key={g.l} l={g.l} t={GUIDE_T} w={g.w} />)}
    </Band>
  )
}

/** 這戶最後一頁剩下的高度放得下幾列空白列（最多 3 列，含標題；連標題加 1 列都放不下是 0） */
export function blankRowsFit(room: number): number {
  const n = Math.floor((room - SCAN_FORM.newHeadHeight) / ROW_H.general + 1e-6)
  return Math.max(0, Math.min(SCAN_FORM.newRows, n))
}

/** 八卦轉運斗單寫斗型編號的框（申報單座標），列頂下 t */
const BAGUA_BOX = { l: 1.1, t: 0.2, w: 25.6, h: 7.8 }
/** 確認畫面放大的範圍：編號框、姓名、性別（夠看懂是誰、寫了幾號，又放得夠大） */
const BAGUA_AREA_W = 72

/**
 * 可掃描版一張紙的版面快照：每一列是哪位成員（或第幾列新成員空白列）、每個勾選框與手寫格在紙上的位置（mm）。
 * 各段高度跟畫面上的 Band 一樣由上往下加；lamps 是三個框依序對到的燈種 id。
 * 八卦轉運斗單沒有勾選框：每列記寫斗型編號的那一格（write）和整列（area），確認畫面放大給人看、按 B 選斗型。
 */
export function sheetRows(sheet: Sheet, lamps: number[], kind: 'general' | 'bagua' = 'general'): SnapRow[] {
  const boxes = (top: number) => LAMP_BOX_L.map((l, i) => ({ lightTypeId: lamps[i], rect: toPaper(l, top + LAMP_BOX.t, LAMP_BOX.w, LAMP_BOX.h) }))
  const rows: SnapRow[] = []
  let y = TITLE_H[kind] + NUMBER_H + HEAD_H
  for (const block of sheet.blocks) {
    y += ADDRESS_H
    for (const p of block.people) {
      const rh = rowHeight(kind, p)
      const top = y + (rh - ROW_H[kind]) / 2
      if (kind === 'bagua') {
        rows.push({
          memberId: p.memberId ?? null, newSlot: null, boxes: [],
          write: [toPaper(BAGUA_BOX.l + 0.8, top + BAGUA_BOX.t + 0.8, BAGUA_BOX.w - 1.6, BAGUA_BOX.h - 1.6)],
          area: toPaper(0, y, BAGUA_AREA_W, rh),
        })
      } else {
        rows.push({ memberId: p.memberId ?? null, newSlot: null, boxes: boxes(top) })
      }
      y += rh
    }
  }
  if (sheet.newRows) {
    y += SCAN_FORM.newHeadHeight
    for (let i = 0; i < sheet.newRows; i++) {
      rows.push({
        memberId: null, newSlot: i + 1, boxes: boxes(y),
        write: WRITE_SLOTS.map((g) => toPaper(g.l, y + 0.6, g.w, GUIDE_T - 0.9)),
        area: toPaper(0, y - 0.3, NEW_AREA_W, ROW_H.general + 0.6),
      })
      y += ROW_H.general
    }
  }
  return rows
}

/** 標題照舊系統：「雲林縣元長鄉 無極聖殿參加安斗申報單」。 */
export function formHeading(data: ApplicationForm): string {
  return [data.templeRegion, `${data.templeName}${data.title}`].filter(Boolean).join(' ')
}

/** 選印的提示小字：去年安了哪些燈、今年犯太歲建議安太歲；印在生辰右邊，不碰勾選框 */
function Hint({ p, lamps, h }: { p: FormPerson; lamps: FormLamp[]; h: number }) {
  const last = (p.lastYear ?? []).map((id) => lamps.find((l) => l.lightTypeId === id)?.label).filter(Boolean)
  const lines = [
    last.length ? `去年安：${last.join('、')}` : '',
    p.taisui ? `今年${p.taisui.endsWith('太歲') ? p.taisui : `犯太歲（${p.taisui}）`}，建議安太歲` : '',
  ].filter(Boolean)
  if (lines.length === 0) return null
  const g = SCAN_FORM.hint
  return (
    <El l={g.left} t={(h - lines.length * g.lineHeight) / 2} w={g.width} h={lines.length * g.lineHeight} pt={g.pt} lh={g.lineHeight}>
      {lines.map((line) => <div key={line} data-form-hint="" style={{ color: g.color }}>{line}</div>)}
    </El>
  )
}

function FormSheet({ data, sheet, page, pages, qr, hints }: { data: ApplicationForm; sheet: Sheet; page: number; pages: number; qr?: string; hints?: boolean }) {
  const bagua = data.scope === 'BAGUA'
  const kind = bagua ? 'bagua' : 'general'
  const h = sheet.household
  return (
    <div data-form-sheet="" className={sheetClass(page === pages, 'relative box-content pt-(--pt) px-(--px) pb-(--pb) text-black [zoom:var(--zoom)] print:p-0')}
      style={{ width: mm(FORM.width), height: mm(FORM.height), '--pt': mm(FORM.padTop), '--px': mm(FORM.padX), '--pb': mm(FORM.padBottom), '--zoom': FORM.zoom } as CSSProperties}>
      <Band h={bagua ? 37.0 : 8.5}>
        <El l={0} t={0} w={203.2} h={8.5} cls="c">{formHeading(data)}</El>
        {bagua && <Legend types={data.baguaTypes} />}
      </Band>
      <Band h={10.8}>
        <El l={0.9} t={1.6} w={15.2} h={7.6} pt={18} cls="b i">戶號</El>
        <El l={17.1} t={1.6} w={14.8} h={7.6} pt={18} cls="i">{h.householdNumber}</El>
        {qr && !bagua && (
          <El l={SCAN_FORM.notice.left} t={SCAN_FORM.notice.top} w={SCAN_FORM.notice.width} h={SCAN_FORM.notice.height} pt={SCAN_FORM.notice.pt} cls="c">
            <span data-scan-notice="">要安請在框內打 <CheckGlyph />，請用原子筆</span>
          </El>
        )}
      </Band>
      <Band h={7.9}>
        <El l={9.7} t={1.1} w={13.4} h={6.7} pt={16} cls="b">斗首</El>
        <El l={25.0} t={1.1} w={67.7} h={6.7} pt={16}>{h.headName ?? ''}</El>
        <Line l={9.7} t={7.1} w={168.3} />
      </Band>
      {sheet.blocks.map((block, b) => (
        <div key={b}>
          <Band h={ADDRESS_H}>
            <El l={13.2} t={0.4} w={10.6} h={6.0} pt={14} cls="b">住址</El>
            <El l={25.0} t={0.4} w={150.3} h={6.0} pt={14}>{block.address}</El>
            <Line l={13.8} t={5.8} w={164.2} />
            <El l={27.7} t={11.6} w={10.1} h={5.9} pt={14} cls="b">姓名</El>
            <El l={bagua ? 57.5 : 58.6} t={11.6} w={10.1} h={5.9} pt={14} cls="b">性別</El>
            <El l={bagua ? 71.8 : 73.4} t={11.6} w={10.1} h={5.9} pt={14} cls="b">生辰</El>
            {!bagua && ['光明', '文昌', '太歲'].map((name, i) => (
              <span key={name}>
                <El l={2.5 + i * 8.8} t={6.9} w={5.0} h={5.9} pt={14} cls="b">{name[0]}</El>
                <El l={2.5 + i * 8.8} t={11.6} w={5.0} h={5.9} pt={14} cls="b">{name[1]}</El>
              </span>
            ))}
          </Band>
          {block.people.map((p, i) => {
            const rh = rowHeight(kind, p)
            const dy = (rh - ROW_H[kind]) / 2
            return (
              <Band key={i} h={rh}>
                {bagua
                  ? <Box l={1.1} t={0.2 + dy} w={25.6} h={7.8} />
                  : <><Box l={0.9} t={0.3 + dy} w={8.1} h={7.8} /><Box l={9.7} t={0.3 + dy} w={8.1} h={7.8} /><Box l={18.3} t={0.3 + dy} w={8.1} h={7.8} /></>}
                <Birth p={p} x={bagua ? X_BAGUA : X_GENERAL} h={rh} dy={dy} />
                {hints && !bagua && <Hint p={p} lamps={data.lamps ?? []} h={rh} />}
              </Band>
            )
          })}
        </div>
      ))}
      {qr && sheet.newRows ? (
        <div data-new-members="">
          <NewMemberHead />
          {Array.from({ length: sheet.newRows }, (_, i) => <NewMemberRow key={i} />)}
        </div>
      ) : null}
      {qr && (
        <div className="absolute top-(--pt) left-(--px) print:top-0 print:left-0" style={{ width: mm(FORM.width), height: mm(FORM.height) }}>
          <Markers />
          <QrMark text={qr} />
        </div>
      )}
      <div className="absolute left-(--px) bottom-(--pb) print:bottom-0 print:left-0" style={{ width: mm(FORM.width), height: mm(FORM.footHeight) }}>
        <El l={95.2} t={2.6} w={12.5} h={6.0} pt={14} cls="c">{page} of {pages}</El>
        <El l={152.9} t={0} w={37.5} h={5.9} pt={14}>計　　　　　元</El>
      </div>
    </div>
  )
}

/**
 * 一戶從新的一頁開始；同一頁可以放好幾個住址區塊，依高度往下排，放不下就換頁。
 * 區塊被切到下一頁時，下一頁重印戶號、斗首和這塊的住址與欄位標題；住址標題下面至少要接一列才放。
 * 每列的高度用 rowHeight 算，名字換行的列比較高。
 */
export function paginate(data: ApplicationForm, scannable = false): Sheet[] {
  const kind = data.scope === 'BAGUA' ? 'bagua' : 'general'
  const top = TITLE_H[kind] + NUMBER_H + HEAD_H
  const rows = scannable ? SCAN_FORM.rowsOneBlock[kind] : ROWS_ONE_BLOCK[kind]
  const budget = top + ADDRESS_H + rows * ROW_H[kind] + 0.01
  const sheets: Sheet[] = []
  for (const household of data.households) {
    const first = sheets.length
    let page: Sheet | null = null
    let used = 0
    for (const block of household.blocks) {
      let part: FormBlock | null = null
      for (const person of block.people) {
        const row = rowHeight(kind, person)
        const need = part ? row : ADDRESS_H + row
        if (!page || used + need > budget) {
          page = { household, blocks: [] }
          sheets.push(page)
          used = top
          part = null
        }
        if (!part) {
          part = { address: block.address, people: [] }
          page.blocks.push(part)
          used += ADDRESS_H
        }
        part.people.push(person)
        used += row
      }
    }
    if (scannable && kind === 'general' && page) {
      // 可掃描版：每戶最後一頁剩下的空間放得下幾列空白列就印幾列（最多 3 列），放不下就不印，不另外換頁
      const n = blankRowsFit(budget - used)
      page.newRows = n
      used += n > 0 ? SCAN_FORM.newHeadHeight + n * ROW_H.general : 0
    }
    if (scannable) {
      const own = sheets.slice(first)
      own.forEach((s, i) => { s.page = i + 1; s.pages = own.length })
    }
  }
  return sheets
}

/** 可掃描版要送去登記的版面快照：一戶一份，每張紙一頁 */
export function formSnapshots(sheets: Sheet[], lamps: number[], kind: 'general' | 'bagua' = 'general') {
  const byHousehold = new Map<number, { householdId: number; pages: { page: number; rows: SnapRow[]; newRows?: number }[] }>()
  for (const s of sheets) {
    const id = s.household.householdId
    if (id == null) continue
    const entry = byHousehold.get(id) ?? { householdId: id, pages: [] }
    // 一般燈的最後一頁記這戶印了幾列空白列（0～3），掃描端照這個知道有沒有新成員區
    const last = kind === 'general' && s.page === s.pages
    entry.pages.push({ page: s.page ?? entry.pages.length + 1, rows: sheetRows(s, lamps, kind), ...(last ? { newRows: s.newRows ?? 0 } : {}) })
    byHousehold.set(id, entry)
  }
  return [...byHousehold.values()]
}

export default function ApplicationFormPrint() {
  const [params] = useSearchParams()
  const [data, setData] = useState<ApplicationForm | null>(null)
  const [versions, setVersions] = useState<Map<number, number> | null>(null)
  const [error, setError] = useState('')
  const scope = (params.get('scope') ?? 'LIT') as FormScope
  // 可掃描版：一般燈加勾選說明與新成員空白列；八卦轉運斗單只加四角方塊與 QR，其他照舊（寫斗型編號，確認時人看圖選）
  const scannable = params.get('scannable') === '1'
  const bagua = scope === 'BAGUA'
  const formKind: FormKind = bagua ? 'BAGUA' : 'GENERAL'
  // 提示小字（去年有安、建議安太歲）：可掃描版預設印（hints=0 不印），舊版預設不印（hints=1 才印）；八卦斗單不印
  const hints = !bagua && (scannable ? params.get('hints') !== '0' : params.get('hints') === '1')

  useEffect(() => {
    const year = params.get('year')
    const from = params.get('from')
    const to = params.get('to')
    printApi.applicationForm(scope, year ? Number(year) : undefined, from ? Number(from) : undefined, to ? Number(to) : undefined)
      .then(async (d) => {
        if (scannable) {
          const lamps = (d.lamps ?? []).map((l) => l.lightTypeId)
          if (!bagua && (lamps.length !== 3 || lamps.some((id) => id == null))) throw new Error('找不到光明、文昌、太歲燈種，不能印可掃描版')
          const registered = await scanApi.registerForms(d.year + 1, SCAN_FORM.layoutVersion, formKind,
            formSnapshots(paginate(d, true), lamps as number[], bagua ? 'bagua' : 'general'))
          setVersions(new Map(registered.map((r) => [r.householdId, r.version])))
        }
        setData(d)
      })
      .catch((e) => setError(e.message))
  }, [params, scope, scannable, bagua, formKind])

  useEffect(() => {
    document.title = data ? `${data.title}${scannable ? '（可掃描版）' : ''} 民國${data.rocYear}年` : '申報單'
  }, [data, scannable])

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!data || (scannable && !versions)) return <PrintMessage>載入中…</PrintMessage>
  const sheets = paginate(data, scannable)
  const qrOf = (s: Sheet) => {
    const version = s.household.householdId == null ? undefined : versions?.get(s.household.householdId)
    return scannable && version ? qrText(data.year + 1, s.household.householdNumber, s.page ?? 1, s.pages ?? 1, version) : undefined
  }

  return (
    <PrintRoot page={FORM.page}>
      <PrintToolbar title={data.title} info={`民國 ${rocYear(data.year)} 年 ${SCOPE_LABEL[data.scope]} · ${data.households.length} 戶 · ${sheets.length} 頁${scannable ? ` · 可掃描版（民國 ${rocYear(data.year + 1)} 年登記用）` : ''}`} />
      {sheets.length === 0 && <PrintMessage>沒有資料</PrintMessage>}
      {sheets.map((s, i) => <FormSheet key={i} data={data} sheet={s} page={i + 1} pages={sheets.length} qr={qrOf(s)} hints={hints} />)}
    </PrintRoot>
  )
}
