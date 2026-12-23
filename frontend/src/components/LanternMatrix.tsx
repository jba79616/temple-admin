import { Fragment, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cva } from 'class-variance-authority'
import { MoreHorizontalIcon } from 'lucide-react'
import type { LightType, MemberView } from '@/api/types'
import { baguaNo, baguaNumber } from '@/lib/baguaNumbers'
import { cellKey, statusOf, type CellStatus, type Cells } from '@/lib/cells'
import { genderLabel } from '@/lib/labels'
import { money } from '@/lib/roc'
import { plainDigit, shortcutBlocked } from '@/lib/shortcuts'
import { cn } from '@/lib/utils'
import BaguaNumberInput from '@/components/BaguaNumberInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

interface Props {
  members: MemberView[]
  lightTypes: LightType[]
  cells: Cells
  onToggle: (memberId: number, lightTypeId: number) => void
  showPrice: boolean
  /** 每位成員下面直接展開八卦轉運斗的子項；沒開時用每列的「八卦斗」按鈕（或 B 鍵）挑 */
  showBagua: boolean
  showGeneral?: boolean
  /** 每列最右邊「⋯」選單的項目（DropdownMenuItem），沒給就沒有這一欄 */
  memberMenu?: (member: MemberView) => ReactNode
  footer?: ReactNode
  /** 有給才在三種燈的欄頭各放一顆「全戶安這種燈」 */
  fillAll?: FillAll
  /** 因「套用建議」勾上的格子，小字標「建議」 */
  suggested?: (key: string) => boolean
  /** 要人特別看的格子（掃描判讀不確定）：黃框，小字標原因 */
  flagged?: (key: string) => string | undefined
  /** 因「照去年」勾上的格子，小字標「去年」 */
  renewed?: (key: string) => boolean
  /** 照去年時去年有安斗、但沒有斗型（舊資料）的成員：八卦斗格標「去年有斗」，等櫃台選 */
  baguaToPick?: (memberId: number) => boolean
}

export interface FillAll {
  /** 這顆按鈕目前有新勾的格子（再按一次會取消） */
  isOn: (lightTypeId: number) => boolean
  /** 按下去會新勾幾位 */
  count: (lightTypeId: number) => number
  onToggle: (lightTypeId: number) => void
}

/** 燈格按鈕：狀態只用顏色表示（已安藍、本次新增綠、本次取消紅框劃線、犯太歲建議黃虛線），有提示時下面一行很小的字放「建議」或價格。 */
export const chipVariants = cva(
  'relative inline-flex scroll-mt-36 scroll-mb-24 flex-col items-center justify-center gap-px rounded-md border text-center leading-none font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-45',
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
        md: 'h-8 w-16 px-1 text-[13px] max-md:w-12',
        xs: 'h-7 min-w-14 px-1.5 text-xs',
      },
    },
    defaultVariants: { status: 'none', size: 'md' },
  },
)

const STATUS_TITLE: Record<CellStatus, string> = { none: '未安', existing: '已安', add: '本次新增', remove: '本次取消' }
const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
const CHIP = 'button[data-chip]'
const BAGUA_NUMBER = 'input[data-bagua-number]'
const lit = (st: CellStatus) => st === 'existing' || st === 'add'

/** 左右在同一列的格子間移動，上下換列、停在同一欄（那一列沒那欄就落到第一格）。 */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  const chip = e.target as HTMLElement
  if (!chip.matches(CHIP)) return
  const row = chip.closest('[data-matrix-row]')
  if (!row) return
  let next: Element | null | undefined
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const chips = Array.from(row.querySelectorAll(`${CHIP}:not([disabled]), ${BAGUA_NUMBER}`))
    next = chips[chips.indexOf(chip) + (e.key === 'ArrowRight' ? 1 : -1)]
  } else {
    const step = e.key === 'ArrowDown' ? 1 : -1
    const rows = Array.from(e.currentTarget.querySelectorAll('[data-matrix-row]'))
    for (let i = rows.indexOf(row) + step; i >= 0 && i < rows.length && !next; i += step) {
      next = rows[i].querySelector(`${CHIP}[data-col="${chip.dataset.col}"]:not([disabled])`) ?? rows[i].querySelector(`${CHIP}:not([disabled])`)
    }
  }
  if (next instanceof HTMLElement) {
    e.preventDefault()
    next.focus()
  }
}

/** 從某位成員的八卦斗編號格換到上／下一位的；最後一位按 Enter 就回到他的「八卦」格。 */
function moveNumber(root: HTMLElement | null, memberId: number, step: 1 | -1, by: 'enter' | 'arrow') {
  const rows = Array.from(root?.querySelectorAll<HTMLElement>('[data-member-row]') ?? [])
  const at = rows.findIndex((r) => r.dataset.memberId === String(memberId))
  const next = rows[at + step]?.querySelector<HTMLElement>(BAGUA_NUMBER)
  if (next) next.focus()
  else if (by === 'enter') focusBagua(root, memberId)
}

const focusBagua = (root: HTMLElement | null, memberId: number) =>
  root?.querySelector<HTMLElement>(`[data-member-row][data-member-id="${memberId}"] ${CHIP}[data-col="bagua"]`)?.focus()

/** 生辰縮寫：辛亥年3月10日午時；全空時「生辰待補」。 */
export function birthShort(m: Pick<MemberView, 'birthGanzhi' | 'birthMonth' | 'birthMonthIsLeap' | 'birthDay' | 'birthHourBranch'>): string {
  if (!m.birthGanzhi && m.birthMonth == null && m.birthDay == null && !m.birthHourBranch) return '生辰待補'
  const month = m.birthMonth == null ? '吉' : `${m.birthMonthIsLeap ? '閏' : ''}${m.birthMonth}`
  return `${m.birthGanzhi ?? '吉'}年${month}月${m.birthDay ?? '吉'}日${m.birthHourBranch ?? '吉'}時`
}

function Chip({ status, size = 'md', col, label, sub, title, pressed, disabled, flag, onClick, children, ...rest }: {
  status: CellStatus | 'hint'; size?: 'md' | 'xs'; col: number | string; label: string; sub?: string; title: string; pressed?: boolean; disabled?: boolean
  flag?: boolean; tabIndex?: number; onClick?: () => void; children: ReactNode
}) {
  return (
    <button type="button" data-chip="" data-col={col} data-status={status} data-flag={flag ? '' : undefined}
      className={cn(chipVariants({ status, size }), flag && 'ring-3 ring-warning ring-offset-1')}
      aria-pressed={pressed} aria-label={label} title={title} disabled={disabled} onClick={onClick} {...rest}>
      <span>{children}</span>
      {sub && <span className="text-[10px] leading-none font-normal opacity-90">{sub}</span>}
    </button>
  )
}

const CELL = 'px-1 py-0.5 text-center'

export default function LanternMatrix({ members, lightTypes, cells, onToggle, showPrice, showBagua, showGeneral = true, memberMenu, footer, fillAll, suggested, renewed, baguaToPick, flagged }: Props) {
  const [baguaFor, setBaguaFor] = useState<number | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const numberFirst = useRef(false)
  const [menuFor, setMenuFor] = useState<number | null>(null)
  const status = (m: MemberView, t: LightType): CellStatus => statusOf(cells, m.id, t.id)
  const general = showGeneral ? lightTypes.filter((t) => t.category === 'GENERAL') : []
  const bagua = lightTypes.filter((t) => t.category === 'BAGUA')
  const title = (t: LightType, st: CellStatus) => (t.active ? STATUS_TITLE[st] : `${STATUS_TITLE[st]}（燈種已停用，不能新安）`)
  const hasNumbers = bagua.some((t) => baguaNumber(t) !== null)
  const priceOf = (t: LightType) => (showPrice ? money(t.price) : '')
  const locked = (t: LightType, st: CellStatus) => st === 'none' && !t.active
  const columns = 2 + general.length + (bagua.length > 0 ? 1 : 0) + (memberMenu ? 1 : 0)

  function focusNumberOnOpen(e: Event) {
    if (!numberFirst.current) return
    numberFirst.current = false
    e.preventDefault()
    ;(e.target as HTMLElement).querySelector<HTMLElement>(BAGUA_NUMBER)?.focus()
  }

  /** 列內快捷鍵：1、2、3 切換畫面上左到右的燈，B 開八卦斗，N 到八卦斗編號格，. 或 Shift+F10 開⋯選單。 */
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement
    if (!e.currentTarget.contains(target)) return // 從彈出框（portal）冒上來的
    if (ARROWS.includes(e.key)) { if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) moveFocus(e); return }
    if (shortcutBlocked(e.nativeEvent)) return
    const row = target.closest<HTMLElement>('[data-member-row]')
    if (!row) return
    const member = members.find((m) => m.id === Number(row.dataset.memberId))
    if (!member) return
    const digit = plainDigit(e)
    if (digit !== null) {
      const t = general[digit - 1]
      if (!t) return
      e.preventDefault()
      if (locked(t, status(member, t))) return
      onToggle(member.id, t.id)
      row.querySelector<HTMLElement>(`${CHIP}[data-col="${t.id}"]`)?.focus()
    } else if ((e.key === 'b' || e.key === 'B') && bagua.length > 0) {
      e.preventDefault()
      setBaguaFor(member.id)
    } else if ((e.key === 'n' || e.key === 'N') && hasNumbers) {
      e.preventDefault()
      const box = row.querySelector<HTMLElement>(BAGUA_NUMBER)
      box?.focus()
      if (document.activeElement === box) return
      // 矩陣太窄、列上的編號格收起來時，改開選單、焦點放在裡面那一格
      numberFirst.current = true
      setBaguaFor(member.id)
    } else if (memberMenu && (e.key === '.' || e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) {
      e.preventDefault()
      setMenuFor(member.id)
    }
  }

  return (
    <div ref={root} onKeyDown={onKeyDown} data-lantern-matrix="" className="@container">
      <table className="w-full caption-bottom text-sm">
        <TableHeader className="[&_th]:sticky [&_th]:top-14 [&_th]:z-10 [&_th]:bg-card [&_th]:shadow-[inset_0_-1px_0_var(--border)]">
          <TableRow data-matrix-row="" data-fill-row="" className="hover:bg-transparent">
            <TableHead className="h-auto py-1.5 pl-3 text-xs">成員（{members.length} 人）</TableHead>
            <TableHead className="h-auto py-1.5 text-xs font-normal text-muted-foreground max-md:hidden">生辰</TableHead>
            {general.map((t, i) => {
              const canFill = fillAll && t.active && members.length > 0
              const on = canFill ? fillAll.isOn(t.id) : false
              const count = canFill ? fillAll.count(t.id) : 0
              return (
                <TableHead key={t.id} className="h-auto w-px px-1 py-1.5 text-center">
                  <div className="flex flex-col items-center gap-1">
                    <span className="flex items-center gap-1 text-xs">{t.name}<Kbd className="h-4 min-w-4 text-[10px] max-md:hidden">{i + 1}</Kbd></span>
                    {canFill && (
                      <Chip status={on ? 'add' : 'none'} col={t.id} pressed={on} label={`全戶安${t.name}`} disabled={!on && count === 0}
                        title={on ? `再按一次取消剛剛用這顆按鈕勾的（Shift+${i + 1}）` : count === 0 ? '全戶都已經安了' : `全戶安${t.name}：幫還沒安的 ${count} 位勾上（Shift+${i + 1}）`}
                        sub={on ? '再按取消' : count === 0 ? '都已安' : `＋${count} 人`} onClick={() => fillAll.onToggle(t.id)}>
                        全戶
                      </Chip>
                    )}
                  </div>
                </TableHead>
              )
            })}
            {bagua.length > 0 && (
              <TableHead className="h-auto w-px px-1 py-1.5 text-center text-xs">
                <span className="flex items-center justify-center gap-1">八卦斗<Kbd className="h-4 min-w-4 text-[10px] max-md:hidden">B</Kbd>
                  {hasNumbers && <span className="ml-1 flex items-center gap-1 @max-[40rem]:hidden">編號<Kbd className="h-4 min-w-4 text-[10px]">N</Kbd></span>}
                </span>
              </TableHead>
            )}
            {memberMenu && <TableHead className="h-auto w-px px-1 py-1.5"><span className="sr-only">成員動作</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((m) => {
            const picked = bagua.filter((t) => lit(status(m, t)))
            const baguaAdds = bagua.filter((t) => status(m, t) === 'add').length
            const baguaRemoves = bagua.filter((t) => status(m, t) === 'remove').length
            const baguaStatus: CellStatus = baguaAdds ? 'add' : baguaRemoves ? 'remove' : picked.length ? 'existing' : 'none'
            const toPick = baguaStatus === 'none' && !!baguaToPick?.(m.id)
            const baguaRenewed = baguaAdds > 0 && bagua.every((t) => status(m, t) !== 'add' || !!renewed?.(cellKey(m.id, t.id)))
            return (
              <Fragment key={m.id}>
                <TableRow data-matrix-row="" data-member-row="" data-member-id={m.id} data-taisui={m.taisui ? '' : undefined}
                  className={cn('focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary', m.taisui && 'bg-warning-soft/45 hover:bg-warning-soft/70')}>
                  <TableCell className="py-0.5 pr-1 pl-3 whitespace-normal">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-semibold">{m.name}</span>
                      {m.head && <Badge variant="secondary" className="h-4 px-1 text-[10px]">戶長</Badge>}
                      {m.taisui && <Badge variant="warning" className="h-4 px-1 text-[10px]">{m.taisui}</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="py-0.5 text-xs whitespace-normal text-muted-foreground max-md:hidden">
                    <span className="whitespace-nowrap">{genderLabel(m.gender)} · {m.zodiac ?? '—'} ·</span> <span className="whitespace-nowrap">{birthShort(m)}</span>
                  </TableCell>
                  {general.map((t) => {
                    const st = status(m, t)
                    const hint = st === 'none' && t.taisui && !!m.taisui
                    const bySuggestion = st === 'add' && !!suggested?.(cellKey(m.id, t.id))
                    const byRenew = st === 'add' && !bySuggestion && !!renewed?.(cellKey(m.id, t.id))
                    const flag = flagged?.(cellKey(m.id, t.id))
                    return (
                      <TableCell key={t.id} className={CELL}>
                        <Chip status={hint ? 'hint' : st} col={t.id} pressed={lit(st)} label={`${m.name} ${t.name}`} flag={!!flag}
                          title={`${t.name}：${title(t, st)}${flag ? `（掃描判讀不確定：${flag}）` : hint ? '（犯太歲，建議安）' : bySuggestion ? '（依建議勾的）' : byRenew ? '（照去年帶的）' : ''}${t.active ? `，${money(t.price)}` : ''}`}
                          disabled={locked(t, st)} sub={[flag ? '不確定' : hint || bySuggestion ? '建議' : byRenew ? '去年' : '', priceOf(t)].filter(Boolean).join(' ')}
                          onClick={() => onToggle(m.id, t.id)}>
                          {t.shortName || t.name}
                        </Chip>
                      </TableCell>
                    )
                  })}
                  {bagua.length > 0 && (
                    <TableCell className={CELL}>
                      <div className="flex items-center justify-center gap-1">
                        <Popover open={baguaFor === m.id} onOpenChange={(open) => setBaguaFor(open ? m.id : null)}>
                          <PopoverTrigger asChild>
                            <Chip status={toPick ? 'hint' : baguaStatus} col="bagua" tabIndex={hasNumbers ? -1 : undefined} label={`${m.name} 八卦斗`}
                              title={picked.length ? `八卦轉運斗：${picked.map((t) => `${baguaNo(t)} ${t.name}`.trim()).join('、')}${baguaRenewed ? '（照去年帶的）' : ''}（B）`
                                : toPick ? '去年有安八卦斗，舊資料沒有斗型：看單子選斗型（B）' : '選八卦轉運斗（B）'}
                              sub={toPick ? '去年有斗' : baguaRenewed ? '去年' : undefined}>
                              {picked.length ? `${picked.length} 型` : '八卦'}
                            </Chip>
                          </PopoverTrigger>
                          <PopoverContent align="end" className="w-64 gap-0 p-0" onOpenAutoFocus={focusNumberOnOpen}>
                            <BaguaPicker member={m} bagua={bagua} status={(t) => status(m, t)} showPrice={showPrice} onToggle={(t) => onToggle(m.id, t.id)} />
                            {hasNumbers && (
                              <div className="border-t p-2">
                                <BaguaNumberInput preview="inline" memberName={m.name} bagua={bagua} status={(t) => status(m, t)} onToggle={(t) => onToggle(m.id, t.id)}
                                  onMove={(_, by) => { if (by === 'enter') setBaguaFor(null) }} />
                              </div>
                            )}
                          </PopoverContent>
                        </Popover>
                        {/* Tab 停在編號格，不停「八卦」按鈕（用 B、方向鍵或滑鼠），所以每列的 Tab 次數跟以前一樣；矩陣太窄（手機、小視窗）放不下時用選單裡那一格 */}
                        {hasNumbers && (
                          <BaguaNumberInput className="h-8 w-20 bg-background px-1.5 text-[13px] md:text-[13px] @max-[42rem]:w-16 @max-[40rem]:hidden" memberName={m.name} bagua={bagua}
                            status={(t) => status(m, t)} onToggle={(t) => onToggle(m.id, t.id)}
                            onMove={(step, by) => moveNumber(root.current, m.id, step, by)} onLeave={() => focusBagua(root.current, m.id)} />
                        )}
                      </div>
                    </TableCell>
                  )}
                  {memberMenu && (
                    <TableCell className="px-1 py-0.5 pr-2 text-right">
                      <DropdownMenu open={menuFor === m.id} onOpenChange={(open) => setMenuFor(open ? m.id : null)}>
                        <DropdownMenuTrigger asChild>
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`${m.name} 的成員動作`} title="成員動作（.）"><MoreHorizontalIcon /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuLabel className="text-xs text-muted-foreground">{m.name}</DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          {memberMenu(m)}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  )}
                </TableRow>
                {showBagua && bagua.length > 0 && (
                  <TableRow data-matrix-row="" data-bagua-row="" data-member-id={m.id}
                    className={cn('hover:bg-transparent focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary', m.taisui && 'bg-warning-soft/45')}>
                    <TableCell colSpan={columns} className="px-3 pt-0 pb-2 whitespace-normal">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="mr-1 text-xs text-muted-foreground">{m.name} 八卦斗{picked.length ? `（已選 ${picked.length} 型）` : toPick ? '（去年有斗，斗型待選）' : showPrice ? `（每型 ${money(bagua[0].price)}）` : ''}</span>
                        {bagua.map((t) => {
                          const st = status(m, t)
                          return (
                            <Chip key={t.id} size="xs" status={st} col={t.id} pressed={lit(st)} label={`${m.name} ${t.name}`} title={title(t, st)}
                              disabled={locked(t, st)} sub={priceOf(t)} onClick={() => onToggle(m.id, t.id)}>
                              {baguaNo(t)} {t.name}
                            </Chip>
                          )
                        })}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            )
          })}
        </TableBody>
      </table>
      {footer}
    </div>
  )
}

/** 八卦斗彈出選單：打字篩選、上下選、Enter 勾選或取消（可連選），Esc 關掉回到該列。 */
function BaguaPicker({ member, bagua, status, showPrice, onToggle }: {
  member: MemberView; bagua: LightType[]; status: (t: LightType) => CellStatus; showPrice: boolean; onToggle: (t: LightType) => void
}) {
  return (
    <Command loop>
      <CommandInput placeholder="篩選八卦斗，例如：財、06" aria-label={`篩選 ${member.name} 的八卦斗`} />
      <CommandList label={`${member.name} 的八卦轉運斗`}>
        <CommandEmpty>沒有符合的八卦斗</CommandEmpty>
        <CommandGroup heading={`${member.name} 的八卦轉運斗${showPrice && bagua[0] ? `（每型 ${money(bagua[0].price)}）` : ''}`}>
          {bagua.map((t) => {
            const st = status(t)
            return (
              <CommandItem key={t.id} value={t.name} keywords={[t.shortName, baguaNo(t)]} disabled={st === 'none' && !t.active}
                data-checked={lit(st)} data-status={st} onSelect={() => onToggle(t)}>
                {baguaNo(t) && <span className="text-xs text-muted-foreground tabular-nums">{baguaNo(t)}</span>}
                <span className={cn('flex-1', st === 'remove' && 'text-destructive line-through')}>{t.name}</span>
                {st !== 'none' && (
                  <span className={cn('text-xs', st === 'add' ? 'text-success-foreground' : st === 'remove' ? 'text-destructive' : 'text-primary')}>{STATUS_TITLE[st]}</span>
                )}
              </CommandItem>
            )
          })}
        </CommandGroup>
      </CommandList>
      <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">Enter 勾選／取消，可連選；Esc 關閉</p>
    </Command>
  )
}
