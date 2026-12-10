import { exactRegion, postalCodeHint, regionOptions, regionText, type RegionOption } from '@/lib/taiwan'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import ComboInput from './ComboInput'

interface Props {
  id: string
  city: string | null | undefined
  district: string | null | undefined
  /** 空白時的提示，例如「＝沿用戶」 */
  blankLabel: string
  /** 選好之後游標跳到的欄位 id（地址欄） */
  nextFieldId?: string
  onChange: (patch: { city: string | null; district: string | null }) => void
}

const toOption = (o: RegionOption) => ({
  ...o,
  key: o.label,
  label: <>{o.city}{o.district ? ` ${o.district}` : <span className="text-muted-foreground">（只填縣市）</span>}</>,
  sub: o.postalCode,
})

/**
 * 縣市＋鄉鎮市區合在一個可打字的欄位：打一兩個字列出符合的組合，上下鍵選、Enter 確定（滑鼠點也可以），
 * 確定後游標跳到地址欄。Tab 離開時採用目前反白的選項；清空欄位就是不填；打了清單裡沒有的字就離開，回到原本的值。
 */
export default function RegionInput({ id, city, district, blankLabel, nextFieldId, onChange }: Props) {
  const hint = district ? postalCodeHint(city, district) : !city && blankLabel ? `空白${blankLabel}` : ''
  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id}>縣市鄉鎮市區</FieldLabel>
      <ComboInput id={id} value={regionText(city, district)} placeholder="打一兩個字找，例如「元長」" listLabel="符合的縣市鄉鎮市區"
        describedBy={hint ? `${id}-hint` : undefined}
        options={(draft) => regionOptions(draft).map(toOption)}
        onPick={(o) => onChange({ city: o.city, district: o.district })}
        onText={(text) => {
          if (!text.trim()) onChange({ city: null, district: null })
          else {
            const exact = exactRegion(text)
            if (exact) onChange({ city: exact.city, district: exact.district })
          }
          return true
        }}
        nextFieldId={nextFieldId} />
      {hint && <FieldDescription id={`${id}-hint`} className="text-xs">{hint}</FieldDescription>}
    </Field>
  )
}
