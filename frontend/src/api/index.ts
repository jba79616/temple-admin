import { api } from './client'
import type { ApplicationForm, AssignRequest, AuditView, BatchDetail, BatchSummary, ConfirmRequest, ConfirmResult, DraftDetail, DraftSummary, FormKind, HouseholdSnapshot, RegisteredForm, ScanPageView,  BaguaCards, Cards, ClosingView, ConfigView, CreateCorrectionRequest, CreateOrderRequest, DayStatus, DaySummary, FormScope, HouseholdDetail, HouseholdInput, HouseholdRow, HouseholdSummary, LegacyImportReport, LightCategory, LightType, MailingImportReport, MailingInput, MailingView, Me, MemberInput, MemberRow, MemberView, NameList, OrderView, PageView, PrintedCard, RebuildReport, Role, TaisuiView, UserView, Wenshu, WenshuBatch } from './types'

export const auth = {
  login: (username: string, password: string) => api<Me>('/api/auth/login', { method: 'POST', json: { username, password } }),
  logout: () => api<void>('/api/auth/logout', { method: 'POST' }),
  me: () => api<Me>('/api/auth/me'),
}

export const households = {
  search: (q: string) => api<HouseholdSummary[]>(`/api/households?q=${encodeURIComponent(q)}`),
  get: (id: number, year?: number) => api<HouseholdDetail>(`/api/households/${id}${year ? `?year=${year}` : ''}`),
  byNumber: (householdNumber: number) => api<HouseholdSummary>(`/api/households/by-number/${householdNumber}`),
  create: (input: HouseholdInput) => api<HouseholdDetail>('/api/households', { method: 'POST', json: input }),
  update: (id: number, input: HouseholdInput) => api<HouseholdDetail>(`/api/households/${id}`, { method: 'PUT', json: input }),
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
