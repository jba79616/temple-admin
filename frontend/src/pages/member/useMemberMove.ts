import { useState } from 'react'
import { useNavigate } from 'react-router'
import { households, members as membersApi } from '../../api'
import type { HouseholdSummary, MemberView } from '../../api/types'
import { useConfirm } from '@/components/confirm'
import { moveConfirmText, moveTargets } from '../../lib/member'

/** 移戶對話框的狀態；搜尋、移戶失敗的訊息（error）顯示在對話框裡，頁面上的錯誤橫幅會被遮罩蓋住。 */
export function useMemberMove(member: MemberView | null) {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<HouseholdSummary[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function close() {
    setOpen(false)
    setHits([])
    setQuery('')
    setError('')
  }

  async function search() {
    if (!member || !query.trim()) return
    setError('')
    try {
      setHits(moveTargets(await households.search(query.trim()), member.householdId))
    } catch (e) {
      setError(e instanceof Error ? e.message : '搜尋失敗')
    }
  }

  async function moveTo(target: HouseholdSummary) {
    if (!member || busy) return
    if (!(await confirm({ title: '確定移戶？', description: moveConfirmText(member, target), confirmText: '移過去' }))) return
    setBusy(true)
    setError('')
    try {
      await membersApi.move(member.id, target.id)
      navigate(`/households/${target.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '移戶失敗')
      setBusy(false)
    }
  }

  return { open, setOpen, close, query, setQuery, hits, busy, error, search, moveTo }
}

export type MemberMove = ReturnType<typeof useMemberMove>
