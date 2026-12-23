import { api, errorOf } from './client'
import { putFile } from './upload'
import type { ChantJob, ChantPeaks, ChantSettings, ChantSlot, ChantUploadResult, ChantYear, EditList } from './types'
import type { ApplicationForm, AssignRequest, AuditView, BaguaCards, BatchDetail, BatchSummary, Cards, ChantList, ClosingView, ConfigView, ConfirmRequest, ConfirmResult, CreateCorrectionRequest, CreateOrderRequest, DayStatus, DaySummary, DraftDetail, DraftSummary, DuplicateCheckPerson, DuplicateGroup, DuplicateMatch, FormKind, FormScope, HouseholdDeletePreview, HouseholdDetail, HouseholdInput, HouseholdRow, HouseholdSnapshot, HouseholdSummary, LastYearView, LegacyImportReport, LightCategory, LightType, MailingImportReport, MailingInput, MailingView, Me, MemberInput, MemberRow, MemberView, NameList, OrderView, PageView, PrintBatch, PrintKind, PrintedCard, RebuildReport, RegisteredForm, ReprintFilter, ReprintSummary, ReprintUnit, Role, ScanPageView, TaisuiView, UserView, Wenshu, WenshuBatch } from './types'

export const auth = {
  login: (username: string, password: string) => api<Me>('/api/auth/login', { method: 'POST', json: { username, password } }),
  logout: () => api<void>('/api/auth/logout', { method: 'POST' }),
  me: () => api<Me>('/api/auth/me'),
}

export const households = {
  search: (q: string) => api<HouseholdSummary[]>(`/api/households?q=${encodeURIComponent(q)}`),
  get: (id: number, year?: number) => api<HouseholdDetail>(`/api/households/${id}${year ? `?year=${year}` : ''}`),
  byNumber: (householdNumber: number) => api<HouseholdSummary>(`/api/households/by-number/${householdNumber}`),
  lastYear: (id: number) => api<LastYearView>(`/api/households/${id}/last-year`),
  create: (input: HouseholdInput) => api<HouseholdDetail>('/api/households', { method: 'POST', json: input }),
  update: (id: number, input: HouseholdInput) => api<HouseholdDetail>(`/api/households/${id}`, { method: 'PUT', json: input }),
  deletePreview: (id: number) => api<HouseholdDeletePreview>(`/api/households/${id}/delete-preview`),
  remove: (id: number, reason: string) => api<void>(`/api/households/${id}`, { method: 'DELETE', json: { reason } }),
  restore: (id: number) => api<HouseholdDetail>(`/api/households/${id}/restore`, { method: 'POST' }),
  addMember: (id: number, input: MemberInput) => api<MemberView>(`/api/households/${id}/members`, { method: 'POST', json: input }),
}

export const members = {
  get: (id: number) => api<MemberView>(`/api/members/${id}`),
  update: (id: number, input: MemberInput) => api<MemberView>(`/api/members/${id}`, { method: 'PUT', json: input }),
  remove: (id: number, reason: string, newHeadId?: number | null) =>
    api<void>(`/api/members/${id}`, { method: 'DELETE', json: { reason, newHeadId: newHeadId ?? null } }),
  setHead: (id: number) => api<MemberView>(`/api/members/${id}/head`, { method: 'POST' }),
  restore: (id: number) => api<MemberView>(`/api/members/${id}/restore`, { method: 'POST' }),
  move: (id: number, householdId: number) => api<MemberView>(`/api/members/${id}/move`, { method: 'POST', json: { householdId } }),
}

/** 疑似重複的在籍成員 */
export const duplicates = {
  groups: () => api<DuplicateGroup[]>('/api/duplicates'),
  /** 標「不是重複」，回傳這一組的成員編號（復原時帶回去） */
  dismiss: (key: string) => api<number[]>('/api/duplicates/dismiss', { method: 'POST', json: { key } }),
  undoDismiss: (memberIds: number[]) => api<void>('/api/duplicates/undo-dismiss', { method: 'POST', json: { memberIds } }),
  /** 存檔前的提醒：已在籍、同姓名同生辰的人；memberId 是正在修改的那位 */
  check: (people: DuplicateCheckPerson[], memberId?: number) => api<DuplicateMatch[]>('/api/duplicates/check', { method: 'POST', json: { memberId: memberId ?? null, people } }),
}

export const lightTypes = {
  list: (all = false) => api<LightType[]>(`/api/light-types${all ? '?all=true' : ''}`),
  create: (input: Omit<LightType, 'id'>) => api<LightType>('/api/light-types', { method: 'POST', json: input }),
  update: (id: number, input: Omit<LightType, 'id'>) => api<LightType>(`/api/light-types/${id}`, { method: 'PUT', json: input }),
}

export const orders = {
  byHousehold: (householdId: number) => api<OrderView[]>(`/api/orders?householdId=${householdId}`),
  unsettled: () => api<OrderView[]>('/api/orders?unsettled=true'),
  get: (id: number) => api<OrderView>(`/api/orders/${id}`),
  create: (req: CreateOrderRequest) => api<OrderView>('/api/orders', { method: 'POST', json: req }),
  void: (id: number, reason: string) => api<OrderView>(`/api/orders/${id}/void`, { method: 'POST', json: { reason } }),
  correct: (id: number, req: CreateCorrectionRequest) => api<OrderView>(`/api/orders/${id}/corrections`, { method: 'POST', json: req }),
}

const registryQuery = (page: number, lit: boolean, q: string, size: number) =>
  new URLSearchParams({ page: String(page), size: String(size), lit: String(lit), ...(q.trim() ? { q: q.trim() } : {}) }).toString()

export const registry = {
  members: (page: number, lit: boolean, q = '', size = 10) => api<PageView<MemberRow>>(`/api/registry/members?${registryQuery(page, lit, q, size)}`),
  households: (page: number, lit: boolean, q = '', size = 10) => api<PageView<HouseholdRow>>(`/api/registry/households?${registryQuery(page, lit, q, size)}`),
  /** 已刪除的戶，最近刪的在前 */
  deletedHouseholds: (page: number, q = '', size = 10) => api<PageView<HouseholdRow>>(`/api/registry/deleted-households?${registryQuery(page, false, q, size)}`),
}

export const closings = {
  status: () => api<DayStatus>('/api/closings/status'),
  summary: (date?: string) => api<DaySummary>(`/api/closings/summary${date ? `?date=${date}` : ''}`),
  history: () => api<ClosingView[]>('/api/closings'),
  close: (countedCash: number, note: string, closingDate?: string) =>
    api<ClosingView>('/api/closings', { method: 'POST', json: { countedCash, note, closingDate: closingDate ?? null } }),
  amend: (date: string, countedCash: number, reason: string) =>
    api<ClosingView>(`/api/closings/${date}`, { method: 'PUT', json: { countedCash, reason } }),
}

export const configs = {
  list: () => api<ConfigView[]>('/api/configs'),
  update: (key: string, value: string) => api<ConfigView>(`/api/configs/${key}`, { method: 'PUT', json: { value } }),
  taisui: (year?: number) => api<TaisuiView>(`/api/configs/taisui${year ? `?year=${year}` : ''}`),
}

export type LightSelection = { lightTypeId: number } | { category: LightCategory }
const lightQuery = (sel: LightSelection) => ('lightTypeId' in sel ? `lightTypeId=${sel.lightTypeId}` : `category=${sel.category}`)
export const lightSelectionFrom = (params: URLSearchParams): LightSelection | null => {
  const lightTypeId = params.get('lightTypeId')
  const category = params.get('category')
  if (lightTypeId) return { lightTypeId: Number(lightTypeId) }
  if (category === 'GENERAL' || category === 'BAGUA') return { category }
  return null
}

/** from、to 是戶號區間（含頭尾），沒帶就不設限。 */
export type WenshuTarget = { scope: FormScope; year: number; from?: number; to?: number } | { householdId: number; year?: number }

export function wenshuQuery(target: WenshuTarget) {
  const query = new URLSearchParams()
  if ('scope' in target) {
    query.set('scope', target.scope)
    query.set('year', String(target.year))
    if (target.from !== undefined) query.set('from', String(target.from))
    if (target.to !== undefined) query.set('to', String(target.to))
  } else {
    query.set('householdId', String(target.householdId))
    if (target.year !== undefined) query.set('year', String(target.year))
  }
  return query.toString()
}

/** 八卦小卡的範圍：整年、單戶或單張單據；列印頁網址與 API 用同一組參數。 */
export type BaguaCardTarget = { orderId: number } | { householdId: number; year?: number } | { year?: number }

export function baguaCardQuery(target: BaguaCardTarget): string {
  const query = new URLSearchParams()
  if ('orderId' in target) query.set('orderId', String(target.orderId))
  else {
    if ('householdId' in target) query.set('householdId', String(target.householdId))
    if (target.year !== undefined) query.set('year', String(target.year))
  }
  return query.toString()
}

export const print = {
  nameList: (sel: LightSelection, year?: number) =>
    api<NameList>(`/api/print/name-list?${lightQuery(sel)}${year ? `&year=${year}` : ''}`),
  cardsByYear: (sel: LightSelection, year?: number, unprintedOnly = false) =>
    api<Cards>(`/api/print/cards?${lightQuery(sel)}${year ? `&year=${year}` : ''}${unprintedOnly ? '&unprinted=true' : ''}`),
  cardsByOrder: (orderId: number) => api<Cards>(`/api/print/cards?orderId=${orderId}`),
  cardsByHousehold: (householdId: number, year?: number) =>
    api<Cards>(`/api/print/cards?householdId=${householdId}${year ? `&year=${year}` : ''}`),
  markCardsPrinted: (cards: PrintedCard[]) =>
    api<{ marked: number }>('/api/print/cards/printed', { method: 'POST', json: { cards } }),
  wenshu: (target: WenshuTarget) => api<Wenshu>(`/api/print/wenshu?${wenshuQuery(target)}`),
  wenshuBatches: (scope: FormScope, year: number) => api<WenshuBatch[]>(`/api/print/wenshu/batches?scope=${scope}&year=${year}`),
  baguaCards: (target: BaguaCardTarget) => api<BaguaCards>(`/api/print/bagua-cards?${baguaCardQuery(target)}`),
  chantList: (year?: number) => api<ChantList>(`/api/print/chant-list${year ? `?year=${year}` : ''}`),
  cardsByBatch: (batch: number) => api<Cards>(`/api/print/cards?batch=${batch}`),
  baguaCardsByBatch: (batch: number) => api<BaguaCards>(`/api/print/bagua-cards?batch=${batch}`),
  wenshuByBatch: (batch: number) => api<Wenshu>(`/api/print/wenshu?batch=${batch}`),
  nameListsByBatch: (batch: number) => api<NameList[]>(`/api/print/name-list/batch?batch=${batch}`),
  chantListByBatch: (batch: number) => api<ChantList>(`/api/print/chant-list?batch=${batch}`),
  applicationForm: (scope: FormScope, year?: number, from?: number, to?: number) =>
    api<ApplicationForm>(`/api/print/application-form?scope=${scope}${year ? `&year=${year}` : ''}${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}`),
}

export const scan = {
  /** 可掃描版申報單：登記每戶的版面快照，拿回 QR 的版本號 */
  registerForms: (year: number, layoutVersion: number, kind: FormKind, households: HouseholdSnapshot[]) =>
    api<RegisteredForm[]>('/api/scan/forms', { method: 'POST', json: { year, layoutVersion, kind, households } }),
  upload: (files: File[], formDate: string) => {
    const form = new FormData()
    files.forEach((f) => form.append('files', f))
    form.append('formDate', formDate)
    return api<BatchSummary>('/api/scan/batches', { method: 'POST', form })
  },
  batches: () => api<BatchSummary[]>('/api/scan/batches'),
  batch: (id: number) => api<BatchDetail>(`/api/scan/batches/${id}`),
  setFormDate: (id: number, formDate: string) => api<BatchSummary>(`/api/scan/batches/${id}/form-date`, { method: 'PUT', json: { formDate } }),
  deleteFiles: (id: number) => api<BatchSummary>(`/api/scan/batches/${id}/files`, { method: 'DELETE' }),
  imageUrl: (pageId: number) => `/api/scan/pages/${pageId}/image`,
  assign: (pageId: number, req: AssignRequest) => api<ScanPageView>(`/api/scan/pages/${pageId}/assign`, { method: 'POST', json: req }),
  ignore: (pageId: number) => api<ScanPageView>(`/api/scan/pages/${pageId}/ignore`, { method: 'POST' }),
  draft: (id: number) => api<DraftDetail>(`/api/scan/drafts/${id}`),
  confirm: (id: number, req: ConfirmRequest) => api<ConfirmResult>(`/api/scan/drafts/${id}/confirm`, { method: 'POST', json: req }),
  skip: (id: number) => api<DraftSummary>(`/api/scan/drafts/${id}/skip`, { method: 'POST' }),
  reopen: (id: number) => api<DraftSummary>(`/api/scan/drafts/${id}/reopen`, { method: 'POST' }),
}

export function reprintQuery(year: number, filter: ReprintFilter): string {
  const q = new URLSearchParams({ year: String(year), mode: filter.mode })
  if (filter.mode === 'REGISTERED') {
    if (filter.from) q.set('from', filter.from)
    if (filter.to) q.set('to', filter.to)
  }
  if (filter.mode === 'HOUSEHOLD' && filter.households?.length) q.set('households', filter.households.join(','))
  return q.toString()
}

export const reprint = {
  summary: (year: number, filter: ReprintFilter) => api<ReprintSummary>(`/api/reprint?${reprintQuery(year, filter)}`),
  units: (year: number, kind: PrintKind, filter: ReprintFilter) => api<ReprintUnit[]>(`/api/reprint/units?${reprintQuery(year, filter)}&kind=${kind}`),
  create: (year: number, kinds: PrintKind[], filter: ReprintFilter, excluded: Partial<Record<PrintKind, string[]>>) =>
    api<PrintBatch[]>('/api/reprint/batches', { method: 'POST', json: { year, kinds, filter, excluded } }),
  printed: (id: number) => api<PrintBatch>(`/api/reprint/batches/${id}/printed`, { method: 'POST' }),
  undo: (id: number) => api<PrintBatch>(`/api/reprint/batches/${id}/undo`, { method: 'POST' }),
  discard: (id: number) => api<void>(`/api/reprint/batches/${id}`, { method: 'DELETE' }),
  markAll: (year: number, kind: PrintKind) => api<PrintBatch>('/api/reprint/mark-all', { method: 'POST', json: { year, kind } }),
  withdrawn: (itemIds: number[]) => api<{ withdrawn: number }>('/api/reprint/withdrawn', { method: 'POST', json: { itemIds } }),
}

export const mailing = {
  list: () => api<MailingView[]>('/api/mailing'),
  byHousehold: (householdId: number) => api<MailingView[]>(`/api/mailing?householdId=${householdId}`),
  create: (input: MailingInput) => api<MailingView>('/api/mailing', { method: 'POST', json: input }),
  update: (id: number, input: MailingInput) => api<MailingView>(`/api/mailing/${id}`, { method: 'PUT', json: input }),
  setActive: (id: number, active: boolean) => api<MailingView>(`/api/mailing/${id}/active`, { method: 'PUT', json: { active } }),
  remove: (id: number) => api<void>(`/api/mailing/${id}`, { method: 'DELETE' }),
}

export const users = {
  list: () => api<UserView[]>('/api/users'),
  create: (input: { username: string; password: string; displayName: string; role: Role }) =>
    api<UserView>('/api/users', { method: 'POST', json: input }),
  update: (id: number, input: { displayName: string; role: Role; active: boolean }) =>
    api<UserView>(`/api/users/${id}`, { method: 'PUT', json: input }),
  resetPassword: (id: number, password: string) => api<void>(`/api/users/${id}/password`, { method: 'POST', json: { password } }),
}

export const audit = {
  list: (table?: string, rowId?: number) =>
    api<AuditView[]>(`/api/audit-logs?${table ? `table=${encodeURIComponent(table)}` : ''}${rowId ? `&rowId=${rowId}` : ''}`),
}

export const admin = {
  rebuild: (fix: boolean) => api<RebuildReport>(`/api/admin/rebuild?fix=${fix}`, { method: 'POST' }),
  legacyImport: (file: File, commit: boolean) => {
    const form = new FormData()
    form.append('file', file)
    return api<LegacyImportReport>(`/api/admin/legacy-import?commit=${commit}`, { method: 'POST', form })
  },
  mailingImport: (file: File, commit: boolean) => {
    const form = new FormData()
    form.append('file', file)
    return api<MailingImportReport>(`/api/admin/mailing-import?commit=${commit}`, { method: 'POST', form })
  },
}

const slotPath = (year: number, slot: string) => `/api/chant/years/${year}/slots/${encodeURIComponent(slot)}`
const fileQuery = (file: File) => `filename=${encodeURIComponent(file.name)}&lastModified=${file.lastModified}`

/** 頌經錄音。音檔處理都在後端 ffmpeg；這裡只有上傳、設定、剪輯清單與下載網址。 */
export const chant = {
  year: (year: number) => api<ChantYear>(`/api/chant/years/${year}`),
  upload: (year: number, slot: string, file: File, onProgress: (f: number) => void, signal?: AbortSignal) =>
    putFile<ChantUploadResult>(`${slotPath(year, slot)}/recordings?${fileQuery(file)}`, file, onProgress, signal),
  uploadPart: (year: number, slot: string, part: 'intro' | 'outro', file: File, onProgress: (f: number) => void) =>
    putFile<ChantSlot>(`${slotPath(year, slot)}/${part}?${fileQuery(file)}`, file, onProgress),
  clearPart: (year: number, slot: string, part: 'intro' | 'outro', version: number) =>
    api<ChantSlot>(`${slotPath(year, slot)}/${part}?version=${version}`, { method: 'DELETE' }),
  settings: (year: number, slot: string, version: number, s: ChantSettings) =>
    api<ChantSlot>(`${slotPath(year, slot)}/settings`, { method: 'PUT', json: { version, ...s } }),
  reorder: (year: number, slot: string, version: number, segmentIds: number[]) =>
    api<ChantSlot>(`${slotPath(year, slot)}/order`, { method: 'PUT', json: { version, segmentIds } }),
  autoOrder: (year: number, slot: string, version: number) =>
    api<ChantSlot>(`${slotPath(year, slot)}/auto-order`, { method: 'POST', json: { version } }),
  edit: (segmentId: number, version: number, edit: EditList) =>
    api<ChantSlot>(`/api/chant/segments/${segmentId}/edit`, { method: 'PUT', json: { version, edit } }),
  remove: (segmentId: number, version: number) => api<ChantSlot>(`/api/chant/segments/${segmentId}?version=${version}`, { method: 'DELETE' }),
  peaks: (assetId: number) => api<ChantPeaks>(`/api/chant/assets/${assetId}/peaks`),
  previewUrl: (assetId: number) => `/api/chant/assets/${assetId}/preview`,
  originalUrl: (assetId: number) => `/api/chant/assets/${assetId}/original`,
  /** 剪完的時間軸上 atMs 前後各 5 秒的 MP3（照 edit 算，還沒存的也可以）。 */
  clip: async (segmentId: number, edit: EditList, atMs: number, beforeMs = 5000, afterMs = 5000): Promise<Blob> => {
    const res = await fetch(`/api/chant/segments/${segmentId}/clip`, {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ edit, atMs: Math.round(atMs), beforeMs, afterMs }),
    })
    if (!res.ok) throw await errorOf(res, '/api/chant/segments/clip')
    return res.blob()
  },
  exportAll: (year: number, numericNames: boolean) => api<ChantJob>('/api/chant/exports', { method: 'POST', json: { year, slots: null, numericNames } }),
  exportSlot: (year: number, slot: string, numericNames: boolean) =>
    api<ChantJob>('/api/chant/exports', { method: 'POST', json: { year, slots: [slot], numericNames } }),
  seams: (year: number, slot: string) => api<ChantJob>('/api/chant/seams', { method: 'POST', json: { year, slot } }),
  job: (id: number) => api<ChantJob>(`/api/chant/jobs/${id}`),
  fileUrl: (jobId: number, index: number, inline = false) => `/api/chant/jobs/${jobId}/files/${index}${inline ? '?inline=true' : ''}`,
}
