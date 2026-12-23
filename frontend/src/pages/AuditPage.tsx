import { useEffect, useMemo, useState } from 'react'
import { getCoreRowModel, type ColumnDef } from '@tanstack/react-table'
import { audit as api } from '@/api'
import type { AuditView } from '@/api/types'
import { DataTable, useDataTable } from '@/components/DataTable'
import { MobileItem } from '@/components/MobileList'
import { ErrorAlert, Page } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { AUDIT_ACTION, TABLE_NAME } from '@/lib/labels'
import { rocDateTime } from '@/lib/roc'

const TABLES = ['members', 'households', 'light_types', 'system_configs', 'mailing_recipients', 'duplicate_dismissals']
const ALL = '_all'

function diff(before: string | null, after: string | null): string {
  try {
    const b = before ? (JSON.parse(before) as Record<string, unknown>) : {}
    const a = after ? (JSON.parse(after) as Record<string, unknown>) : {}
    const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]))
    return keys.filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]))
      .map((k) => `${k}: ${b[k] === undefined ? '—' : String(b[k])} → ${a[k] === undefined ? '—' : String(a[k])}`)
      .join('；')
  } catch {
    return after ?? ''
  }
}

const columns: ColumnDef<AuditView>[] = [
  { id: 'at', header: '時間', meta: { className: 'text-xs' }, cell: ({ row }) => rocDateTime(row.original.changedAt) },
  { id: 'table', header: '表', cell: ({ row }) => TABLE_NAME[row.original.tableName] ?? row.original.tableName },
  { accessorKey: 'rowId', header: 'ID' },
  { id: 'action', header: '動作', cell: ({ row }) => <Badge variant="secondary">{AUDIT_ACTION[row.original.action] ?? row.original.action}</Badge> },
  { id: 'by', header: '使用者', cell: ({ row }) => row.original.changedBy ?? '—' },
  { id: 'diff', header: '變更', meta: { className: 'min-w-80 text-xs whitespace-normal text-muted-foreground' }, cell: ({ row }) => diff(row.original.before, row.original.after) },
]

export default function AuditPage() {
  const [table, setTable] = useState('')
  const [rowId, setRowId] = useState('')
  const [logs, setLogs] = useState<AuditView[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.list(table || undefined, rowId ? Number(rowId) : undefined).then(setLogs).catch((e) => setError(e.message))
  }, [table, rowId])

  const data = useMemo(() => logs ?? [], [logs])
  const t = useDataTable({ data, columns, getRowId: (l) => String(l.id), getCoreRowModel: getCoreRowModel() })

  return (
    <Page width="narrow" title="稽核日誌" description="成員、戶、燈種、設定、帖子名單的修改前後">
      <ErrorAlert>{error}</ErrorAlert>
      <Card size="sm">
        <CardContent className="flex flex-row flex-wrap items-end gap-3">
          <Field className="w-auto gap-1.5">
            <FieldLabel htmlFor="audit-table" className="text-xs text-muted-foreground">表</FieldLabel>
            <Select value={table || ALL} onValueChange={(v) => { const next = v === ALL ? '' : v; setTable(next); if (!next) setRowId('') }}>
              <SelectTrigger id="audit-table" className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>全部</SelectItem>
                {TABLES.map((x) => <SelectItem key={x} value={x}>{TABLE_NAME[x] ?? x}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field className="w-auto gap-1.5">
            <FieldLabel htmlFor="audit-row" className="text-xs text-muted-foreground">對象 ID</FieldLabel>
            <Input id="audit-row" type="number" className="w-32" value={rowId} disabled={!table} placeholder={table ? '' : '先選表'} onChange={(e) => setRowId(e.target.value)} />
          </Field>
        </CardContent>
      </Card>
      <Card className="py-0"><DataTable table={t} minWidth={720} loading={logs === null} empty="沒有紀錄"
        renderMobile={({ original: l }) => (
          <MobileItem key={l.id} title={`${TABLE_NAME[l.tableName] ?? l.tableName} #${l.rowId}`} right={<Badge variant="secondary">{AUDIT_ACTION[l.action] ?? l.action}</Badge>}
            meta={[rocDateTime(l.changedAt), `使用者 ${l.changedBy ?? '—'}`]}>
            {diff(l.before, l.after)}
          </MobileItem>
        )} /></Card>
    </Page>
  )
}
