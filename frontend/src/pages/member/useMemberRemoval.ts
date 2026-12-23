import { useState } from 'react'
import { useNavigate } from 'react-router'
import { members as membersApi } from '../../api'
import type { MemberView } from '../../api/types'

/** 刪除成員的對話框狀態，刪完預設回戶頁，給 onDeleted 就改做那件事；失敗訊息（error）顯示在對話框裡，頁面上的錯誤橫幅會被遮罩蓋住。 */
export function useMemberRemoval(member: MemberView | null, needsNewHead: boolean, onDeleted?: () => void) {
  const navigate = useNavigate()
  const [open, setOpenState] = useState(false)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')
  const [newHeadId, setNewHeadId] = useState<number | ''>('')
  const [busy, setBusy] = useState(false)
  const canConfirm = !busy && !!reason.trim() && !(needsNewHead && !newHeadId)

  async function confirm() {
    if (!member || busy) return
    setBusy(true)
    setError('')
    try {
      await membersApi.remove(member.id, reason.trim(), needsNewHead ? Number(newHeadId) : null)
      if (onDeleted) {
        setOpenState(false)
        onDeleted()
      } else {
        navigate(`/households/${member.householdId}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '刪除失敗')
    } finally {
      setBusy(false)
    }
  }

  function setOpen(next: boolean) {
    setOpenState(next)
    setError('')
  }

  return { open, setOpen, error, reason, setReason, newHeadId, setNewHeadId, busy, canConfirm, confirm }
}

export type MemberRemoval = ReturnType<typeof useMemberRemoval>
