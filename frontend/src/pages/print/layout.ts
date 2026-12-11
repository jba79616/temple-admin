/**
 * 列印頁的紙張與版面尺寸，全部集中在這裡（單位 mm 與 pt）。
 * 版面元件用 Tailwind 處理顏色、對齊、分頁這類樣式；會影響紙上位置的數字一律從這裡取，不寫死在 class 裡。
 * 各報表元素的座標表（申報單的欄位 x、疏文的基線）跟版型放在同一個檔案，也是具名常數。
 */

export const mm = (n: number) => `${n}mm`
export const pt = (n: number) => `${n}pt`

/** 1pt = 25.4/72 mm */
export const PT_MM = 25.4 / 72

/** 安燈卡：A4 直印、邊界 10mm，一頁 3 欄 × 7 列 = 21 張（照廟方的 Word 套印）。 */
export const CARDS = {
  page: '@page { size: A4 portrait; margin: 10mm; }',
  /** 畫面預覽時的紙張大小與內距（列印時交給 @page 邊界） */
  sheetWidth: 210, sheetMinHeight: 297, sheetPadding: 10,
  columns: 3, perPage: 21, rowHeight: 38, gap: 1,
  cellPadding: 2, cellGap: 1,
  lightPt: 11, namePt: 17, nameLetterSpacingPx: 2, addrPt: 9.5,
} as const

/** 帖子標籤：照廟方 Word 範本（安斗 地址格式.doc），A4 無邊界 2 欄 × 9 列、每格 105×33mm。 */
export const LABELS = {
  page: '@page { size: A4 portrait; margin: 0; }',
  sheetWidth: 210, sheetMinHeight: 297,
  columns: 2, perPage: 18, cellWidth: 105, cellHeight: 33,
  /** 格子內距：上 6pt、右 5.4mm */
  cellPaddingTopPt: 6, cellPaddingRight: 5.4,
  /** 第一行郵遞區號接地址 15pt、字距 -1pt；地址折行時懸掛縮排對齊在郵遞區號後 */
  addrPt: 15, addrLetterSpacingPt: -1, addrLineHeight: 1.25, addrMinHeightEm: 2.5, addrIndent: 19.1, zipWidth: 14.87, zipPaddingRight: 1.5,
  /** 空一行後姓名 22pt 置中 */
  nameMarginTopPt: 10, namePt: 22, nameLineHeight: 1.3,
} as const

/**
 * 帖子標籤校正頁：同一張 A4 畫出 2×9 格與刻度尺，0 對準程式認為的撕線，每 1mm 一條刻度、一個數字。
 * 橫撕線（33mm 的倍數）在左右兩欄中間各放一把直尺；中間直撕線（105mm）在第 2、5、8 排中間各放一把橫尺。
 * 數字輪流放在刻度兩側（直尺奇數左、偶數右；橫尺奇數上、偶數下），同一側每 2mm 一個字才排得下。
 */
export const CALIBRATION = {
  /** 刻度往兩邊各幾 mm */
  reach: 6,
  /** 放橫尺的排（第幾排，從 1 起算） */
  crossRows: [2, 5, 8],
  /** 格線、尺身、一般刻度、0 刻度的線寬 */
  gridStroke: 0.1, spineStroke: 0.12, tickStroke: 0.12, zeroStroke: 0.25,
  /** 刻度從尺身往兩側伸出的長度：一般、±5、0 */
  tick: 1.2, tickFive: 2, tickZero: 3.5,
  /** 數字離尺身的距離（從 ±5 長刻度的尖端再空 labelGap）、字高（mm）；0 加粗放大，放在 0 刻度尖端外 */
  labelGap: 0.5, labelSize: 1.6, zeroSize: 2.2,
  /** 橫尺同一側每 2mm 一個字（「+1」寬約 1.9mm），字小一點、字距收一點才不會黏在一起 */
  crossLabelSize: 1.35, crossLabelSpacing: -0.08,
  /** 上方說明：離紙邊的距離（印表機印不到紙邊，不貼邊）與字級 */
  noteTop: 8, noteX: 14, notePt: 8.5, noteLineHeight: 1.45,
} as const

/** 燈疏文：照廟方範本（文昌燈疏文.pdf），A4 橫印滿版、一戶一張，元素位置在 NameListPrint 依基線定位。 */
export const SHUWEN = {
  page: '@page { size: A4 landscape; margin: 0; }',
  sheetWidth: 297, sheetHeight: 210,
  rowsPerPage: 10, rowPitch: 13.8, firstRowBaseline: 44.8,
  /** 霞鶩文楷在 line-height: 1 時，基線距字框頂端 0.836em（hhea ascent 928、descent 256） */
  baselineRatio: 0.836,
  titlePt: 26, titleBaseline: 17.4, titleLetterSpacingEm: 0.5,
  rule: { top: 39, left: 33, width: 252 },
  numWidth: 10,
  addrWidth: 137.5, longNameWidth: 25, wrappedLineHeight: 1.2, wrappedShiftEm: -0.1,
  spacedLetterSpacing: 2.12,
} as const

/** 申報單：A4 直印，上下 6.35mm、左右 5mm；版面沿用舊系統 Letter 的 203.2mm 座標，用 zoom 縮到 200mm 可印寬。 */
export const FORM = {
  page: '@page { size: A4 portrait; margin: 6.35mm 5mm; }',
  width: 203.2, height: 286, zoom: 0.98425,
  /** 畫面預覽時的內距（上、左右、下）；列印時歸零，交給 @page 邊界 */
  padTop: 6.45, padX: 5.08, padBottom: 9.3,
  boxBorder: 0.8, boxRadius: 2, lineBorder: 0.25, legendBorder: 0.3,
  footHeight: 8.6,
  legend: { left: 36.7, top: 8.5, width: 111.5, height: 29.8, numberPt: 10, numberLineHeight: 5, namePt: 9.5 },
} as const

/** 制星補運文疏：照廟方 Word 範本（制星補運文疏 A4.doc），A4 橫印直書、上下 5mm 左右 8mm，一人一張。 */
export const WENSHU = {
  page: '@page { size: A4 landscape; margin: 0; }',
  sheetWidth: 297, sheetHeight: 210, padY: 5, padX: 8,
  /** 本文 13pt，一個字寬是 --u，各欄的字距位置都用它定位 */
  bodyPt: 13, lineHeight: 1.45, titlePt: 22, titleLineHeight: 1.3, ritualPt: 18,
  /** 中間生辰五格：框寬 13mm、左右各 1.5mm，格高 4.2 字 */
  birthWidth: 13, birthMarginX: 1.5, birthPadTopU: 0.8, cellHeightU: 4.2, cellPt: 14, cellLongPt: 12, cellBorder: '#bfbfbf',
} as const
