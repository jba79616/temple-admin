import { useCallback, useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { getCoreRowModel, type ColumnDef } from '@tanstack/react-table'
import { PencilIcon, PlusIcon } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { lightTypes as api } from '@/api'
import type { LightType } from '@/api/types'
import { DataTable, useDataTable } from '@/components/DataTable'
import { MobileItem } from '@/components/MobileList'
import { ErrorAlert, Page } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { useAuth } from '@/lib/auth'
import { LIGHT_CATEGORY } from '@/lib/labels'
import { EMPTY_LIGHT_TYPE_FORM, lightTypeFormErrors, toLightTypeForm, toLightTypeInput, type LightTypeForm } from '@/lib/lightTypes'
import { money } from '@/lib/roc'

/** 價格、排序的格式檢查沿用 lib/lightTypes（與後端一致），名稱與縮寫必填。 */
const schema = z.object({
  category: z.enum(['GENERAL', 'BAGUA']),
  name: z.string().trim().min(1, '名稱必填'),
  shortName: z.string().trim().min(1, '縮寫必填'),
  price: z.string(),
  sortOrder: z.string(),
  taisui: z.boolean(),
  active: z.boolean(),
  legacyCode: z.string().nullable(),
}).superRefine((f, ctx) => {
  const errors = lightTypeFormErrors(f)
  if (errors.price) ctx.addIssue({ code: 'custom', path: ['price'], message: errors.price })
  if (errors.sortOrder) ctx.addIssue({ code: 'custom', path: ['sortOrder'], message: errors.sortOrder })
})

function LightTypeDialog({ initial, isNew, error, onClose, onSaved }: { initial: LightTypeForm; isNew: boolean; error: string; onClose: () => void; onSaved: (form: LightTypeForm) => Promise<void> }) {
  const { register, control, handleSubmit, formState: { errors, isSubmitting } } = useForm<LightTypeForm>({ resolver: zodResolver(schema), defaultValues: initial, mode: 'onChange' })
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isSubmitting) onClose() }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isNew ? '新增燈種' : `編輯燈種：${initial.name}`}</DialogTitle>
          <DialogDescription>改價只影響之後的單，已安的燈保留當時價格。</DialogDescription>
        </DialogHeader>
        <form id="light-type-form" onSubmit={handleSubmit(onSaved)}>
          <FieldGroup className="grid gap-4 sm:grid-cols-3">
            <Field className="gap-1.5">
              <FieldLabel htmlFor="lt-category">分類</FieldLabel>
              <Controller control={control} name="category" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="lt-category" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="GENERAL">{LIGHT_CATEGORY.GENERAL}</SelectItem><SelectItem value="BAGUA">{LIGHT_CATEGORY.BAGUA}</SelectItem></SelectContent>
                </Select>
              )} />
            </Field>
            <Field className="gap-1.5" data-invalid={!!errors.name || undefined}>
              <FieldLabel htmlFor="lt-name">名稱</FieldLabel>
              <Input id="lt-name" aria-invalid={!!errors.name} {...register('name')} />
              <FieldError className="text-xs" errors={[errors.name]} />
            </Field>
            <Field className="gap-1.5" data-invalid={!!errors.shortName || undefined}>
              <FieldLabel htmlFor="lt-short">縮寫（印在安燈卡）</FieldLabel>
              <Input id="lt-short" aria-invalid={!!errors.shortName} {...register('shortName')} />
              <FieldError className="text-xs" errors={[errors.shortName]} />
            </Field>
            <Field className="gap-1.5" data-invalid={!!errors.price || undefined}>
              <FieldLabel htmlFor="lt-price">價格</FieldLabel>
              <Input id="lt-price" inputMode="numeric" aria-invalid={!!errors.price} {...register('price')} />
              <FieldError className="text-xs" errors={[errors.price]} />
            </Field>
            <Field className="gap-1.5" data-invalid={!!errors.sortOrder || undefined}>
              <FieldLabel htmlFor="lt-sort">排序</FieldLabel>
              <Input id="lt-sort" inputMode="numeric" aria-invalid={!!errors.sortOrder} {...register('sortOrder')} />
              <FieldError className="text-xs" errors={[errors.sortOrder]} />
            </Field>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="lt-legacy">舊系統代碼</FieldLabel>
              <Input id="lt-legacy" {...register('legacyCode', { setValueAs: (v: string) => v || null })} />
            </Field>
          </FieldGroup>
          <div className="mt-4 flex flex-wrap gap-6">
            <Controller control={control} name="taisui" render={({ field }) => (
              <div className="flex items-center gap-2"><Checkbox id="lt-taisui" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} /><Label htmlFor="lt-taisui" className="font-normal">太歲燈（犯太歲提示用，只能一種）</Label></div>
            )} />
            <Controller control={control} name="active" render={({ field }) => (
              <div className="flex items-center gap-2"><Checkbox id="lt-active" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} /><Label htmlFor="lt-active" className="font-normal">啟用</Label></div>
            )} />
          </div>
        </form>
        <ErrorAlert>{error}</ErrorAlert>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" form="light-type-form" disabled={isSubmitting}>{isSubmitting && <Spinner />}{isSubmitting ? '儲存中…' : '儲存'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function LightTypesPage() {
  const { me } = useAuth()
  const isAdmin = me?.role === 'ADMIN'
  const [list, setList] = useState<LightType[] | null>(null)
  const [editing, setEditing] = useState<{ id: number | 'new'; form: LightTypeForm } | null>(null)
  const [error, setError] = useState('')
  // 存檔被後端拒絕時對話框留著（填的內容不丟），訊息顯示在對話框裡
  const [dialogError, setDialogError] = useState('')

  const load = useCallback(async () => setList(await api.list(true)), [])
  useEffect(() => { load().catch((e) => setError(e.message)) }, [load])

  async function save(form: LightTypeForm) {
    const input = toLightTypeInput(form)
    if (!editing || input === null) return
    setDialogError('')
    try {
      if (editing.id === 'new') await api.create(input)
      else await api.update(editing.id, input)
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : '儲存失敗')
      return
    }
    setEditing(null)
    toast.success(`燈種「${input.name}」已儲存`)
    await load().catch((e) => setError(e.message))
  }

  const columns = useMemo<ColumnDef<LightType>[]>(() => [
    { accessorKey: 'sortOrder', header: '排序', meta: { className: 'w-16 text-muted-foreground' } },
    { id: 'category', header: '分類', cell: ({ row }) => LIGHT_CATEGORY[row.original.category] },
    { accessorKey: 'name', header: '名稱', meta: { className: 'font-medium' } },
    { accessorKey: 'shortName', header: '縮寫' },
    { id: 'price', header: '價格', meta: { className: 'text-right' }, cell: ({ row }) => money(row.original.price) },
    { id: 'taisui', header: '太歲燈', cell: ({ row }) => row.original.taisui && <Badge variant="warning">太歲燈</Badge> },
    { id: 'active', header: '狀態', cell: ({ row }) => (row.original.active ? <Badge variant="success">啟用</Badge> : <Badge variant="secondary">停用</Badge>) },
    ...(isAdmin ? [{
      id: 'edit', header: () => <span className="sr-only">編輯</span>, meta: { className: 'w-20 text-right' },
      cell: ({ row }) => <Button type="button" size="sm" variant="ghost" onClick={() => setEditing({ id: row.original.id, form: toLightTypeForm(row.original) })}><PencilIcon />編輯</Button>,
    } satisfies ColumnDef<LightType>] : []),
  ], [isAdmin])

  const data = useMemo(() => list ?? [], [list])
  const table = useDataTable({ data, columns, getRowId: (t) => String(t.id), getCoreRowModel: getCoreRowModel() })

  return (
    <Page width="narrow" title="燈種與價格" description={isAdmin ? '改價只影響之後的單。太歲燈只能有一種。' : '只有管理員可以修改。'}
      actions={isAdmin && <Button type="button" onClick={() => setEditing({ id: 'new', form: { ...EMPTY_LIGHT_TYPE_FORM, sortOrder: String((list?.length ?? 0) + 1) } })}><PlusIcon />新增燈種</Button>}>
      <ErrorAlert>{error}</ErrorAlert>
      <Card className="py-0"><DataTable table={table} minWidth={640} loading={list === null} empty="沒有燈種"
        renderMobile={({ original: t }) => (
          <MobileItem key={t.id} title={t.name} right={money(t.price)}
            meta={[LIGHT_CATEGORY[t.category], `縮寫 ${t.shortName}`, `排序 ${t.sortOrder}`, t.taisui && <Badge key="ts" variant="warning">太歲燈</Badge>,
              t.active ? <Badge key="a" variant="success">啟用</Badge> : <Badge key="a" variant="secondary">停用</Badge>]}>
            {isAdmin && <Button type="button" size="sm" variant="outline" className="mt-1" onClick={() => setEditing({ id: t.id, form: toLightTypeForm(t) })}><PencilIcon />編輯</Button>}
          </MobileItem>
        )} /></Card>
      {editing && <LightTypeDialog initial={editing.form} isNew={editing.id === 'new'} error={dialogError} onClose={() => { setEditing(null); setDialogError('') }} onSaved={save} />}
    </Page>
  )
}
