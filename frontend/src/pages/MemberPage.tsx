import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { toast } from 'sonner'
import { households, members as membersApi } from '@/api'
import type { HouseholdDetail, MemberInput, MemberView } from '@/api/types'
import Crumbs from '@/components/Crumbs'
import { useDuplicateWarning } from '@/components/DuplicateWarning'
import MemberFields from '@/components/MemberFields'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfig } from '@/lib/config'
import { householdLabel } from '@/lib/householdForm'
import { isMemberDirty, isMemberSavable, otherMembers, savedMemberMessage, toMemberInput } from '@/lib/member'
import { useUnsavedGuard } from '@/lib/useUnsavedGuard'
import DeletePanel from './member/DeletePanel'
import MemberCheck from './member/MemberCheck'
import MemberSaveBar from './member/MemberSaveBar'
import MovePanel from './member/MovePanel'
import { useMemberMove } from './member/useMemberMove'
import { useMemberRemoval } from './member/useMemberRemoval'

export default function MemberPage() {
  const { id } = useParams()
  const memberId = Number(id)
  const { currentYear } = useConfig()
  const [member, setMember] = useState<MemberView | null>(null)
  const [household, setHousehold] = useState<HouseholdDetail | null>(null)
  const [form, setForm] = useState<MemberInput | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState('')

  const others = member && household ? otherMembers(household, member) : []
  const headWithOthers = !!member?.head && others.length > 0
  const move = useMemberMove(member)
  const removal = useMemberRemoval(member, headWithOthers)

  const duplicate = useDuplicateWarning()

  const dirty = isMemberDirty(form, member)
  useUnsavedGuard(dirty && !saving && !removal.busy && !move.busy)

  useEffect(() => {
    membersApi.get(memberId).then(async (m) => {
      setMember(m)
      setForm(toMemberInput(m))
      setHousehold(await households.get(m.householdId))
    }).catch((e) => setError(e.message))
  }, [memberId])

  if (!member || !form || !household) return <PageLoading error={error} width="narrow" />

  async function save() {
    if (!form || saving) return
    setError('')
    setSaving(true)
    try {
      if (!(await duplicate.confirmSave([form], memberId))) return
      const updated = await membersApi.update(memberId, form)
      setMember(updated)
      setForm(toMemberInput(updated))
      setSavedAt(new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }))
      setMessage(savedMemberMessage(updated))
      toast.success(`${updated.name} 的資料已儲存`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '儲存失敗')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Page width="narrow">
      <Crumbs items={[{ to: `/households/${member.householdId}`, label: householdLabel(household) }, { label: `改生辰資料：${member.name}` }]} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">改生辰資料：{member.name}</CardTitle>
            <CardDescription>農曆生辰、地址與電話；空白的地址沿用戶的。</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <MemberFields value={form} onChange={setForm} householdCityDistrict={(household.city ?? '') + (household.district ?? '')} householdAddress={household.address ?? ''} />
            <MemberSaveBar householdId={member.householdId} dirty={dirty} saving={saving} canSave={!saving && isMemberSavable(form, dirty)}
              savedAt={savedAt} onSave={save} onMove={() => move.setOpen(true)} onRemove={() => removal.setOpen(true)} />
            {message && !dirty && <Alert variant="success"><AlertDescription>{message} 修改前後已寫入稽核日誌。</AlertDescription></Alert>}
            <ErrorAlert>{error}</ErrorAlert>
          </CardContent>
        </Card>
        <MemberCheck form={form} savedTaisui={member.taisui} currentYear={currentYear} />
      </div>
      {duplicate.dialog}
      <MovePanel move={move} name={member.name} blockedAsHead={headWithOthers} />
      <DeletePanel removal={removal} name={member.name} newHeadCandidates={headWithOthers ? others : null} />
    </Page>
  )
}
