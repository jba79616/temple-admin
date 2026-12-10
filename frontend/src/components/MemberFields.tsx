import type { Ref } from 'react'
import type { MemberInput } from '../api/types'
import { GENDER } from '../lib/labels'
import BirthFields from './BirthFields'
import RegionInput from './RegionInput'

interface Props {
  value: MemberInput
  onChange: (next: MemberInput) => void
  householdCityDistrict?: string
  householdAddress?: string
  /** 同一頁有好幾位成員時用不同的前綴，id 與性別單選的 name 才不會撞 */
  idPrefix?: string
  nameRef?: Ref<HTMLInputElement>
}

/** 全鍵盤的 Tab 順序：姓名 → 性別 → 生辰（年、月、閏月、日、時辰）→ 縣市鄉鎮市區 → 地址 → 電話。 */
export default function MemberFields({ value, onChange, householdCityDistrict, householdAddress, idPrefix = 'm', nameRef }: Props) {
  const set = (patch: Partial<MemberInput>) => onChange({ ...value, ...patch })
  const inheritsFromHousehold = householdCityDistrict !== undefined
  const id = (name: string) => `${idPrefix}-${name}`
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="grid-2">
        <div className="fld"><label className="lbl" htmlFor={id('name')}>姓名</label><input id={id('name')} ref={nameRef} className="inp" value={value.name} onChange={(e) => set({ name: e.target.value })} /></div>
        <div className="fld"><span className="lbl">性別</span>
          <div className="row" style={{ minHeight: 44, gap: 16 }}>
            {Object.entries(GENDER).map(([code, label]) => (
              <label key={code} className="row" style={{ gap: 6 }}><input type="radio" name={id('gender')} checked={value.gender === code} onChange={() => set({ gender: code })} style={{ width: 18, height: 18 }} />{label}</label>
            ))}
            <label className="row" style={{ gap: 6 }}><input type="radio" name={id('gender')} checked={!value.gender} onChange={() => set({ gender: null })} style={{ width: 18, height: 18 }} />未填</label>
          </div>
        </div>
      </div>

      <BirthFields value={value} onChange={onChange} idPrefix={idPrefix} />

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div><strong>聯絡與地址</strong>{inheritsFromHousehold && <span className="small muted" style={{ marginLeft: 8 }}>空白代表沿用戶的：{householdCityDistrict || '—'} {householdAddress ?? ''}</span>}</div>
        <div className="grid-3">
          <RegionInput id={id('region')} city={value.city} district={value.district} blankLabel={inheritsFromHousehold ? '＝沿用戶' : ''}
            nextFieldId={id('addr')} onChange={set} />
          <div className="fld" style={{ gridColumn: 'span 2' }}><label className="lbl" htmlFor={id('addr')}>地址（街路門牌）</label><input id={id('addr')} className="inp" value={value.address ?? ''} onChange={(e) => set({ address: e.target.value || null })} /></div>
        </div>
        <div className="grid-3">
          <div className="fld"><label className="lbl" htmlFor={id('phone')}>電話（選填）</label><input id={id('phone')} className="inp" type="tel" value={value.phone ?? ''} onChange={(e) => set({ phone: e.target.value || null })} /></div>
        </div>
      </div>
    </div>
  )
}
