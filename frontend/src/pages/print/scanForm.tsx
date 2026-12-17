import QRCode from 'qrcode'
import { FORM, mm, SCAN_FORM } from './layout'

/** 紙上座標（mm）的矩形 */
export interface PaperRect { x: number; y: number; w: number; h: number }

const round = (n: number) => Math.round(n * 100) / 100

/** 申報單座標（FORM，zoom 前）→ 紙上座標（mm）：邊界 + 座標 × zoom */
export function toPaper(l: number, t: number, w: number, h: number): PaperRect {
  return {
    x: round(SCAN_FORM.marginLeft + l * FORM.zoom), y: round(SCAN_FORM.marginTop + t * FORM.zoom),
    w: round(w * FORM.zoom), h: round(h * FORM.zoom),
  }
}

/** 紙上座標 → 申報單座標（四角方塊、QR 要擺在紙上固定的位置） */
export function fromPaper(x: number, y: number): { l: number; t: number } {
  return { l: (x - SCAN_FORM.marginLeft) / FORM.zoom, t: (y - SCAN_FORM.marginTop) / FORM.zoom }
}

/** QR 內容：格式版本、年度（西元，要登記的年度）、戶號、第幾頁／共幾頁、快照版本。不放姓名等個資。 */
export function qrText(year: number, householdNumber: number, page: number, pages: number, version: number): string {
  return `TA1|Y=${year}|H=${householdNumber}|P=${page}/${pages}|V=${version}`
}

/** 四角對位記號：小的實心方塊；放在申報單座標系（跟著 zoom），位置由紙上座標換算 */
export function Markers() {
  const size = SCAN_FORM.marker / FORM.zoom
  return (
    <>
      {SCAN_FORM.markerCenters.map(([x, y], i) => {
        const p = fromPaper(x - SCAN_FORM.marker / 2, y - SCAN_FORM.marker / 2)
        return <div key={i} data-scan-marker="" className="absolute bg-black" style={{ left: mm(p.l), top: mm(p.t), width: mm(size), height: mm(size) }} />
      })}
    </>
  )
}

/** 右上角 QR：用 qrcode 套件算出模組，畫成 SVG 方塊（容錯 L，內容 30 字內是 25×25） */
export function QrMark({ text }: { text: string }) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'L' })
  const n = qr.modules.size
  const cells: string[] = []
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (qr.modules.get(y, x)) cells.push(`M${x} ${y}h1v1h-1z`)
    }
  }
  const p = fromPaper(SCAN_FORM.qr.x, SCAN_FORM.qr.y)
  const size = SCAN_FORM.qr.size / FORM.zoom
  return (
    <svg data-scan-qr={text} className="absolute" viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" aria-label="申報單 QR"
      style={{ left: mm(p.l), top: mm(p.t), width: mm(size), height: mm(size) }}>
      <path d={cells.join('')} fill="#000" />
    </svg>
  )
}

/** 說明文字裡的勾（不靠字型有沒有 ✓） */
export function CheckGlyph() {
  return (
    <svg viewBox="0 0 10 10" className="inline-block align-[-0.1em]" style={{ width: '0.9em', height: '0.9em' }} aria-label="✓">
      <path d="M1.5 5.2 L4 8 L8.8 1.8" fill="none" stroke="#000" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
