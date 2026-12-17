import { useCallback, useMemo, useState } from 'react'
import type { HouseholdDetail, LightType, RecordView } from '../../api/types'
import { cellsFromRecords, fillHousehold, markNewRecordsExisting, paidPrices, statusOf, toggleCell, undoFill, visibleLightTypes, type Cells } from '../../lib/cells'
import { registrationChanges, withoutOverride, type Overrides, type PriceOverride } from '../../lib/registration'
import { renewFromLastYear, renewSize, suggestTaisui, taisuiLightTypes } from '../../lib/renew'

interface Renewed {
  /** 照去年帶入的格子，再按一次只取消這些（期間手動改過的不動） */
  added: string[]
  /** 照去年時改用犯太歲建議勾的太歲燈；畫面上跟「套用建議」一樣標「建議」 */
  taisui: string[]
  /** 去年有斗、沒有斗型的成員：八卦斗格標「去年有斗」，等櫃台選 */
  baguaToPick: number[]
}

/** lastYear：這戶在籍成員去年的燈（照去年用）；null 是還沒讀到或讀不到。 */
export function useLanternEdits(detail: HouseholdDetail | null, types: LightType[], lastYear: RecordView[] | null = null) {
  const [cells, setCells] = useState<Cells>({})
  const [overrides, setOverrides] = useState<Overrides>({})
  // 「全戶安這種燈」按鈕各自新勾了哪些格子（燈種 id → 格子），再按一次只取消這些
  const [fills, setFills] = useState<Record<number, string[]>>({})
  // 「套用建議」新勾的格子（犯太歲成員的太歲燈），再按一次只取消這些；畫面上這些格子標「建議」
  const [suggestedKeys, setSuggestedKeys] = useState<string[]>([])
  const [renewed, setRenewed] = useState<Renewed | null>(null)

  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types])
  const memberById = useMemo(() => new Map((detail?.members ?? []).map((m) => [m.id, m])), [detail])
  const paidPrice = useMemo(() => paidPrices(detail?.records ?? []), [detail])
  const visibleTypes = useMemo(() => visibleLightTypes(types, detail?.members ?? [], cells), [types, detail, cells])
  const changes = useMemo(() => registrationChanges(cells, overrides, memberById, typeById, paidPrice),
    [cells, overrides, memberById, typeById, paidPrice])

  const reset = useCallback((records: RecordView[]) => {
    setCells(cellsFromRecords(records))
    setOverrides({})
    setFills({})
    setSuggestedKeys([])
    setRenewed(null)
  }, [])

  const mergeNewRecords = useCallback((records: RecordView[]) => {
    setCells((prev) => markNewRecordsExisting(prev, records))
  }, [])

  function toggle(memberId: number, lightTypeId: number) {
    setCells((prev) => toggleCell(prev, memberId, lightTypeId))
  }

  const fillOn = (lightTypeId: number) => (fills[lightTypeId]?.length ?? 0) > 0
  /** 按下去會新勾幾位：在籍成員裡這種燈還沒安、也沒在本次取消的。 */
  const fillCount = (lightTypeId: number) => (detail?.members ?? []).filter((m) => statusOf(cells, m.id, lightTypeId) === 'none').length

  function toggleFill(lightTypeId: number) {
    const added = fills[lightTypeId]
    if (added?.length) {
      setCells(undoFill(cells, added))
      setFills(({ [lightTypeId]: _undone, ...rest }) => rest)
      return
    }
    const result = fillHousehold(cells, (detail?.members ?? []).map((m) => m.id), lightTypeId)
    if (result.added.length === 0) return
    setCells(result.cells)
    setFills((prev) => ({ ...prev, [lightTypeId]: result.added }))
  }

  /** 太歲燈（燈種標了太歲、還在用的一般燈） */
  const taisuiTypes = taisuiLightTypes(types)
  const taisuiMembers = (detail?.members ?? []).filter((m) => m.taisui)
  const suggestOn = suggestedKeys.length > 0
  /** 按「套用建議」會新勾幾格：犯太歲、太歲燈還沒安（也沒在本次取消）的 */
  const suggestCount = taisuiMembers.reduce((n, m) => n + taisuiTypes.filter((t) => statusOf(cells, m.id, t.id) === 'none').length, 0)
  const isSuggested = (key: string) => suggestedKeys.includes(key) || !!renewed?.taisui.includes(key)

  function toggleSuggest() {
    if (suggestOn) {
      setCells(undoFill(cells, suggestedKeys))
      setSuggestedKeys([])
      return
    }
    const result = suggestTaisui(cells, detail?.members ?? [], types)
    if (result.added.length === 0) return
    setCells(result.cells)
    setSuggestedKeys(result.added)
  }

  // 照去年：去年這戶在籍成員的燈帶成本次新增；太歲改用今年犯太歲建議；再按一次只取消帶進來的
  const renewOn = renewed !== null
  /** 這戶在籍成員去年有沒有任何一盞燈；null 是還沒讀到 */
  const lastYearHas = lastYear === null ? null : lastYear.some((r) => memberById.has(r.memberId))
  /** 按「照去年」會動到幾處（新勾的格子＋要選斗型的人）；去年沒有紀錄的戶是 0（只剩犯太歲建議時用「套用建議」） */
  const renewCount = lastYear && lastYearHas && !renewOn ? renewSize(renewFromLastYear(cells, detail?.members ?? [], types, lastYear)) : 0
  const isRenewed = (key: string) => !!renewed?.added.includes(key)
  /** 照去年後還在等選斗型的成員（已經選了任何一型就不算） */
  const baguaToPick = (renewed?.baguaToPick ?? []).filter((id) => memberById.has(id)
    && !types.some((t) => t.category === 'BAGUA' && statusOf(cells, id, t.id) !== 'none'))

  function toggleRenew() {
    if (renewed) {
      setCells(undoFill(cells, [...renewed.added, ...renewed.taisui]))
      setRenewed(null)
      return
    }
    if (!lastYear || !lastYearHas) return
    const plan = renewFromLastYear(cells, detail?.members ?? [], types, lastYear)
    if (renewSize(plan) === 0) return
    setCells(plan.cells)
    setRenewed({ added: plan.added, taisui: plan.taisui, baguaToPick: plan.baguaToPick })
  }

  /** ADMIN 改單價；null 是取消改價。原因與金額的檢查在改價對話框。 */
  function setOverride(key: string, override: PriceOverride | null) {
    setOverrides((prev) => (override ? { ...prev, [key]: override } : withoutOverride(prev, key)))
  }

  return { cells, visibleTypes, changes, reset, mergeNewRecords, toggle, setOverride, fillOn, fillCount, toggleFill,
    hasTaisui: taisuiMembers.length > 0 && taisuiTypes.length > 0, suggestOn, suggestCount, isSuggested, toggleSuggest,
    renewOn, renewCount, lastYearHas, isRenewed, baguaToPick, toggleRenew }
}
