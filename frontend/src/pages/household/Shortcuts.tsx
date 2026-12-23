import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { returnFocusHandlers, shiftDigit, shortcutBlocked } from '@/lib/shortcuts'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Kbd, KbdGroup } from '@/components/ui/kbd'

interface Handlers {
  /** Shift+1…3：第 n 欄（畫面左到右）的「全戶安這種燈」 */
  onFill: (column: number) => void
  /** S：套用犯太歲建議 */
  onSuggest: () => void
  /** R：照去年 */
  onRenew: () => void
  /** ?：快捷鍵一覽 */
  onHelp: () => void
}

/**
 * 安燈頁整頁的單鍵快捷鍵（Shift+數字、S、R、?；列內的 1、2、3、B、N、. 在燈矩陣裡處理）。
 * 輸入框、對話框、選單、彈出框裡或中文組字中不觸發，見 shortcutBlocked。
 */
export function useHouseholdShortcuts(handlers: Handlers) {
  const latest = useRef(handlers)
  latest.current = handlers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || shortcutBlocked(e)) return
      const column = shiftDigit(e)
      if (column !== null) {
        e.preventDefault()
        latest.current.onFill(column)
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        latest.current.onSuggest()
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        latest.current.onRenew()
      } else if (e.key === '?') {
        e.preventDefault()
        latest.current.onHelp()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
}

const keys = (...k: string[]) => <KbdGroup>{k.map((x, i) => <Fragment key={i}>{i > 0 && <span className="text-xs text-muted-foreground">+</span>}<Kbd>{x}</Kbd></Fragment>)}</KbdGroup>
const or = (...k: ReactNode[]) => <span className="inline-flex flex-wrap items-center gap-1">{k.map((x, i) => <Fragment key={i}>{i > 0 && <span className="text-xs text-muted-foreground">或</span>}{x}</Fragment>)}</span>

const sections = (lamps: string[]): { title: string; rows: [ReactNode, string][] }[] => [
  {
    title: '找戶與存檔',
    rows: [
      [keys('/'), '跳到找戶框；打姓名、地址或電話，↓ 選、Enter 開戶頁（焦點落在第一位成員）'],
      [keys('Ctrl', 'Enter'), '打開收款確認框（Mac 用 ⌘+Enter）'],
      [or(keys('Enter'), keys('Ctrl', 'Enter')), '在確認框裡：確認收款；存好後游標在「下一戶」搜尋框'],
    ],
  },
  {
    title: '在成員那一列',
    rows: [
      [or(...lamps.map((_, i) => keys(String(i + 1)))), `切換這位成員的${lamps.join('、')}（照欄位左到右）`],
      [or(keys('↑'), keys('↓')), '換成員，停在同一欄'],
      [or(keys('←'), keys('→')), '在這一列的燈格間移動'],
      [keys('Space'), '切換目前的燈格'],
      [keys('B'), '打開這位成員的八卦斗選單：打字篩選、Enter 勾選、Esc 關閉'],
      [keys('N'), '到這位成員的八卦斗編號格：打 6 12（空格、逗號、頓號分開），Enter 套用並到下一位；只加不減'],
      [or(keys('.'), keys('Shift', 'F10')), '打開「⋯」成員動作選單（改生辰資料、設為戶長）'],
    ],
  },
  {
    title: '全戶',
    rows: [
      [or(...lamps.map((_, i) => keys('Shift', String(i + 1)))), '全戶安這種燈（欄頭的「全戶」按鈕）；再按一次取消剛剛新勾的'],
      [keys('S'), '套用犯太歲建議（犯太歲、還沒安太歲燈的都勾上）；再按一次取消'],
      [keys('R'), '照去年：去年這戶每個人的燈帶成本次新增（太歲改看今年犯太歲，八卦斗沒有斗型的標「去年有斗」等你選）；再按一次取消'],
      [keys('?'), '打開這張快捷鍵一覽'],
    ],
  },
]

/** 快捷鍵一覽（按 ? 或安燈表角落的按鈕打開）。 */
export function ShortcutHelpDialog({ open, onOpenChange, lamps }: { open: boolean; onOpenChange: (open: boolean) => void; lamps: string[] }) {
  const [focus] = useState(returnFocusHandlers)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" onOpenAutoFocus={focus.remember} onCloseAutoFocus={focus.onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>鍵盤快捷鍵</DialogTitle>
          <DialogDescription>整個櫃台流程不碰滑鼠也能做完。在輸入框裡、對話框或選單開著、中文組字中，單鍵快捷鍵不會觸發。</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto">
          {sections(lamps).map((s) => (
            <section key={s.title} className="flex flex-col gap-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">{s.title}</h3>
              <dl className="grid grid-cols-[11.5rem_1fr] gap-x-4 gap-y-1.5 text-sm">
                {s.rows.map(([k, label], i) => (
                  <Fragment key={i}><dt className="flex items-center">{k}</dt><dd className="text-muted-foreground">{label}</dd></Fragment>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
