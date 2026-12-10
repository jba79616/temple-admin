import { useCallback, useMemo, useState } from 'react'
import type { HouseholdDetail, LightType, RecordView } from '../../api/types'
import { cellsFromRecords, fillHousehold, markNewRecordsExisting, paidPrices, statusOf, toggleCell, undoFill, visibleLightTypes, type Cells } from '../../lib/cells'
import { overridePriceError, overrideReasonError, parseOverride, registrationChanges, withoutOverride, type Overrides } from '../../lib/registration'

export function useLanternEdits(detail: HouseholdDetail | null, types: LightType[]) {
  const [cells, setCells] = useState<Cells>({})
  const [overrides, setOverrides] = useState<Overrides>({})
  // 「全戶安這種燈」按鈕各自新勾了哪些格子（燈種 id → 格子），再按一次只取消這些
  const [fills, setFills] = useState<Record<number, string[]>>({})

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

  function toggleOverride(key: string) {
    if (overrides[key]) {
      setOverrides((prev) => withoutOverride(prev, key))
      return
    }
    const reason = window.prompt('改價原因（必填）', '同年取消後再加回')
    if (!reason || !reason.trim()) return
    const reasonError = overrideReasonError(reason)
    if (reasonError) {
      window.alert(reasonError)
      return
    }
    const price = window.prompt('改後單價', '0')
    const priceError = overridePriceError(price)
    if (priceError) {
      window.alert(priceError)
      return
    }
    const override = parseOverride(reason, price)
    if (!override) return
    setOverrides((prev) => ({ ...prev, [key]: override }))
  }

  return { cells, visibleTypes, changes, reset, mergeNewRecords, toggle, toggleOverride, fillOn, fillCount, toggleFill }
}
