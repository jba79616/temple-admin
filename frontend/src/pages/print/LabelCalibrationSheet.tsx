import type { CSSProperties } from 'react'
import { calibrationRulers, shiftStyle, signedMm, type LabelOffset } from '@/lib/labelOffset'
import { CALIBRATION, LABELS, mm, pt } from './layout'
import { sheetClass } from './PrintFrame'

const C = CALIBRATION
const L = LABELS
const ROWS = L.perPage / L.columns
const W = L.sheetWidth
const H = L.sheetMinHeight

export const CALIBRATION_NOTE = '用白紙印這張，疊在標籤紙上對著光看。標籤紙的橫撕線對到直尺的哪個數字，就在「上下位移」填那個數字；' +
  '中間直撕線對到橫尺的哪個數字，就填「左右位移」。填好再印一張校正頁，撕線都對到 0 就對了。'

/** 目前已經有位移時多一句：校正頁已照目前位移畫，讀到的數字要加在目前的值上。 */
export function currentOffsetText(o: LabelOffset): string {
  return `目前：上下 ${signedMm(o.y)}mm、左右 ${signedMm(o.x)}mm`
}

/**
 * 帖子標籤校正頁：一張 A4，細線畫出 2×9 格，橫撕線上放直尺、中間直撕線上放橫尺，0 對準程式認為的撕線。
 * 整張（格線、刻度、說明）照目前的位移平移，調完再印一次就能驗證；超出紙張的部分裁掉。
 * 全部用 SVG（單位 mm）畫，轉 PDF 是向量線條與文字，量得到位置。
 */
export default function LabelCalibrationSheet({ offset }: { offset: LabelOffset }) {
  const { vertical, horizontal } = calibrationRulers()
  const half = (value: number) => (value === 0 ? C.tickZero : Math.abs(value) === 5 ? C.tickFive : C.tick)
  /** 數字一律對齊在 ±5 長刻度尖端外（0 在 0 刻度尖端外），整排對齊好讀 */
  const labelAt = (value: number) => (value === 0 ? C.tickZero : C.tickFive) + C.labelGap
  const stroke = (value: number) => (value === 0 ? C.zeroStroke : C.tickStroke)
  const shifted = Math.abs(offset.y) + Math.abs(offset.x) > 0

  return (
    <div data-calibration="" className={sheetClass(true, 'relative h-(--h) w-(--w) overflow-hidden print:h-(--h) print:w-(--w)')}
      style={{ '--w': mm(W), '--h': mm(H) } as CSSProperties}>
      <div className="absolute inset-0" style={shiftStyle(offset)}>
        <svg className="block font-system" width={mm(W)} height={mm(H)} viewBox={`0 0 ${W} ${H}`} fill="#000" aria-label="帖子標籤校正頁">
          <g data-grid="" stroke="#777" strokeWidth={C.gridStroke}>
            {Array.from({ length: ROWS + 1 }, (_, r) => <line key={`h${r}`} x1={0} x2={W} y1={r * L.cellHeight} y2={r * L.cellHeight} />)}
            {Array.from({ length: L.columns + 1 }, (_, c) => <line key={`v${c}`} y1={0} y2={H} x1={c * L.cellWidth} x2={c * L.cellWidth} />)}
          </g>
          {vertical.map((r) => (
            <g key={`v${r.tearY}-${r.x}`} data-ruler="vertical" data-tear={r.tearY} stroke="#000">
              <line x1={r.x} x2={r.x} y1={r.ticks[0].at} y2={r.ticks[r.ticks.length - 1].at} strokeWidth={C.spineStroke} />
              {r.ticks.map((t) => (
                <g key={t.value}>
                  <line data-tick={t.value} x1={r.x - half(t.value)} x2={r.x + half(t.value)} y1={t.at} y2={t.at} strokeWidth={stroke(t.value)} />
                  {/* 偶數（含 0）放右邊、奇數放左邊，同一側每 2mm 一個字 */}
                  <text data-label={t.value} x={t.value % 2 === 0 ? r.x + labelAt(t.value) : r.x - labelAt(t.value)} y={t.at}
                    textAnchor={t.value % 2 === 0 ? 'start' : 'end'} dominantBaseline="central" stroke="none"
                    fontSize={t.zero ? C.zeroSize : C.labelSize} fontWeight={t.zero ? 700 : 400}>{t.label}</text>
                </g>
              ))}
            </g>
          ))}
          {horizontal.map((r) => (
            <g key={`h${r.row}`} data-ruler="horizontal" data-row={r.row} stroke="#000">
              <line y1={r.y} y2={r.y} x1={r.ticks[0].at} x2={r.ticks[r.ticks.length - 1].at} strokeWidth={C.spineStroke} />
              {r.ticks.map((t) => (
                <g key={t.value}>
                  <line data-tick={t.value} y1={r.y - half(t.value)} y2={r.y + half(t.value)} x1={t.at} x2={t.at} strokeWidth={stroke(t.value)} />
                  {/* 偶數（含 0）放下面、奇數放上面 */}
                  <text data-label={t.value} x={t.at} y={t.value % 2 === 0 ? r.y + labelAt(t.value) : r.y - labelAt(t.value)}
                    textAnchor="middle" dominantBaseline={t.value % 2 === 0 ? 'hanging' : 'alphabetic'} stroke="none"
                    fontSize={t.zero ? C.zeroSize : C.crossLabelSize} letterSpacing={t.zero ? 0 : C.crossLabelSpacing} fontWeight={t.zero ? 700 : 400}>{t.label}</text>
                </g>
              ))}
            </g>
          ))}
        </svg>
        {/* 說明放在第一排上半（刻度尺從第一條撕線上方 6mm 才開始），離紙邊留空，印表機印得到；白底蓋住穿過的格線 */}
        <div data-calibration-note="" className="absolute bg-white font-system" style={{ top: mm(C.noteTop), left: mm(C.noteX), right: mm(C.noteX), fontSize: pt(C.notePt), lineHeight: C.noteLineHeight }}>
          <div><strong>帖子標籤校正頁</strong>　<strong data-calibration-current="">{currentOffsetText(offset)}</strong>
            {shifted && <span>（這張已照目前位移畫；撕線若還差，把讀到的數字加上目前的值再填）</span>}</div>
          <div>{CALIBRATION_NOTE}</div>
        </div>
      </div>
    </div>
  )
}
