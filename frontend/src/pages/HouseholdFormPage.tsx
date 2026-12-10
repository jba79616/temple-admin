import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { households } from '../api'
import type { HouseholdInput, MemberInput } from '../api/types'
import CityDistrictFields from '../components/CityDistrictFields'
import Crumbs from '../components/Crumbs'
import MemberFields from '../components/MemberFields'
import { householdLabel, NEW_HEAD, NEW_HOUSEHOLD_FORM, toHouseholdForm } from '../lib/householdForm'

export default function HouseholdFormPage() {
  const { id } = useParams()
  const editing = !!id
  const navigate = useNavigate()
  const [form, setForm] = useState<HouseholdInput>(NEW_HOUSEHOLD_FORM)
  const [head, setHead] = useState<MemberInput>(NEW_HEAD)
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

  const [saving, setSaving] = useState(false)

  async function save() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      if (editing) {
        await households.update(Number(id), form)
        navigate(`/households/${id}`)
      } else {
        const created = await households.create({ ...form, head })
        navigate(`/households/${created.id}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '儲存失敗')
    } finally {
      setSaving(false)
    }
  }

  if (!loaded) return <main className="page muted">{error || '載入中…'}</main>
  const set = (patch: Partial<HouseholdInput>) => setForm({ ...form, ...patch })

  return (
    <main className="page page-narrow">
      <Crumbs items={editing ? [{ to: `/households/${id}`, label: title }, { label: '改戶資料' }] : [{ label: '新增戶' }]} />
      {error && <div className="banner banner-bad">{error}</div>}
      <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2>{editing ? '地址、聯絡方式與斗首' : '戶資料'}</h2>
        <div className="grid-3">
          <CityDistrictFields idPrefix="h" city={form.city} district={form.district} blankCityLabel="（未填）" onChange={set} />
          <div className="fld"><label className="lbl" htmlFor="h-phone">電話（選填）</label><input id="h-phone" className="inp" type="tel" value={form.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} /></div>
        </div>
        <div className="fld"><label className="lbl" htmlFor="h-addr">地址（街路門牌）</label><input id="h-addr" className="inp" value={form.address ?? ''} onChange={(e) => set({ address: e.target.value })} /></div>
        <div className="grid-2">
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
      {!editing && (
        <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2>第一位成員（自動設為戶長）</h2>
          <MemberFields value={head} onChange={setHead} />
        </section>
      )}
      <div className="row">
        <button type="button" className="btn btn-lg" onClick={save} disabled={saving || (!editing && !head.name.trim())}>{saving ? '儲存中…' : editing ? '儲存' : '建立戶'}</button>
        <Link to={editing ? `/households/${id}` : '/'} className="btn btn-ghost">取消</Link>
      </div>
    </main>
  )
}
