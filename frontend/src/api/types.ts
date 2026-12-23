export type Role = 'ADMIN' | 'STAFF'

export interface Me {
  id: number
  username: string
  displayName: string
  role: Role
}

export interface UserView extends Me {
  active: boolean
}

export interface HouseholdSummary {
  id: number
  householdNumber: number
  headName: string | null
  cityDistrict: string
  /** 戶的街路門牌 */
  address: string | null
  memberCount: number
  lanternCount: number
  phone: string | null
  /** 搜尋時符合的是戶長以外的成員（姓名或成員自己的地址）時，說明是哪一位 */
  matchNote: string | null
}

export interface MemberView {
  id: number
  householdId: number
  name: string
  gender: string | null
  head: boolean
  sortOrder: number
  city: string | null
  district: string | null
  address: string | null
  phone: string | null
  birthGanzhi: string | null
  birthBranch: string | null
  birthMonth: number | null
  birthMonthIsLeap: boolean
  birthDay: number | null
  birthHourBranch: string | null
  zodiac: string | null
  taisui: string | null
  birthText: string
  deleted: boolean
}

export interface MemberInput {
  name: string
  gender?: string | null
  city?: string | null
  district?: string | null
  address?: string | null
  phone?: string | null
  birthGanzhi?: string | null
  birthMonth?: number | null
  birthMonthIsLeap?: boolean
  birthDay?: number | null
  birthHourBranch?: string | null
  sortOrder?: number | null
}

export interface HouseholdInput {
  city?: string | null
  district?: string | null
  address?: string | null
  phone?: string | null
  contactNote?: string | null
  notes?: string | null
  /** 申報單的斗首，空白＝用戶長 */
  douHeadName?: string | null
  /** 新增戶時的第一位成員，自動設為戶長 */
  head?: MemberInput
  /** 新增戶時同一次存檔一起建立的其他成員，依序排在戶長後面 */
  others?: MemberInput[]
}

export interface RecordView {
  memberId: number
  lightTypeId: number
  unitPrice: number
}

/** 戶頁「照去年」：year 是去年；records 是這戶現在在籍成員那一年有效的燈。 */
export interface LastYearView {
  year: number
  records: RecordView[]
}

export interface HouseholdDetail {
  id: number
  householdNumber: number
  city: string | null
  district: string | null
  address: string | null
  phone: string | null
  contactNote: string | null
  notes: string | null
  douHeadName: string | null
  year: number
  members: MemberView[]
  records: RecordView[]
  deletedMembers: DeletedMemberView[]
  /** 戶長；整戶已刪除時是刪除前的戶長 */
  headName: string | null
  /** 有值就是整戶已刪除 */
  deletedAt: string | null
  deleteReason: string | null
}

/** 刪除整戶前的提醒：今年（系統年度與日曆年取早的）起每年的有效燈數與收款，沒有的年度不列 */
export interface HouseholdDeletePreview {
  memberCount: number
  years: { year: number; lanterns: number; payments: number; amount: number }[]
}

export interface DeletedMemberView {
  id: number
  name: string
  gender: string | null
  birthText: string
  deletedAt: string
  deleteReason: string | null
  /** 跟著整戶一起刪的 */
  withHousehold: boolean
}

export interface DuplicatePerson {
  id: number
  householdId: number
  householdNumber: number
  headName: string | null
  name: string
  gender: string | null
  head: boolean
  cityDistrict: string
  address: string
  phone: string
  birthText: string
  /** 目前年度在前；系統年度已調成明年時，日曆上今年的也列 */
  lanterns: { year: number; lanterns: string[] }[]
}

/** LIKELY 很可能（同姓名同生辰）、POSSIBLE 可能（同姓名同地址） */
export type DuplicateLevel = 'LIKELY' | 'POSSIBLE'

export interface DuplicateReason {
  kind: 'BIRTH' | 'ADDRESS'
  memberIds: number[]
}

export interface DuplicateGroup {
  key: string
  level: DuplicateLevel
  reasons: DuplicateReason[]
  people: DuplicatePerson[]
}

export type DuplicateCheckPerson = Pick<MemberInput, 'name' | 'birthGanzhi' | 'birthMonth' | 'birthMonthIsLeap' | 'birthDay'>

/** name 是正要存的人，people 是已經在籍的 */
export interface DuplicateMatch {
  name: string
  people: DuplicatePerson[]
}

export type LightCategory = 'GENERAL' | 'BAGUA'

export interface LightType {
  id: number
  category: LightCategory
  name: string
  shortName: string
  price: number
  taisui: boolean
  sortOrder: number
  active: boolean
  legacyCode: string | null
}

export type ItemAction = 'ADD' | 'REMOVE'
export type OrderKind = 'COUNTER' | 'CORRECTION' | 'IMPORT'
export type OrderStatus = 'ACTIVE' | 'VOIDED'
export type PaymentKind = 'CASH' | 'FORFEIT' | 'IMPORT'
export type Settlement = 'CASH' | 'FORFEIT' | 'PENDING'

export interface ItemInput {
  memberId: number
  lightTypeId: number
  action: ItemAction
  unitPrice?: number | null
  overrideReason?: string | null
}

export interface CreateOrderRequest {
  year?: number | null
  householdId: number
  registeredOn?: string | null
  receivedOn?: string | null
  note?: string | null
  items: ItemInput[]
}

export interface CreateCorrectionRequest {
  householdId?: number | null
  registeredOn?: string | null
  receivedOn?: string | null
  reason: string
  settlement: Settlement
  items: ItemInput[]
}

export interface ItemView {
  id: number
  memberId: number
  memberName: string
  lightTypeId: number
  lightTypeName: string
  lightCategory: LightCategory
  action: ItemAction
  unitPrice: number
  overrideReason: string | null
  reversal: boolean
  createdAt: string
}

export interface PaymentView {
  id: number
  kind: PaymentKind
  amount: number
  receivedOn: string
  postedOn: string
  receivedBy: string | null
  note: string | null
  createdAt: string
}

export interface OrderView {
  id: number
  kind: OrderKind
  status: OrderStatus
  year: number
  householdId: number
  householdNumber: number
  headName: string | null
  registeredOn: string
  postedOn: string
  totalDue: number
  paid: number
  balance: number
  correctsOrderId: number | null
  correctedByOrderIds: number[]
  note: string | null
  createdBy: string | null
  createdAt: string
  voidedBy: string | null
  voidedAt: string | null
  voidReason: string | null
  closed: boolean
  items: ItemView[]
  payments: PaymentView[]
}

export interface PaymentRow {
  id: number
  createdAt: string
  orderId: number
  orderKind: OrderKind
  householdNumber: number
  headName: string | null
  kind: PaymentKind
  amount: number
  receivedOn: string
  receivedBy: string | null
  note: string | null
}

export interface DaySummary {
  date: string
  from: string | null
  systemCash: number
  closed: boolean
  closedThrough: string | null
  payments: PaymentRow[]
}

export interface DayStatus {
  date: string
  closed: boolean
  closedThrough: string | null
  payments: number
  systemCash: number
}

export interface ClosingView {
  closingDate: string
  systemCash: number
  countedCash: number
  difference: number
  closedBy: string
  closedAt: string
  note: string | null
  originalCountedCash: number | null
  amendReason: string | null
  amendedBy: string | null
  amendedAt: string | null
}

export interface ConfigView {
  key: string
  value: string
  description: string | null
}

export interface TaisuiView {
  year: number
  rocYear: number
  ganzhi: string
  yearBranch: string
  enabled: string[]
  flaggedBranches: Record<string, string>
}

export interface PersonRow {
  name: string
  gender: string | null
  birthYear: string
  birthMonth: string
  birthDay: string
  birthHour: string
  address: string
}

export interface HouseholdGroup {
  householdNumber: number
  rows: PersonRow[]
}

export interface NameList {
  templeName: string
  year: number
  rocYear: number
  ganzhiYear: string
  lightTypeName: string
  title: string
  prayerMonth: string
  groups: HouseholdGroup[]
}

/** 頌經名冊的一列；生辰空值原樣傳，名冊上留白給人手寫。 */
export interface ChantPerson {
  /** 補印時是記在名冊上的序號；上線前印的名冊沒存序號，重印那些人時是 null */
  number: number | null
  householdNumber: number
  name: string
  gender: string | null
  ganzhi: string | null
  leap: boolean
  month: number | null
  day: number | null
  hour: string | null
  birthIncomplete: boolean
}

/** 名冊的一張（範本的一個工作表）：key 是燈種 id，八卦斗合成一張、key 是 BAGUA。 */
export interface ChantSheet {
  key: string
  title: string
  /** 封面用的全名：光明燈、文昌燈、太歲燈、八卦轉運斗 */
  name: string
  people: ChantPerson[]
}

export interface ChantList {
  templeName: string
  year: number
  rocYear: number
  ganzhiYear: string
  sheets: ChantSheet[]
}

export interface Card {
  recordId: number
  orderItemId: number
  shortName: string
  detail: string | null
  name: string
  cityDistrict: string
  address: string
}

export interface PrintedCard {
  recordId: number
  orderItemId: number
}

export interface Cards {
  templeName: string
  year: number
  rocYear: number
  lightTypeName: string | null
  householdNumber: number | null
  cards: Card[]
  /** 本單點過、但後來被取消或改由其他單處理的燈數，只有依單據列印時才會大於 0。 */
  excludedCount: number
}

/**
 * 八卦小卡：一位成員安的一項八卦斗一張；生辰空值由列印頁印「吉」。
 * 住址已照申報單的規則沿用戶住址，拆成縣市鄉鎮與街路（成員只填街路時 cityDistrict 是空字串）。
 */
export interface BaguaCard {
  recordId: number
  householdNumber: number
  typeName: string
  name: string
  /** 成員性別；沒填是 null */
  gender: 'M' | 'F' | null
  ganzhi: string | null
  leap: boolean
  month: number | null
  day: number | null
  hour: string | null
  cityDistrict: string
  street: string
}

export interface BaguaCards {
  templeName: string
  year: number
  rocYear: number
  householdNumber: number | null
  cards: BaguaCard[]
  /** 依單據列印時，本單點過、但現在不由它啟用的八卦斗數。 */
  excludedCount: number
}

export interface AuditView {
  id: number
  tableName: string
  rowId: number
  action: string
  before: string | null
  after: string | null
  changedBy: number | null
  changedAt: string
}

export interface RebuildReport {
  ordersChecked: number
  totalDueMismatches: string[]
  recordsChecked: number
  recordMismatches: string[]
  closingsChecked: number
  closingMismatches: string[]
  fixed: boolean
}

export type LegacyIssueKind = 'ADDRESS' | 'DISTRICT' | 'HEAD' | 'BIRTH' | 'PERSON' | 'ORDER'

export interface LegacyIssue {
  kind: LegacyIssueKind
  householdNumber: number | null
  name: string | null
  detail: string
}

export interface LegacyYearCount {
  year: number
  rocYear: number
  guangming: number
  wenchang: number
  taisui: number
  bagua: number
}

export interface LegacyCounts {
  people: number
  deleted: number
  households: number
  householdsCreated: number
  householdsUpdated: number
  membersCreated: number
  membersUpdated: number
  orders: number
  items: number
  deletedItems: number
  payments: number
  recordsExisting: number
  addressesSplit: number
  addressesPartial: number
  addressesUnparsed: number
}

export interface LegacyImportReport {
  committed: boolean
  counts: LegacyCounts
  years: LegacyYearCount[]
  issues: LegacyIssue[]
}

export interface MailingView {
  id: number
  householdId: number | null
  householdNumber: number | null
  headName: string | null
  recipientName: string | null
  name: string | null
  zip: string | null
  city: string | null
  district: string | null
  address: string | null
  active: boolean
  overseas: boolean
  version: number
  source: string | null
  note: string | null
}

export interface MailingInput {
  householdNumber?: number | null
  recipientName?: string | null
  zip?: string | null
  address?: string | null
  note?: string | null
  active?: boolean
  version?: number | null
}

export type MailingIssueKind = 'HOUSEHOLD' | 'REQUIRED' | 'TOO_LONG' | 'ZIP' | 'DUPLICATE'

export interface MailingIssue {
  line: number
  kind: MailingIssueKind
  name: string | null
  detail: string
}

export interface MailingImportReport {
  committed: boolean
  rows: number
  linked: number
  standalone: number
  skipped: number
  issues: MailingIssue[]
}

export interface PageView<T> {
  items: T[]
  page: number
  size: number
  total: number
  totalPages: number
}

export interface MemberRow {
  id: number
  householdId: number
  householdNumber: number
  name: string
  gender: string | null
  head: boolean
  birthText: string
  zodiac: string | null
  taisui: string | null
  cityDistrict: string
  address: string
  phone: string | null
  lanterns: string[]
}

export interface HouseholdRow {
  id: number
  householdNumber: number
  headId: number | null
  headName: string | null
  headBirthText: string | null
  headZodiac: string | null
  headTaisui: string | null
  cityDistrict: string
  address: string | null
  phone: string | null
  memberCount: number
  lanternCount: number
  members: MemberRow[]
  /** 只有「已刪除的戶」清單有值 */
  deletedAt: string | null
  deleteReason: string | null
}

export type FormScope = 'ALL' | 'LIT' | 'BAGUA'

export interface FormPerson {
  name: string
  gender: string | null
  ganzhi: string | null
  leap: boolean
  month: number | null
  day: number | null
  hour: string | null
  /** 可掃描版記版面快照用，不印在紙上 */
  memberId?: number
  /** 選印提示用：這一年（申報單的底）安了哪些一般燈（燈種 id） */
  lastYear?: number[]
  /** 選印提示用：要登記的那一年犯太歲的關係（值、沖、刑、害、破） */
  taisui?: string | null
}

export interface FormBlock {
  address: string
  people: FormPerson[]
}

export interface FormHousehold {
  householdNumber: number
  headName: string | null
  blocks: FormBlock[]
  householdId?: number
}

/** 申報單左邊三個勾選框（光明、文昌、太歲）各對到哪個燈種 */
export interface FormLamp {
  label: string
  lightTypeId: number | null
}

export interface BaguaType {
  code: string | null
  name: string
}

export interface ApplicationForm {
  templeName: string
  /** 印在標題廟名前面的縣市鄉鎮，例如「雲林縣元長鄉」 */
  templeRegion: string
  year: number
  rocYear: number
  scope: FormScope
  title: string
  baguaTypes: BaguaType[]
  households: FormHousehold[]
  lamps?: FormLamp[]
}

/** 文疏的一張：一盞八卦斗。baguaName 是生辰格最後一格的紅字；舊系統匯入、不知道分型的是 null，留白手寫。 */
export interface WenshuSheet {
  recordId: number
  memberId: number
  householdNumber: number | null
  baguaName: string | null
  name: string
  gender: string | null
  ganzhi: string | null
  leap: boolean
  month: number | null
  day: number | null
  hour: string | null
  cityDistrict: string
  address: string
}

/** 一盞八卦斗一張；整批印跨很多戶時 householdNumber 是 null，看每張的 householdNumber。ganzhiYear 是安燈年度的干支，天運年不用它。 */
export interface Wenshu {
  templeName: string
  templeAddress: string
  householdNumber: number | null
  year: number
  ganzhiYear: string
  prayerMonth: string
  sheets: WenshuSheet[]
}

/** 文疏一批的戶號區間（含頭尾）、戶數與張數（八卦斗盞數）。 */
export interface WenshuBatch {
  fromNumber: number
  toNumber: number
  households: number
  sheets: number
}

// ---- 頌經錄音 ----

export type JoinMode = 'GAP' | 'CROSSFADE'
export type ChantJobKind = 'EXPORT' | 'SEAMS'
export type ChantJobStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED' | 'EXPIRED'

export interface TimeRange { startMs: number; endMs: number }

/** 非破壞式剪輯清單：時間都是原始檔上的毫秒；全部是 null／空就是原始錄音。denoise 是第二步預留的。 */
export interface EditList {
  trimStartMs: number | null
  trimEndMs: number | null
  cuts: TimeRange[]
  denoise?: string | null
}

export interface ChantAsset {
  id: number
  filename: string
  durationMs: number
  sizeBytes: number
  codec: string | null
  sampleRate: number | null
  channels: number | null
  recordedAt: string | null
  fileModifiedAt: string | null
  previewReady: boolean
  missing: boolean
}

export interface ChantSegment {
  id: number
  position: number
  asset: ChantAsset
  edit: EditList
  editedMs: number
  joinPointsMs: number[]
}

export interface ChantMark { atMs: number; label: string }

export interface ChantFile { index: number; name: string; sizeBytes: number; durationMs: number; slot: string | null; marks: ChantMark[] }

export interface ChantJob {
  id: number
  kind: ChantJobKind
  year: number
  status: ChantJobStatus
  progress: number | null
  message: string | null
  numericNames: boolean
  /** 「全部燈種一起匯出」：files[0] 是 ZIP */
  allLamps: boolean
  slots: string[]
  files: ChantFile[]
  createdAt: string
  finishedAt: string | null
}

export interface ChantSlot {
  slot: string
  name: string
  number: number
  programId: number | null
  version: number
  joinMode: JoinMode
  gapMs: number
  fadeMs: number
  crossfadeMs: number
  targetLufs: number
  manualOrder: boolean
  intro: ChantAsset | null
  outro: ChantAsset | null
  segments: ChantSegment[]
  totalMs: number
  lastExport: ChantJob | null
  lastSeams: ChantJob | null
}

export interface ChantYear {
  year: number
  slots: ChantSlot[]
  exports: ChantJob[]
  audioDir: string
  storageProblem: string | null
  ffmpeg: string | null
}

export interface ChantUploadResult { slot: ChantSlot; segmentId: number | null; duplicate: boolean; notice: string | null }

export interface ChantSettings { joinMode: JoinMode; gapMs: number; fadeMs: number; crossfadeMs: number }

export interface ChantPeaks { pointsPerSecond: number; peaks: number[] }

// ---- 補印（/api/reprint）----

/** 補印記錄的單子種類：安燈卡、八卦小卡、制星補運文疏一盞一張；疏文、頌經名冊一人一列 */
export type PrintKind = 'CARD' | 'BAGUA_CARD' | 'WENSHU' | 'NAME_LIST' | 'CHANT'
/** 找人方式：還沒印的；燈的登記日期在區間內；戶號 */
export type ReprintMode = 'UNPRINTED' | 'REGISTERED' | 'HOUSEHOLD'

export interface ReprintFilter {
  mode: ReprintMode
  /** 西元 ISO 日期 */
  from?: string
  to?: string
  /** 戶號，可以好幾戶 */
  households?: number[]
}

export interface ReprintKindSummary {
  kind: PrintKind
  label: string
  /** 張或人 */
  unit: string
  /** 照找人方式找到的 */
  matched: number
  /** 其中還沒印的 */
  unprinted: number
}

export interface ReprintUnit {
  key: string
  sheet: string | null
  householdNumber: number
  name: string
  light: string
  registeredOn: string | null
  printedAt: string | null
  chantNumber: number | null
}

export interface ChantSheetInfo {
  key: string
  title: string
  lastNumber: number
}

export interface Withdrawal {
  kind: PrintKind
  kindLabel: string
  householdNumber: number
  name: string
  light: string
  chantNumber: number | null
  printedAt: string | null
  reason: string
  itemIds: number[]
}

export type PrintBatchSource = 'INITIAL' | 'LEGACY' | 'PAGE' | 'REPRINT' | 'ALL'
export type PrintBatchStatus = 'PENDING' | 'PRINTED' | 'UNDONE'

export interface PrintBatch {
  id: number
  year: number
  kind: PrintKind
  kindLabel: string
  unit: string
  source: PrintBatchSource
  status: PrintBatchStatus
  description: string | null
  createdAt: string
  createdBy: string | null
  printedAt: string | null
  printedBy: string | null
  undoneAt: string | null
  count: number
  newCount: number
  chantFrom: number | null
  chantTo: number | null
  /** 不能取消已印標記的原因 */
  undoBlocked: string | null
}

export interface ReprintSummary {
  year: number
  rocYear: number
  kinds: ReprintKindSummary[]
  chantSheets: ChantSheetInfo[]
  withdrawals: Withdrawal[]
  batches: PrintBatch[]
}
// ---------- 申報單掃描匯入 ----------

/** 紙上的矩形（mm，A4 左上角為原點） */
export interface PaperRectView { x: number; y: number; w: number; h: number }

export interface SnapBox { lightTypeId: number; rect: PaperRectView }

/** 申報單的一列：印好的成員（memberId）或新成員空白列（newSlot）；write 手寫格、area 放大顯示的範圍 */
export interface SnapRow { memberId: number | null; newSlot: number | null; boxes: SnapBox[]; write?: PaperRectView[]; area?: PaperRectView }

/** newRows：一般燈申報單這戶最後一頁印了幾列新成員空白列（0～3），其他頁不帶 */
export interface HouseholdSnapshot { householdId: number; pages: { page: number; rows: SnapRow[]; newRows?: number }[] }

/** GENERAL 參加安斗申報單（勾選框）、BAGUA 八卦轉運斗單（手寫斗型編號） */
export type FormKind = 'GENERAL' | 'BAGUA'

export interface RegisteredForm { householdId: number; householdNumber: number; version: number }

export type BoxState = 'CHECKED' | 'EMPTY' | 'UNCERTAIN'

export interface BoxResult { lightTypeId: number; state: BoxState; reason: string | null; dark: number; rect: PaperRectView }

export interface RowResult { memberId: number | null; newSlot: number | null; boxes: BoxResult[]; ink: boolean | null; area: PaperRectView | null }

export type BatchStatus = 'PROCESSING' | 'READY' | 'FAILED'

export interface BatchSummary {
  id: number
  fileNames: string
  formDate: string
  pageCount: number
  processedPages: number
  status: BatchStatus
  error: string | null
  createdAt: string
  createdBy: string | null
  filesDeleted: boolean
  /** 掃描檔預定刪除的日子（上傳日 + 保留天數） */
  deleteOn: string | null
  households: number
  confirmed: number
  skipped: number
  pending: number
  /** 還沒歸到任何一戶的頁（讀不到 QR 等） */
  problemPages: number
}

export type PageStatus = 'OK' | 'NO_QR' | 'NO_MARKERS' | 'UNKNOWN_FORM' | 'DUPLICATE' | 'IGNORED' | 'FAILED'

export interface ScanPageView {
  id: number
  pageIndex: number
  status: PageStatus
  problem: string | null
  qrText: string | null
  aligned: boolean
  manual: boolean
  draftId: number | null
  householdId: number | null
  householdNumber: number | null
  headName: string | null
  pageNo: number | null
  pageTotal: number | null
  hasImage: boolean
  uncertain: number
}

export type DraftStatus = 'PENDING' | 'CONFIRMED' | 'SKIPPED'

export interface DraftSummary {
  id: number
  householdId: number
  householdNumber: number | null
  headName: string | null
  year: number
  status: DraftStatus
  orderId: number | null
  pages: number
  pageTotal: number | null
  missingPages: number[]
  duplicatePages: number
  manual: boolean
  checked: number
  uncertain: number
  newRowsWithInk: number
  /** 八卦轉運斗單上有寫斗型編號的人數 */
  baguaWritten: number
  warnings: string[]
}

export interface BatchDetail { batch: BatchSummary; drafts: DraftSummary[]; pages: ScanPageView[] }

export interface DraftPage {
  pageId: number
  pageIndex: number
  pageNo: number | null
  pageTotal: number | null
  kind: FormKind | null
  aligned: boolean
  manual: boolean
  duplicate: boolean
  hasImage: boolean
  rows: RowResult[]
}

export interface ExistingOrder { id: number; kind: OrderKind; registeredOn: string; totalDue: number }

export interface DraftDetail {
  summary: DraftSummary
  batchId: number
  formDate: string
  pages: DraftPage[]
  existingOrders: ExistingOrder[]
  prevId: number | null
  nextId: number | null
  position: number
  total: number
}

export interface AssignRequest { householdId: number; pageNo?: number; kind?: FormKind }

export interface NewMemberInput {
  name: string
  gender: string | null
  birthGanzhi: string | null
  birthMonth: number | null
  birthMonthIsLeap: boolean
  birthDay: number | null
  birthHourBranch: string | null
  lightTypeIds: number[]
}

export interface ConfirmRequest { registeredOn: string | null; items: ItemInput[]; newMembers: NewMemberInput[] }

export interface ConfirmResult { draftId: number; orderId: number | null; totalDue: number; newMemberIds: number[] }
