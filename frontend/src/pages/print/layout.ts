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
  /**
   * 每格位置固定：郵遞區號和地址第一行同一條基線，地址第二行在第一行和姓名中間，姓名固定一條基線（地址一行或兩行，同一排的姓名都一樣高）。
   * 上內距 cellPaddingTop 讓兩行地址那組（第一行頂端到姓名底部的墨跡）在 33mm 格子裡上下置中；一行地址用同樣的位置，第二行空著。
   */
  cellPaddingTop: 4.6, cellPaddingRight: 5.4,
  /**
   * 郵遞區號 15pt 接地址 15pt、字距 -2pt（跟舊 Word 的中文字距一樣，每字約 13pt 寬），行距 1.2；
   * 地址框固定兩行高，放不下一行就換到第二行，懸掛縮排對齊在郵遞區號後。
   * 只有 15pt 要排三行以上時才縮字（字距照比例），最小 addrMinPt；addrFitSlack 是量字寬時扣掉的格子邊框與保險。
   */
  addrPt: 15, addrLetterSpacingPt: -2, addrLineHeight: 1.2, addrLines: 2, addrIndent: 19.1, zipWidth: 14.87, zipPaddingRight: 1.5,
  addrMinPt: 11, addrFitStep: 0.5, addrFitSlack: 0.6,
  /** 地址框下面空 5pt 後姓名 22pt 置中（原本 10pt，收緊才能讓兩行地址的上下留白都有 5mm 以上） */
  nameMarginTopPt: 5, namePt: 22, nameLineHeight: 1.3,
  /**
   * 算內容離紙邊多遠用的字型量（em，霞鶩文楷 TC）：行框照 hhea 上 0.928、下 0.256 排；
   * 墨跡最高 0.849（中文與英數字）、最低 −0.128（中文），取 0.85、0.13，任何地址、姓名的墨跡都不會超出。
   */
  fontAscentEm: 0.928, fontDescentEm: 0.256, inkAscentEm: 0.85, inkDescentEm: 0.13,
  /** 每格的 1px 虛線框（列印時透明）：格子 overflow-hidden 從框內裁，內容要留在框內 */
  cellBorder: 25.4 / 96,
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

/**
 * 可掃描版申報單（版面版本 1）：在申報單上加四角對位方塊、右上角 QR、每戶最後的新成員空白列。
 * 方塊與 QR 用紙上座標（mm，A4 左上角為原點），要跟後端 scan/omr/FormFrame.java 一致；改了位置就把 layoutVersion 加一，
 * 後端也留著舊版的座標，舊單子才讀得回來。申報單本身的座標（FORM）換算到紙上是 邊界 + 座標 × zoom。
 */
export const SCAN_FORM = {
  /** 版面版本：1 是 7mm 實心方塊；2 改成 4mm 實心方塊（省墨 67%，2026-12-17） */
  layoutVersion: 2,
  /** @page 的左、上邊界（跟 FORM.page 一樣） */
  marginLeft: 5, marginTop: 6.35,
  /** 四角對位記號：4mm 實心方塊；中心：左上、右上、右下、左下（中心不變，離紙邊 9.5mm） */
  marker: 4,
  markerCenters: [[11.5, 11.5], [198.5, 11.5], [198.5, 283.5], [11.5, 283.5]] as ReadonlyArray<readonly [number, number]>,
  /** QR 碼本身（不含白邊），四周留 3mm 以上白邊 */
  qr: { x: 183.5, y: 19.5, size: 18 },
  /**
   * 一頁只有一個住址區塊時放幾列：跟舊版一樣（一般燈 24、八卦斗 23）。最後一列底在紙上約 274mm，
   * 下面兩個角的記號從 280mm 起，不會碰到（第一版保守少印一列，2026-12-17 量過後要回來）。
   */
  rowsOneBlock: { general: 24, bagua: 23 },
  /**
   * 每戶最後的新成員空白列：標題 7mm，下面最多 3 列。只用這戶最後一頁剩下的空間，放得下幾列印幾列；
   * 連標題加 1 列都放不下就整段不印，絕對不為了空白列多印一頁（2026-12-17 主人）。
   */
  newRows: 3, newHeadHeight: 7,
  /** 空白列的框線、底線、標題都用淡灰細線（省墨水，2026-12-17 主人）；掃描時空白列的框不靠框線找位置 */
  blank: { color: '#a8a8a8', text: '#8a8a8a', boxBorder: 0.3 },
  /** 手寫格的底線（淡灰） */
  guide: { color: '#a8a8a8', width: 0.2 },
  /** 標題下的說明（戶號那一行的右邊；只有一般燈，八卦斗單照舊寫編號） */
  notice: { left: 40, top: 2.4, width: 136, height: 6.4, pt: 13 },
  /** 提示小字（去年有安、建議安太歲）：每列生辰右邊、淡灰，不碰勾選框；可掃描版預設印（2026-12-17 主人） */
  hint: { left: 156, width: 46, pt: 8.5, lineHeight: 3.6, color: '#7a7a7a' },
} as const

/** 制星補運文疏：照廟方 Word 範本（制星補運文疏 A4.doc），A4 橫印直書、上下 5mm 左右 8mm，一人一張。 */
export const WENSHU = {
  page: '@page { size: A4 landscape; margin: 0; }',
  sheetWidth: 297, sheetHeight: 210, padY: 5, padX: 8,
  /** 本文 13pt，一個字寬是 --u，各欄的字距位置都用它定位 */
  bodyPt: 13, lineHeight: 1.45, titlePt: 22, titleLineHeight: 1.3, ritualPt: 18,
  /** 「制運」下面的紅字斗名（同八卦小卡的紅）：空檔 4.2 字高，三字以內 14pt、更長 12pt，再長就縮字，字最多佔空檔九成 */
  baguaSlotU: 4.2, baguaPt: 14, baguaLongPt: 12, baguaRed: '#d0121b', baguaFill: 0.9,
  /**
   * 每行之間多空的欄距（mm）：地址旁的生辰框（框寬 13mm、左右各 1.5mm，共 16mm）拿掉後（cac713b），
   * 主人選「整排平均挪開」（2026-12-16），把 16mm 平均分給一張文疏的 37 行之間的 36 個欄距，左右留白回到拿掉框以前。
   * 每行的字、字級和行內位置不變，最右邊那行也不動。
   */
  columnGap: 16 / 36,
} as const

/**
 * 八卦小卡：每張 58×45mm（廟方原本的粉紅小卡大小），A4 直印、@page 邊界 0，整組置中。
 * 擺法由 lib/baguaCard 的 cardGrid 比較橫放、直放後取張數多的：橫放 3 欄 × 6 列 = 18 張（左右 18mm、上下 13.5mm）；
 * 直放 4 欄 × 5 列要 290mm 高、上下只剩 3.5mm，比 minMargin 小，只能 4 × 4 = 16 張。
 * 卡片貼齊不留間隔，一刀裁開兩張；淡灰細線是裁切線，延伸到紙邊空白的短線是對刀記號。
 */
export const BAGUA_CARD = {
  page: '@page { size: A4 portrait; margin: 0; }',
  paperWidth: 210, paperHeight: 297,
  /** 四周至少留這麼多給印表機 */
  minMargin: 5,
  cardWidth: 58, cardHeight: 45,
  cutLine: { color: '#c8c8c8', width: 0.1 },
  /** 對刀記號：離整組 1mm、長 4mm，畫在紙邊空白 */
  cropMark: { color: '#9a9a9a', width: 0.15, gap: 1, length: 4 },
  /** 接近原卡預印的紅字 */
  red: '#d0121b',
  /** 卡片內距：內容 52×39mm，裁偏 1–2mm 也不會切到字 */
  pad: 3,
  /** 由上往下：項目名、姓名、生辰一行、住址一到兩行（2026-12-11 主人選定橫書） */
  card: {
    itemPt: 13, itemLetterSpacingEm: 0.2, itemHeight: 6,
    namePt: 22, nameMinPt: 13, nameLineHeight: 1.15, nameHeight: 13,
    birthPt: 10.5, birthMinPt: 8, birthHeight: 5.5,
    addrPt: 10, addrMinPt: 8, addrLines: 2, addrLineHeight: 1.3,
  },
} as const

/**
 * 頌經名冊：照廟方 Excel 範本（年安斗頌經名冊_init.xlsx）。A4 橫印、列高 49.5pt、一頁 9 列（範本上下邊界 0.75 吋，Excel 印出來也是 9 列）。
 * 欄寬照範本「光明」那張換成 mm（Excel 欄寬 × 新細明體 12pt 的字寬 8px，96dpi），由左到右：
 * 序號、窄欄（用途待定）、姓名、干支、「年」、月、「月」、日、「日」、時、「時生」。
 * 字：序號 16pt、其他 36pt，都是粗體（範本是標楷體粗體）；月靠右貼著「月」字，其他靠左。
 * 「時生」36pt 要 25.4mm，比範本 K 欄寬，Excel 是溢到右邊的空欄；這裡左右邊界從 0.7 吋收到 15mm，讓它整個印在紙上。
 */
export const CHANT = {
  page: '@page { size: A4 landscape; margin: 0; }',
  sheetWidth: 297, sheetHeight: 210, padTop: 19.05, padX: 15,
  rowsPerPage: 9, rowHeight: 49.5 * PT_MM,
  /** A 序號、B 窄欄、C 姓名、D 干支、E 年、F 月、G 月、H 日、I 日、J 時、K 時生（mm） */
  columns: [63, 21, 228, 123, 71, 116, 71, 72, 71, 68, 69].map((px) => px * 25.4 / 96),
  numberPt: 16, textPt: 36, minNamePt: 16,
  /** Excel 儲存格左右各留約 2px */
  cellPadX: 0.5, cellPadBottom: 0.6,
  /** 每種燈前面的封面「115年光明燈善信名冊」：最長的「115年八卦轉運斗善信名冊」54pt 約 225mm，放得進可印寬度 */
  coverPt: 54,
} as const
