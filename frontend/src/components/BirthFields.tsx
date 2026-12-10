import { useState } from 'react'
import type { MemberInput } from '../api/types'
import { ganzhiOptions, ganzhiRocYears, hasInvalidGanzhi, HOUR_CHOICES, hourRange, parseHour, withBirthMonth } from '../lib/member'
import { BRANCHES } from '../lib/roc'
import ComboInput from './ComboInput'

const hourOption = (branch: string | null) => ({
  key: branch ?? '吉',
  branch,
  label: branch ? `${branch}時` : '吉時（不知道）',
  sub: branch ? hourRange(branch) : undefined,
})

/**
 * 干支年：打一個字就列出符合的干支（打「甲」列出六個甲年、打「子」列出五個子年），上下鍵選、Enter 或 Tab 採用、Esc 取消，
 * 滑鼠也能點；Enter 選完游標跳到月。點別處離開時不替你選，打的字照原樣留著（不合六十甲子會提示）。
 */
function GanzhiField({ id, value, nextFieldId, onChange }: { id: string; value: string | null | undefined; nextFieldId: string; onChange: (g: string | null) => void }) {
  return (
    <ComboInput id={id} value={value ?? ''} placeholder="打一個字，例如「甲」" listLabel="符合的干支" style={{ flex: 1 }}
      options={(draft) => ganzhiOptions(draft).map((g) => ({ key: g, label: g, sub: ganzhiRocYears(g) }))}
      onPick={(o) => onChange(o.key)}
      onText={(text) => { onChange(text.trim() || null); return true }}
      nextFieldId={nextFieldId} pickOnBlur={false} />
  )
}

/**
 * 時辰：打地支或鐘點（見 parseHour）時下方列出換算結果，Enter 或 Tab 採用；欄位空白時按下鍵列出十二時辰與吉時可以用上下鍵選。
 * Enter 選完游標跳到縣市鄉鎮市區。滑鼠也能點下面的地支按鈕（不在 Tab 順序裡）。
 */
function HourField({ id, value, nextFieldId, onChange }: { id: string; value: string | null | undefined; nextFieldId: string; onChange: (branch: string | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const parsed = draft === null ? value ?? null : parseHour(draft)
  return (
    <div className="fld"><label className="lbl" htmlFor={id}>時辰</label>
      <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
        <ComboInput id={id} value={value ?? ''} placeholder="地支或鐘點" listLabel="時辰" style={{ width: 180, flexShrink: 0 }} describedBy={`${id}-hint`}
          options={(text) => { const p = parseHour(text); return p === undefined ? [] : [hourOption(p)] }}
          browse={() => HOUR_CHOICES.map(hourOption)}
          onPick={(o) => onChange(o.branch)}
          onText={(text) => { const p = parseHour(text); if (p === undefined) return false; onChange(p); return true }}
          onDraft={setDraft} nextFieldId={nextFieldId} />
        <span id={`${id}-hint`} className={parsed === undefined ? 'error small' : 'small muted'}>
          {parsed === undefined ? '打地支（子、丑…）或鐘點 0–23，空白＝吉' : parsed ? `${parsed}時（${hourRange(parsed)}）` : '吉時（空白＝吉；按 ↓ 可選）'}
        </span>
      </div>
      <div className="row" style={{ gap: 6 }}>
        {BRANCHES.split('').map((b) => (
          <button key={b} type="button" tabIndex={-1} title={`${b}時 ${hourRange(b)}`} className={`hour ${value === b ? 'hour-on' : ''}`} onClick={() => onChange(b)}>{b}</button>
        ))}
        <button type="button" tabIndex={-1} className={`hour ${!value ? 'hour-on' : ''}`} onClick={() => onChange(null)}>吉</button>
      </div>
    </div>
  )
}

/**
 * 生辰欄位。全鍵盤：Tab 依序走 干支年 → 月 → 閏月 → 日 → 時辰，「吉」按鈕與地支按鈕不在 Tab 順序裡（滑鼠照樣能按）。
 * idPrefix 讓同一頁放好幾位成員時 id 不重複；時辰選完跳到同一位成員的縣市鄉鎮市區（`{idPrefix}-region`）。
 */
export default function BirthFields({ value, onChange, idPrefix = 'm' }: { value: MemberInput; onChange: (next: MemberInput) => void; idPrefix?: string }) {
  const set = (patch: Partial<MemberInput>) => onChange({ ...value, ...patch })
  const id = (name: string) => `${idPrefix}-${name}`
  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <strong>生辰（農曆）</strong>
      <div className="grid-3">
        <div className="fld"><label className="lbl" htmlFor={id('gz')}>干支年</label>
          <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
            <GanzhiField id={id('gz')} value={value.birthGanzhi} nextFieldId={id('mo')} onChange={(g) => set({ birthGanzhi: g })} />
            <button type="button" tabIndex={-1} className="btn btn-sm" onClick={() => set({ birthGanzhi: null })}>吉</button>
          </div>
          {hasInvalidGanzhi(value) && <div className="error small">不是六十甲子裡的組合</div>}
        </div>
        <div className="fld"><label className="lbl" htmlFor={id('mo')}>月</label>
          <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
            <input id={id('mo')} className="inp" type="number" min={1} max={12} value={value.birthMonth ?? ''} onChange={(e) => onChange(withBirthMonth(value, e.target.value))} />
            <button type="button" tabIndex={-1} className="btn btn-sm" onClick={() => set({ birthMonth: null, birthMonthIsLeap: false })}>吉</button>
          </div>
          <label className="row small" style={{ gap: 6, minHeight: 36 }}><input type="checkbox" checked={!!value.birthMonthIsLeap} disabled={!value.birthMonth} onChange={(e) => set({ birthMonthIsLeap: e.target.checked })} style={{ width: 18, height: 18 }} />閏月</label>
        </div>
        <div className="fld"><label className="lbl" htmlFor={id('dy')}>日</label>
          <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
            <input id={id('dy')} className="inp" type="number" min={1} max={30} value={value.birthDay ?? ''} onChange={(e) => set({ birthDay: e.target.value ? Number(e.target.value) : null })} />
            <button type="button" tabIndex={-1} className="btn btn-sm" onClick={() => set({ birthDay: null })}>吉</button>
          </div>
        </div>
      </div>
      <HourField id={id('hr')} value={value.birthHourBranch} nextFieldId={id('region')} onChange={(b) => set({ birthHourBranch: b })} />
    </div>
  )
}
