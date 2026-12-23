import { useState } from 'react'
import { toast } from 'sonner'
import { households } from '../../api'
import type { HouseholdDeletePreview, HouseholdDetail } from '../../api/types'

/** 刪除整戶的對話框狀態；打開時先查今年起有幾盞燈、幾筆收款。失敗訊息顯示在對話框裡。 */
export function useHouseholdRemoval(detail: HouseholdDetail | null, onDeleted: () => Promise<void>) {
  const [open, setOpenState] = useState(false)
  const [preview, setPreview] = useState<HouseholdDeletePreview | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // 提醒還沒查到之前不能按，免得沒看到有幾盞燈就刪了
  const canConfirm = !busy && preview !== null && !!reason.trim()

  function setOpen(next: boolean) {
    if (busy) return
    setOpenState(next)
    if (!next || !detail) return
    setPreview(null)
    setReason('')
    setError('')
    households.deletePreview(detail.id).then(setPreview).catch((e) => setError(e instanceof Error ? e.message : '查詢失敗'))
  }

  async function confirm() {
    if (!detail || !canConfirm) return
    setBusy(true)
    setError('')
    try {
      await households.remove(detail.id, reason.trim())
      setOpenState(false)
      toast.success(`已刪除第 ${detail.householdNumber} 戶`)
      window.scrollTo({ top: 0 })
      await onDeleted()
    } catch (e) {
      setError(e instanceof Error ? e.message : '刪除失敗')
    } finally {
      setBusy(false)
    }
  }

  return { open, setOpen, preview, reason, setReason, error, busy, canConfirm, confirm }
}

export type HouseholdRemoval = ReturnType<typeof useHouseholdRemoval>
