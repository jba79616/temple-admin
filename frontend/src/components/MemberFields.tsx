import type { Ref } from 'react'
import type { MemberInput } from '@/api/types'
import { GENDER } from '@/lib/labels'
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import BirthFields from './BirthFields'
import RegionInput from './RegionInput'

interface Props {
  value: MemberInput
  onChange: (next: MemberInput) => void
  householdCityDistrict?: string
  householdAddress?: string
  /** 同一頁有好幾位成員時用不同的前綴，id 才不會撞 */
  idPrefix?: string
  nameRef?: Ref<HTMLInputElement>
}

const NO_GENDER = '_'

/** 全鍵盤的 Tab 順序：姓名 → 性別 → 生辰（年、月、閏月、日、時辰）→ 縣市鄉鎮市區 → 地址 → 電話。 */
export default function MemberFields({ value, onChange, householdCityDistrict, householdAddress, idPrefix = 'm', nameRef }: Props) {
  const set = (patch: Partial<MemberInput>) => onChange({ ...value, ...patch })
  const inheritsFromHousehold = householdCityDistrict !== undefined
  const id = (name: string) => `${idPrefix}-${name}`
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field className="gap-1.5">
          <FieldLabel htmlFor={id('name')}>姓名</FieldLabel>
          <Input id={id('name')} ref={nameRef} value={value.name} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field className="gap-1.5">
          <FieldLabel id={id('gender-label')}>性別</FieldLabel>
          <RadioGroup id={id('gender')} aria-labelledby={id('gender-label')} orientation="horizontal" className="flex h-9 items-center gap-5"
            value={value.gender ?? NO_GENDER} onValueChange={(g) => set({ gender: g === NO_GENDER ? null : g })}>
            {[...Object.entries(GENDER), [NO_GENDER, '未填']].map(([code, label]) => (
              <div key={code} className="flex items-center gap-2">
                <RadioGroupItem value={code} id={id(`gender-${code}`)} />
                <Label htmlFor={id(`gender-${code}`)} className="font-normal">{label}</Label>
              </div>
            ))}
          </RadioGroup>
        </Field>
      </div>

      <BirthFields value={value} onChange={onChange} idPrefix={idPrefix} />

      <FieldSet className="gap-4 border-t pt-4">
        <FieldLegend className="mb-0">聯絡與地址</FieldLegend>
        {inheritsFromHousehold && (
          <FieldDescription className="-mt-2 text-xs">空白代表沿用戶的：{householdCityDistrict || '—'} {householdAddress ?? ''}</FieldDescription>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <RegionInput id={id('region')} city={value.city} district={value.district} blankLabel={inheritsFromHousehold ? '＝沿用戶' : ''}
            nextFieldId={id('addr')} onChange={set} />
          <Field className="gap-1.5 sm:col-span-2">
            <FieldLabel htmlFor={id('addr')}>地址（街路門牌）</FieldLabel>
            <Input id={id('addr')} value={value.address ?? ''} onChange={(e) => set({ address: e.target.value || null })} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field className="gap-1.5">
            <FieldLabel htmlFor={id('phone')}>電話（選填）</FieldLabel>
            <Input id={id('phone')} type="tel" value={value.phone ?? ''} onChange={(e) => set({ phone: e.target.value || null })} />
          </Field>
        </div>
      </FieldSet>
    </div>
  )
}
