import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { households } from '../api'
import type { HouseholdInput, MemberInput } from '../api/types'
import Crumbs from '../components/Crumbs'
import MemberFields from '../components/MemberFields'
import RegionInput from '../components/RegionInput'
import { householdLabel, NEW_HEAD, NEW_HOUSEHOLD_FORM, NEW_MEMBER, newHouseholdMembers, toHouseholdForm } from '../lib/householdForm'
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
    input?.scrollIntoView({ block: 'center' })
    input?.focus()
    setFocusKey(null)
  }, [focusKey])

  const [saving, setSaving] = useState(false)
  const members = newHouseholdMembers(people.map((p) => p.value))
  const cannotSave = saving || (!editing && !members.ok)

  async function save() {
    if (cannotSave) return
    setSaving(true)
    setError('')
    try {
      if (editing) {
        await households.update(Number(id), form)
        navigate(`/households/${id}`)
      } else if (members.ok) {
        const created = await households.create({ ...form, head: members.head, others: members.others })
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

  if (!loaded) return <main className="page muted">{error || '載入中…'}</main>
  const set = (patch: Partial<HouseholdInput>) => setForm({ ...form, ...patch })
  const householdCityDistrict = (form.city ?? '') + (form.district ?? '')

  return (
    <main className="page page-narrow">
      <Crumbs items={editing ? [{ to: `/households/${id}`, label: title }, { label: '改戶資料' }] : [{ label: '新增戶' }]} />
      {error && <div className="banner banner-bad">{error}</div>}
      <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2>{editing ? '地址、聯絡方式與斗首' : '戶資料'}</h2>
        <div className="grid-3">
          <RegionInput id="h-region" city={form.city} district={form.district} blankLabel="" nextFieldId="h-addr" onChange={set} />
          <div className="fld" style={{ gridColumn: 'span 2' }}><label className="lbl" htmlFor="h-addr">地址（街路門牌）</label><input id="h-addr" className="inp" value={form.address ?? ''} onChange={(e) => set({ address: e.target.value })} /></div>
        </div>
        <div className="grid-3">
          <div className="fld"><label className="lbl" htmlFor="h-phone">電話（選填）</label><input id="h-phone" className="inp" type="tel" value={form.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} /></div>
          <div className="fld"><label className="lbl" htmlFor="h-contact">聯絡備註（LINE、代辦人等，選填）</label><input id="h-contact" className="inp" value={form.contactNote ?? ''} onChange={(e) => set({ contactNote: e.target.value })} /></div>
          <div className="fld"><label className="lbl" htmlFor="h-notes">備註</label><input id="h-notes" className="inp" value={form.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></div>
        </div>
        <div className="fld">
          <label className="lbl" htmlFor="h-douhead">斗首（申報單用，選填）</label>
          <input id="h-douhead" className="inp" maxLength={50} value={form.douHeadName ?? ''} placeholder="空白＝用戶長" aria-describedby="h-douhead-help"
            onChange={(e) => set({ douHeadName: e.target.value })} />
          <div id="h-douhead-help" className="small muted">空白＝用戶長。只有斗首不是本戶戶長時才填，例如代為登記的親友；填的名字可以不是本戶成員。</div>
        </div>
      </section>
      {!editing && people.map((p, i) => (
        <section key={p.key} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }} aria-label={`第 ${i + 1} 位成員`}>
          <div className="row">
            <h2>{i === 0 ? '第 1 位成員（自動設為戶長）' : `第 ${i + 1} 位成員`}</h2>
            {i > 0 && <button type="button" tabIndex={-1} className="btn btn-sm btn-danger" style={{ marginLeft: 'auto' }} onClick={() => removePerson(p.key)}>移除這位</button>}
          </div>
          <MemberFields idPrefix={`p${p.key}`} value={p.value} onChange={(v) => setPerson(p.key, v)}
            householdCityDistrict={householdCityDistrict} householdAddress={form.address ?? ''} />
        </section>
      ))}
      {!editing && (
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={addPerson}>＋ 新增下一位成員</button>
          <span className="small muted">全戶的人可以一次填完再建立；生辰之後也能在戶頁補。</span>
        </div>
      )}
      <div className="row">
        <button type="button" className="btn btn-lg" onClick={save} disabled={cannotSave}>
          {saving ? '儲存中…' : editing ? '儲存' : people.length > 1 ? `建立戶（${members.ok ? 1 + members.others.length : people.length} 人）` : '建立戶'}
        </button>
        <Link to={editing ? `/households/${id}` : '/'} className="btn btn-ghost">取消</Link>
        {!editing && !members.ok && people[0].value.name.trim() && <span className="error">{members.error}</span>}
        <span className="small muted">Ctrl+Enter 存檔</span>
      </div>
    </main>
  )
}
