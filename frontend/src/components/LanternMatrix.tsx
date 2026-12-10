import type { KeyboardEvent, ReactNode } from 'react'
import { cva } from 'class-variance-authority'
import type { LightType, MemberView } from '@/api/types'
import { statusOf, type CellStatus, type Cells } from '@/lib/cells'
import { genderLabel } from '@/lib/labels'
import { money } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'

interface Props {
  members: MemberView[]
  lightTypes: LightType[]
  cells: Cells
  onToggle: (memberId: number, lightTypeId: number) => void
  showPrice: boolean
  showBagua: boolean
  showGeneral?: boolean
  renderActions?: (member: MemberView) => ReactNode
  footer?: ReactNode
  /** 有給才在最上面多一列「全戶安這種燈」（光明、太歲、文昌各一顆） */
  fillAll?: FillAll
}

export interface FillAll {
  /** 這顆按鈕目前有新勾的格子（再按一次會取消） */
  isOn: (lightTypeId: number) => boolean
  /** 按下去會新勾幾位 */
  count: (lightTypeId: number) => number
  onToggle: (lightTypeId: number) => void
}

/** 燈種按鈕：狀態只用顏色表示（已安藍、本次新增綠、本次取消紅框劃線、犯太歲建議黃虛線），下面一行小字放價格或「建議」。 */
export const chipVariants = cva(
  'relative inline-flex items-center justify-center rounded-md border text-center leading-tight font-semibold transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-45',
  {
    variants: {
      status: {
        none: 'border-input bg-background text-foreground hover:bg-muted',
        hint: 'border-dashed border-warning bg-warning-soft text-warning-foreground hover:bg-warning-soft/70',
        existing: 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
        add: 'border-success bg-success text-white hover:bg-success/90',
        remove: 'border-destructive bg-destructive-soft text-destructive line-through hover:bg-destructive/15',
      },
      size: {
        lg: 'h-14 min-w-24 px-3 pb-3 text-[15px] max-md:min-w-0 max-md:flex-1',
        sm: 'h-11 px-1 pb-2.5 text-[13px]',
      },
    },
    defaultVariants: { status: 'none', size: 'sm' },
  },
)

const STATUS_TITLE: Record<CellStatus, string> = { none: '未安', existing: '已安', add: '本次新增', remove: '本次取消' }
const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
const CHIP = 'button[data-chip]'

/** 左右在同一位成員的燈種間移動，上下換成員、停在同一個燈種（該成員沒那顆就落到第一顆）。 */
function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
  const chip = e.target as HTMLElement
  if (!ARROWS.includes(e.key) || !chip.matches(CHIP)) return
  const row = chip.closest('[data-matrix-row]')
  if (!row) return
  let next: Element | null | undefined
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const chips = Array.from(row.querySelectorAll(`${CHIP}:not([disabled])`))
    next = chips[chips.indexOf(chip) + (e.key === 'ArrowRight' ? 1 : -1)]
  } else {
    const step = e.key === 'ArrowDown' ? 1 : -1
    const rows = Array.from(e.currentTarget.querySelectorAll(':scope > [data-matrix-row]'))
    for (let i = rows.indexOf(row) + step; i >= 0 && i < rows.length && !next; i += step) {
      next = rows[i].querySelector(`${CHIP}[data-col="${chip.dataset.col}"]:not([disabled])`) ?? rows[i].querySelector(`${CHIP}:not([disabled])`)
    }
  }
  if (next instanceof HTMLElement) {
    e.preventDefault()
    next.focus()
  }
}

function Chip({ status, size, col, label, sub, title, pressed, disabled, onClick, children }: {
  status: CellStatus | 'hint'; size: 'lg' | 'sm'; col: number; label: string; sub?: string; title: string; pressed: boolean; disabled?: boolean
  onClick: () => void; children: ReactNode
}) {
  return (
    <button type="button" data-chip="" data-col={col} data-status={status} className={chipVariants({ status, size })}
      aria-pressed={pressed} aria-label={label} title={title} disabled={disabled} onClick={onClick}>
      <span>{children}</span>
      <span className={cn('absolute inset-x-0 font-normal opacity-90', size === 'lg' ? 'bottom-1 text-[11px]' : 'bottom-0.5 text-[10px]')}>{sub}</span>
    </button>
  )
}

const ROW = 'border-t first:border-t-0'
const LINE = 'flex flex-wrap items-stretch'
const NAME = 'flex min-w-0 flex-1 basis-40 flex-col justify-center gap-0.5 px-3 py-2.5 max-md:basis-0'
const LIGHTS = 'flex flex-none flex-wrap items-center gap-2 px-3 py-2 max-md:order-2 max-md:basis-full max-md:flex-nowrap max-md:pt-0 max-md:pb-2.5'
const ACTIONS = 'flex flex-none flex-wrap items-center gap-1.5 px-3 py-2 max-md:px-2'

export default function LanternMatrix({ members, lightTypes, cells, onToggle, showPrice, showBagua, showGeneral = true, renderActions, footer, fillAll }: Props) {
  const status = (m: MemberView, t: LightType): CellStatus => statusOf(cells, m.id, t.id)
  const general = lightTypes.filter((t) => t.category === 'GENERAL')
  const bagua = lightTypes.filter((t) => t.category === 'BAGUA')
  const title = (t: LightType, st: CellStatus) => (t.active ? STATUS_TITLE[st] : `${STATUS_TITLE[st]}（燈種已停用，不能新安）`)
  const priceOf = (t: LightType) => (showPrice ? money(t.price) : '')

  return (
    <div onKeyDown={moveFocus}>
      {fillAll && showGeneral && members.length > 0 && (
        <div data-matrix-row="" data-fill-row="" className={cn(ROW, 'bg-muted/40')}>
          <div className={LINE}>
            <div className={NAME}>
              <span className="font-semibold">全戶（{members.length} 人）</span>
              <span className="text-xs text-muted-foreground">一按全戶都安這種燈，已安的不重複收費；再按一次取消剛剛勾的</span>
            </div>
            <div className={LIGHTS}>
              {general.filter((t) => t.active).map((t) => {
                const on = fillAll.isOn(t.id)
                const count = fillAll.count(t.id)
                return (
                  <Chip key={t.id} size="lg" status={on ? 'add' : 'none'} col={t.id} pressed={on} label={`全戶安${t.name}`} disabled={!on && count === 0}
                    title={on ? '再按一次取消剛剛用這顆按鈕勾的' : count === 0 ? '全戶都已經安了' : `幫還沒安的 ${count} 位勾上`}
                    sub={on ? '再按取消' : count === 0 ? '都已安' : `＋${count} 人`} onClick={() => fillAll.onToggle(t.id)}>
                    全戶{t.name}
                  </Chip>
                )
              })}
            </div>
            {renderActions && <div className={cn(ACTIONS, 'invisible max-md:hidden')} aria-hidden="true">{renderActions(members[0])}</div>}
          </div>
        </div>
      )}
      {members.map((m) => {
        const picked = bagua.filter((t) => ['existing', 'add'].includes(status(m, t))).length
        return (
          <div key={m.id} data-matrix-row="" data-taisui={m.taisui ? '' : undefined} className={cn(ROW, m.taisui && 'bg-warning-soft/45')}>
            <div className={LINE}>
              <div className={NAME}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-base font-semibold">{m.name}</span>
                  {m.head && <Badge variant="secondary">戶長</Badge>}
                  {m.taisui && <Badge variant="warning">{m.taisui}</Badge>}
                </div>
                <div className="text-xs text-muted-foreground">{genderLabel(m.gender)} · {m.zodiac ?? '生辰待補'} · {m.birthText}</div>
              </div>
              {showGeneral && (
                <div className={LIGHTS}>
                  {general.map((t) => {
                    const st = status(m, t)
                    const hint = st === 'none' && t.taisui && !!m.taisui
                    return (
                      <Chip key={t.id} size="lg" status={hint ? 'hint' : st} col={t.id} pressed={st === 'existing' || st === 'add'} label={`${m.name} ${t.name}`}
                        title={title(t, st)} disabled={st === 'none' && !t.active} sub={[hint ? '建議' : '', priceOf(t)].filter(Boolean).join(' ')}
                        onClick={() => onToggle(m.id, t.id)}>
                        {t.name}
                      </Chip>
                    )
                  })}
                </div>
              )}
              {renderActions && <div className={ACTIONS}>{renderActions(m)}</div>}
            </div>
            {showBagua && bagua.length > 0 && (
              <div className="flex flex-wrap items-start gap-2.5 px-3 pb-3">
                <div className="flex-none basis-24 pt-3 text-xs leading-snug text-muted-foreground max-md:basis-full max-md:pt-0">
                  八卦轉運斗<br className="max-md:hidden" />{picked ? ` 已選 ${picked} 型` : showPrice && bagua[0] ? ` 每型 ${money(bagua[0].price)}` : ''}
                </div>
                <div className="grid min-w-0 flex-1 basis-96 grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1.5 max-md:basis-full">
                  {bagua.map((t) => {
                    const st = status(m, t)
                    return (
                      <Chip key={t.id} size="sm" status={st} col={t.id} pressed={st === 'existing' || st === 'add'} label={`${m.name} ${t.name}`}
                        title={title(t, st)} disabled={st === 'none' && !t.active} sub={priceOf(t)} onClick={() => onToggle(m.id, t.id)}>
                        {t.name}
                      </Chip>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )
      })}
      {footer}
    </div>
  )
}
