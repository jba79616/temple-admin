import { Fragment, useState, type ReactNode } from 'react'
import { flexRender, useReactTable, type Row, type TableOptions, type Table as TanTable } from '@tanstack/react-table'
import { ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon, ChevronsRightIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { jumpTarget, pageItems } from '@/lib/pager'
import { DesktopOnly, MobileList } from '@/components/MobileList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    /** 套在這一欄的 th 與 td */
    className?: string
  }
}

/**
 * 所有表格都用這個，不要直接 useReactTable。
 *
 * 分頁、展開都由頁面自己管（state 傳進來），所以關掉 TanStack 的 autoReset：它在 data 換了參考時會用微任務排
 * 一個「重設頁碼／展開」的 setState。頁面若每次 render 都給新陣列（例如 rows.slice()），就變成
 * render → 重設 → render 的無限迴圈；在打字、點擊這類離散事件裡 React 同步處理更新，迴圈不會讓出主執行緒，整頁卡死。
 * data 仍請用 useMemo 或 state 保持同一個參考，表格才不會每次都重算。
 */
export function useDataTable<T>(options: TableOptions<T>): TanTable<T> {
  return useReactTable({ ...options, autoResetAll: false })
}

interface Props<T> {
  table: TanTable<T>
  /** 沒資料時顯示的字；null 代表還在載入 */
  empty: ReactNode
  loading?: boolean
  minWidth?: number
  rowClassName?: (row: Row<T>) => string | undefined
  /** 展開列下面接的內容（例如編輯表單），跨整列 */
  renderDetail?: (row: Row<T>) => ReactNode
  /** 有給的話，手機（768px 以下）改成一筆一張小卡（用 MobileItem），桌面照舊是表格 */
  renderMobile?: (row: Row<T>) => ReactNode
  className?: string
}

/**
 * shadcn 建議的 Data Table：TanStack Table 管欄位、分頁、展開，畫面用 shadcn 的 Table。
 * 欄位寬度、對齊用 column meta 的 className；窄螢幕整張表左右捲動。
 */
export function DataTable<T>({ table, empty, loading, minWidth, rowClassName, renderDetail, renderMobile, className }: Props<T>) {
  const columns = table.getVisibleLeafColumns().length
  const rows = table.getRowModel().rows
  if (renderMobile) {
    return (
      <>
        <DesktopOnly><DataTable table={table} empty={empty} loading={loading} minWidth={minWidth} rowClassName={rowClassName} renderDetail={renderDetail} className={className} /></DesktopOnly>
        <MobileList empty={loading ? '載入中…' : empty}>{rows.map((row) => <Fragment key={row.id}>{renderMobile(row)}</Fragment>)}</MobileList>
      </>
    )
  }
  return (
    <Table className={className} style={minWidth ? { minWidth } : undefined}>
      <TableHeader className="bg-muted/50">
        {table.getHeaderGroups().map((g) => (
          <TableRow key={g.id} className="hover:bg-transparent">
            {g.headers.map((h) => (
              <TableHead key={h.id} className={cn('h-10 text-xs font-medium text-muted-foreground', h.column.columnDef.meta?.className)}>
                {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {loading && rows.length === 0 && Array.from({ length: 5 }, (_, i) => (
          <TableRow key={`s${i}`}><TableCell colSpan={columns}><Skeleton className="h-5 w-full" /></TableCell></TableRow>
        ))}
        {rows.map((row) => (
          <Fragment key={row.id}>
            <TableRow data-state={row.getIsExpanded() ? 'open' : undefined} data-depth={row.depth || undefined}
              className={cn(row.depth > 0 && 'bg-muted/30', rowClassName?.(row))}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} className={cn('py-2.5', cell.column.columnDef.meta?.className)}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
            {renderDetail && row.getIsExpanded() && (
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableCell colSpan={columns} className="p-3 whitespace-normal">{renderDetail(row)}</TableCell>
              </TableRow>
            )}
          </Fragment>
        ))}
        {!loading && rows.length === 0 && (
          <TableRow className="hover:bg-transparent"><TableCell colSpan={columns} className="h-24 text-center text-muted-foreground whitespace-normal">{empty}</TableCell></TableRow>
        )}
      </TableBody>
    </Table>
  )
}

/**
 * 分頁列（shadcn Pagination）：「共 N 筆 · 第 x / 共 y 頁」、第一頁／上一頁／頁碼／下一頁／最後一頁，
 * 以及直接輸入頁碼按 Enter 跳頁（超出範圍夾在 1～y，空白或不是數字不動作）。給 pageSizes 就多一個每頁筆數下拉。
 * page 從 0 起算。
 */
export function Pager({ page, pages, total, onPage, pageSize, pageSizes, onPageSize, className }: {
  page: number; pages: number; total: number; onPage: (page: number) => void
  pageSize?: number; pageSizes?: number[]; onPageSize?: (size: number) => void; className?: string
}) {
  const [jump, setJump] = useState('')
  const last = Math.max(1, pages) - 1
  const go = (p: number) => { if (p !== page && p >= 0 && p <= last) onPage(p) }
  return (
    <div className={cn('flex flex-wrap items-center justify-end gap-2', className)}>
      <span className="mr-auto text-sm text-muted-foreground tabular-nums">共 {total} 筆 · 第 {page + 1} / 共 {Math.max(1, pages)} 頁</span>
      {pageSizes && onPageSize && (
        <Select value={String(pageSize)} onValueChange={(v) => onPageSize(Number(v))}>
          <SelectTrigger size="sm" aria-label="每頁筆數" className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>{pageSizes.map((n) => <SelectItem key={n} value={String(n)}>每頁 {n} 筆</SelectItem>)}</SelectContent>
        </Select>
      )}
      <Pagination aria-label="分頁" className="mx-0 w-auto">
        <PaginationContent className="flex-wrap">
          <PaginationItem>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="第一頁" disabled={page === 0} onClick={() => go(0)}><ChevronsLeftIcon /></Button>
          </PaginationItem>
          <PaginationItem>
            <Button type="button" variant="ghost" size="sm" aria-label="上一頁" disabled={page === 0} onClick={() => go(page - 1)}><ChevronLeftIcon /><span className="max-sm:hidden">上一頁</span></Button>
          </PaginationItem>
          {pageItems(page, pages).map((p, i) => p === 'gap'
            ? <PaginationItem key={`gap${i}`} className="max-sm:hidden"><PaginationEllipsis className="size-8" /></PaginationItem>
            : (
              <PaginationItem key={p} className={p === page ? undefined : 'max-sm:hidden'}>
                <Button type="button" variant={p === page ? 'outline' : 'ghost'} size="sm" className="min-w-8 tabular-nums" aria-label={`第 ${p + 1} 頁`}
                  aria-current={p === page ? 'page' : undefined} onClick={() => go(p)}>{p + 1}</Button>
              </PaginationItem>
            ))}
          <PaginationItem>
            <Button type="button" variant="ghost" size="sm" aria-label="下一頁" disabled={page >= last} onClick={() => go(page + 1)}><span className="max-sm:hidden">下一頁</span><ChevronRightIcon /></Button>
          </PaginationItem>
          <PaginationItem>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="最後一頁" disabled={page >= last} onClick={() => go(last)}><ChevronsRightIcon /></Button>
          </PaginationItem>
        </PaginationContent>
      </Pagination>
      {pages > 1 && (
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
          跳到
          <Input className="h-8 w-16 text-center tabular-nums" inputMode="numeric" aria-label="跳到第幾頁" placeholder={String(page + 1)} value={jump}
            onChange={(e) => setJump(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              e.preventDefault()
              const target = jumpTarget(jump, pages)
              if (target === null) return
              setJump('')
              go(target)
            }} />
          頁
        </label>
      )}
    </div>
  )
}
