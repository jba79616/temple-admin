import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PlusIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { households } from '@/api'
import type { HouseholdInput, MemberInput } from '@/api/types'
import Crumbs from '@/components/Crumbs'
import { useDuplicateWarning } from '@/components/DuplicateWarning'
import MemberFields from '@/components/MemberFields'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import RegionInput from '@/components/RegionInput'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Spinner } from '@/components/ui/spinner'
import { householdLabel, NEW_HEAD, NEW_HOUSEHOLD_FORM, NEW_MEMBER, newHouseholdMembers, toHouseholdForm } from '@/lib/householdForm'
import { useCtrlEnter } from './household/useCtrlEnter'

export default function HouseholdFormPage() {
  const { id } = useParams()
  const editing = !!id
  const navigate = useNavigate()
  const [form, setForm] = useState<HouseholdInput>(NEW_HOUSEHOLD_FORM)
  // 新增戶時同一張表單填整戶：第一位自動設為戶長；key 讓刪掉中間某位時其他人的欄位不會錯位
  const [people, setPeople] = useState<{ key: number; value: MemberInput }[]>([{ key: 0, value: NEW_HEAD }])
  const nextKey = useRef(1)
  const [focusKey, setFocusKey] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(!editing)
  const [title, setTitle] = useState('')

  useEffect(() => {
    if (!editing) return
    households.get(Number(id)).then((d) => {
      setForm(toHouseholdForm(d))
      setTitle(householdLabel(d))
      setLoaded(true)
    }).catch((e) => setError(e.message))
  }, [editing, id])

  useEffect(() => {
    if (focusKey === null) return
    const input = document.getElementById(`p${focusKey}-name`)
    input?.scrollIntoView?.({ block: 'center' })
    input?.focus()
    setFocusKey(null)
  }, [focusKey])

  const [saving, setSaving] = useState(false)
  const duplicate = useDuplicateWarning()
  const members = newHouseholdMembers(people.map((p) => p.value))
  const cannotSave = saving || (!editing && !members.ok)

  async function save() {
    if (cannotSave) return
    setSaving(true)
    setError('')
    try {
      if (editing) {
        await households.update(Number(id), form)
        toast.success('戶資料已儲存')
        navigate(`/households/${id}`)
      } else if (members.ok) {
        if (!(await duplicate.confirmSave([members.head, ...members.others]))) return
        const created = await households.create({ ...form, head: members.head, others: members.others })
        toast.success(`已建立戶 ${created.householdNumber}`)
        navigate(`/households/${created.id}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '儲存失敗')
    } finally {
      setSaving(false)
    }
  }

  useCtrlEnter(() => { save() })

  function addPerson() {
    const key = nextKey.current++
    setPeople((prev) => [...prev, { key, value: NEW_MEMBER }])
    setFocusKey(key)
  }

  function removePerson(key: number) {
    setPeople((prev) => prev.filter((p) => p.key !== key))
  }

  function setPerson(key: number, value: MemberInput) {
    setPeople((prev) => prev.map((p) => (p.key === key ? { key, value } : p)))
  }

  if (!loaded) return <PageLoading error={error} width="narrow" />
  const set = (patch: Partial<HouseholdInput>) => setForm({ ...form, ...patch })
  const householdCityDistrict = (form.city ?? '') + (form.district ?? '')
  const showMemberError = !editing && !members.ok && people[0].value.name.trim()

  return (
    <Page width="narrow">
      <Crumbs items={editing ? [{ to: `/households/${id}`, label: title }, { label: '改戶資料' }] : [{ label: '新增戶' }]} />
      <ErrorAlert>{error}</ErrorAlert>
      {duplicate.dialog}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{editing ? '地址、聯絡方式與斗首' : '戶資料'}</CardTitle>
          {!editing && <CardDescription>戶號建立後自動編。下面接著填全戶成員，第 1 位自動設為戶長。</CardDescription>}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <RegionInput id="h-region" city={form.city} district={form.district} blankLabel="" nextFieldId="h-addr" onChange={set} />
            <Field className="gap-1.5 sm:col-span-2">
              <FieldLabel htmlFor="h-addr">地址（街路門牌）</FieldLabel>
              <Input id="h-addr" value={form.address ?? ''} onChange={(e) => set({ address: e.target.value })} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="h-phone">電話（選填）</FieldLabel>
              <Input id="h-phone" type="tel" value={form.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="h-contact">聯絡備註（LINE、代辦人等，選填）</FieldLabel>
              <Input id="h-contact" value={form.contactNote ?? ''} onChange={(e) => set({ contactNote: e.target.value })} />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="h-notes">備註</FieldLabel>
              <Input id="h-notes" value={form.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
            </Field>
          </div>
          <Field className="gap-1.5">
            <FieldLabel htmlFor="h-douhead">斗首（申報單用，選填）</FieldLabel>
            <Input id="h-douhead" maxLength={50} value={form.douHeadName ?? ''} placeholder="空白＝用戶長" aria-describedby="h-douhead-help"
              onChange={(e) => set({ douHeadName: e.target.value })} />
            <FieldDescription id="h-douhead-help" className="text-xs">空白＝用戶長。只有斗首不是本戶戶長時才填，例如代為登記的親友；填的名字可以不是本戶成員。</FieldDescription>
          </Field>
        </CardContent>
      </Card>
      {!editing && people.map((p, i) => (
        <Card key={p.key} aria-label={`第 ${i + 1} 位成員`} role="region">
          <CardHeader>
            <CardTitle className="text-base">{i === 0 ? '第 1 位成員（自動設為戶長）' : `第 ${i + 1} 位成員`}</CardTitle>
            {i > 0 && (
              <CardAction>
                <Button type="button" tabIndex={-1} size="sm" variant="destructive" onClick={() => removePerson(p.key)}><Trash2Icon />移除這位</Button>
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            <MemberFields idPrefix={`p${p.key}`} value={p.value} onChange={(v) => setPerson(p.key, v)}
              householdCityDistrict={householdCityDistrict} householdAddress={form.address ?? ''} />
          </CardContent>
        </Card>
      ))}
      {!editing && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={addPerson}><PlusIcon />新增下一位成員</Button>
          <span className="text-sm text-muted-foreground">全戶的人可以一次填完再建立；生辰之後也能在戶頁補。</span>
        </div>
      )}
      <div className="sticky bottom-0 z-10 -mx-3 flex flex-wrap items-center gap-3 border-t bg-background/95 px-3 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <Button type="button" size="lg" onClick={save} disabled={cannotSave}>
          {saving && <Spinner />}
          {saving ? '儲存中…' : editing ? '儲存' : people.length > 1 ? `建立戶（${members.ok ? 1 + members.others.length : people.length} 人）` : '建立戶'}
        </Button>
        <Button asChild variant="outline" size="lg"><Link to={editing ? `/households/${id}` : '/'}>取消</Link></Button>
        {showMemberError && !members.ok && <FieldError className="text-sm">{members.error}</FieldError>}
        <span className="ml-auto text-xs text-muted-foreground max-sm:hidden"><Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> 存檔</span>
      </div>
    </Page>
  )
}
