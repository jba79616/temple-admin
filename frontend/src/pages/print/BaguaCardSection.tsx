import { useEffect, useState, type ReactNode } from 'react'
import { baguaCardQuery, households as householdsApi, type BaguaCardTarget } from '@/api'
import type { HouseholdSummary } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { GENDER_LABELS, withGender, type CardGender } from '@/lib/baguaCard'
import { useConfig } from '@/lib/config'
import { parseWholeNumber, wholeNumberError } from '@/lib/numbers'
import { YearSelect } from '../PrintPage'

type Scope = 'ALL' | 'HOUSEHOLD'
type Lookup = { number: number; household?: HouseholdSummary; error?: string }

type Props = {
  icon?: ReactNode
  years: number[]
  busy: boolean
  open: (path: string) => void
}

export function baguaCardsPath(target: BaguaCardTarget, gender?: CardGender): string {
  return withGender(`/print/bagua-cards?${baguaCardQuery(target)}`, gender)
}

/** 列印首頁的「八卦小卡」：選年度、全部或單戶。 */
export default function BaguaCardSection({ icon, years, busy, open }: Props) {
  const { currentYear } = useConfig()
  const [year, setYear] = useState(currentYear)
  const [scope, setScope] = useState<Scope>('ALL')
  const [householdText, setHouseholdText] = useState('')
  const [lookup, setLookup] = useState<Lookup | null>(null)

  useEffect(() => setYear(currentYear), [currentYear])

  const householdNumber = parseWholeNumber(householdText) || null
  useEffect(() => {
    if (scope !== 'HOUSEHOLD' || householdNumber === null) return
    let cancelled = false
    const timer = setTimeout(() => {
      householdsApi.byNumber(householdNumber)
        .then((household) => !cancelled && setLookup({ number: householdNumber, household }))
        .catch((e) => !cancelled && setLookup({ number: householdNumber, error: e instanceof Error ? e.message : '查詢戶號失敗' }))
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [scope, householdNumber])

  const found = lookup && lookup.number === householdNumber ? lookup : null
  const target: BaguaCardTarget | null = scope === 'ALL' ? { year } : (found?.household ? { householdId: found.household.id, year } : null)

  function householdStatus() {
    if (householdText.trim() === '') return '輸入戶號後會顯示戶長，確認再印。'
    const malformed = wholeNumberError(householdText, '戶號')
    if (malformed) return malformed
    if (householdNumber === null) return '戶號從 1 開始'
    if (!found) return '查詢中…'
    if (found.error) return found.error
    const h = found.household!
    return `第 ${h.householdNumber} 戶，戶長 ${h.headName ?? '（未設定）'}`
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">{icon}八卦小卡</CardTitle>
        <CardDescription>
          一位成員安的一項八卦斗印一張，印項目名、姓名、生辰、住址（成員沒填住址用戶的）。A4 一頁 18 張（3 欄 × 6 列），沿淡灰線裁成 5.8×4.5 公分；順序同安燈卡：戶號、成員順序、斗型順序。男女用不同顏色的紙，分開印成兩份，各從第一格排起；成員沒填性別的另印一份「性別未填」（沒有就不用印）。
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <YearSelect id="bagua-card-year" years={years} value={year} onChange={setYear} />
          <Field className="w-auto gap-1.5">
            <FieldLabel htmlFor="bagua-card-scope" className="text-xs text-muted-foreground">範圍</FieldLabel>
            <Select value={scope} onValueChange={(v) => setScope(v as Scope)}>
              <SelectTrigger id="bagua-card-scope" className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">全部</SelectItem>
                <SelectItem value="HOUSEHOLD">輸入戶號印單戶</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {scope === 'HOUSEHOLD' && (
            <Field className="w-auto gap-1.5">
              <FieldLabel htmlFor="bagua-card-household" className="text-xs text-muted-foreground">戶號</FieldLabel>
              <Input id="bagua-card-household" inputMode="numeric" className="w-28" value={householdText} onChange={(e) => setHouseholdText(e.target.value)} />
            </Field>
          )}
          {(['M', 'F'] as const).map((g) => (
            <Button key={g} type="button" disabled={busy || !target} onClick={() => target && open(baguaCardsPath(target, g))}>八卦小卡（{GENDER_LABELS[g]}）</Button>
          ))}
          <Button type="button" variant="outline" disabled={busy || !target} onClick={() => target && open(baguaCardsPath(target, 'NONE'))}>{GENDER_LABELS.NONE}</Button>
        </div>
        {scope === 'HOUSEHOLD' && <p className="text-sm text-muted-foreground" role="status">{householdStatus()}</p>}
      </CardContent>
    </Card>
  )
}
