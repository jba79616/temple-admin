import { useCallback, useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { getCoreRowModel, type ColumnDef } from '@tanstack/react-table'
import { KeyRoundIcon, UserPlusIcon } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { users as api } from '@/api'
import type { Role, UserView } from '@/api/types'
import { DataTable, useDataTable } from '@/components/DataTable'
import { MobileItem } from '@/components/MobileList'
import { ErrorAlert, Page } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { useAuth } from '@/lib/auth'
import { ROLE } from '@/lib/labels'

const newUserSchema = z.object({
  username: z.string().trim().min(1, '帳號必填'),
  displayName: z.string().trim().min(1, '顯示名稱必填'),
  role: z.enum(['STAFF', 'ADMIN']),
  password: z.string().min(6, '密碼至少 6 碼'),
})
type NewUser = z.infer<typeof newUserSchema>
const EMPTY: NewUser = { username: '', password: '', displayName: '', role: 'STAFF' }

function RoleSelect({ id, value, onChange, disabled }: { id?: string; value: Role; onChange: (r: Role) => void; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Role)} disabled={disabled}>
      <SelectTrigger id={id} size="sm" className="w-28"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="STAFF">{ROLE.STAFF}</SelectItem><SelectItem value="ADMIN">{ROLE.ADMIN}</SelectItem></SelectContent>
    </Select>
  )
}

function ResetPasswordDialog({ user, error, onClose, onDone }: { user: UserView; error: string; onClose: () => void; onDone: (password: string) => Promise<void> }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ password: string }>({
    resolver: zodResolver(z.object({ password: z.string().min(6, '密碼至少 6 碼') })), defaultValues: { password: '' },
  })
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>重設 {user.username} 的密碼</DialogTitle><DialogDescription>至少 6 碼，告訴本人後請他登入再自己記住。</DialogDescription></DialogHeader>
        <form id="reset-form" onSubmit={handleSubmit(({ password }) => onDone(password))}>
          <Field data-invalid={!!errors.password || undefined}>
            <FieldLabel htmlFor="new-password">新密碼</FieldLabel>
            <Input id="new-password" type="password" autoComplete="new-password" autoFocus {...register('password')} />
            <FieldError errors={[errors.password]} />
          </Field>
        </form>
        <ErrorAlert>{error}</ErrorAlert>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>取消</Button>
          <Button type="submit" form="reset-form" disabled={isSubmitting}>{isSubmitting && <Spinner />}重設密碼</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function UsersPage() {
  const { me } = useAuth()
  const [list, setList] = useState<UserView[] | null>(null)
  const [error, setError] = useState('')
  const [resetting, setResetting] = useState<UserView | null>(null)
  // 重設密碼失敗的訊息放在對話框裡：頁面上的錯誤橫幅會被對話框的遮罩蓋住
  const [resetError, setResetError] = useState('')
  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting, isValid } } = useForm<NewUser>({ resolver: zodResolver(newUserSchema), defaultValues: EMPTY, mode: 'onChange' })

  const load = useCallback(async () => setList(await api.list()), [])
  useEffect(() => { load().catch((e) => setError(e.message)) }, [load])

  const run = useCallback(async (action: () => Promise<unknown>, ok: string) => {
    setError('')
    try {
      await action()
      toast.success(ok)
      await load()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失敗')
      return false
    }
  }, [load])

  const create = handleSubmit(async (values) => { if (await run(() => api.create(values), `已新增 ${values.username}`)) reset(EMPTY) })

  const actions = useCallback((u: UserView) => (
    <>
      <Button type="button" size="sm" variant="ghost" disabled={u.id === me?.id && u.active} title={u.id === me?.id ? '不能停用自己' : undefined}
        onClick={() => run(() => api.update(u.id, { displayName: u.displayName, role: u.role, active: !u.active }), u.active ? '已停用' : '已啟用')}>{u.active ? '停用' : '啟用'}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => { setResetError(''); setResetting(u) }}><KeyRoundIcon />重設密碼</Button>
    </>
  ), [me?.id, run])

  const changeRole = useCallback((u: UserView, role: Role) => run(() => api.update(u.id, { displayName: u.displayName, role, active: u.active }), '已更新角色'), [run])

  const columns = useMemo<ColumnDef<UserView>[]>(() => [
    { accessorKey: 'username', header: '帳號', meta: { className: 'font-medium' } },
    { accessorKey: 'displayName', header: '顯示名稱' },
    {
      id: 'role', header: '角色',
      cell: ({ row: { original: u } }) => <RoleSelect value={u.role} onChange={(role) => changeRole(u, role)} />,
    },
    { id: 'active', header: '狀態', cell: ({ row: { original: u } }) => (u.active ? <Badge variant="success">啟用</Badge> : <Badge variant="secondary">停用</Badge>) },
    {
      id: 'actions', header: () => <span className="sr-only">動作</span>, meta: { className: 'text-right' },
      cell: ({ row: { original: u } }) => <div className="flex justify-end gap-1">{actions(u)}</div>,
    },
  ], [actions, changeRole])

  const data = useMemo(() => list ?? [], [list])
  const table = useDataTable({ data, columns, getRowId: (u) => String(u.id), getCoreRowModel: getCoreRowModel() })

  return (
    <Page width="narrow" title="使用者" description="新增、停用、重設密碼、角色。不能停用自己。">
      <ErrorAlert>{error}</ErrorAlert>
      <Card>
        <CardHeader><CardTitle className="text-base">新增使用者</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={create} className="flex flex-col gap-4" noValidate>
            <FieldGroup className="grid gap-4 sm:grid-cols-4">
              <Field className="gap-1.5" data-invalid={!!errors.username || undefined}>
                <FieldLabel htmlFor="nu-username">帳號</FieldLabel>
                <Input id="nu-username" autoComplete="off" {...register('username')} />
                <FieldError className="text-xs" errors={[errors.username]} />
              </Field>
              <Field className="gap-1.5" data-invalid={!!errors.displayName || undefined}>
                <FieldLabel htmlFor="nu-display">顯示名稱</FieldLabel>
                <Input id="nu-display" {...register('displayName')} />
                <FieldError className="text-xs" errors={[errors.displayName]} />
              </Field>
              <Field className="gap-1.5">
                <FieldLabel htmlFor="nu-role">角色</FieldLabel>
                <Controller control={control} name="role" render={({ field }) => <RoleSelect id="nu-role" value={field.value} onChange={field.onChange} />} />
              </Field>
              <Field className="gap-1.5" data-invalid={!!errors.password || undefined}>
                <FieldLabel htmlFor="nu-password">密碼（至少 6 碼）</FieldLabel>
                <Input id="nu-password" type="password" autoComplete="new-password" {...register('password')} />
                <FieldError className="text-xs" errors={[errors.password]} />
              </Field>
            </FieldGroup>
            <div><Button type="submit" disabled={!isValid || isSubmitting}>{isSubmitting ? <Spinner /> : <UserPlusIcon />}新增</Button></div>
          </form>
        </CardContent>
      </Card>
      <Card className="py-0"><DataTable table={table} minWidth={600} loading={list === null} empty="沒有使用者"
        renderMobile={({ original: u }) => (
          <MobileItem key={u.id} title={<>{u.username} <span className="font-normal text-muted-foreground">{u.displayName}</span></>}
            right={u.active ? <Badge variant="success">啟用</Badge> : <Badge variant="secondary">停用</Badge>}>
            <div className="mt-1 flex flex-wrap items-center gap-2"><RoleSelect value={u.role} onChange={(role) => changeRole(u, role)} />{actions(u)}</div>
          </MobileItem>
        )} /></Card>
      {resetting && <ResetPasswordDialog user={resetting} error={resetError} onClose={() => setResetting(null)}
        onDone={async (password) => {
          setResetError('')
          try {
            await api.resetPassword(resetting.id, password)
          } catch (e) {
            setResetError(e instanceof Error ? e.message : '重設密碼失敗')
            return
          }
          setResetting(null)
          toast.success('已重設密碼')
          await load().catch((e) => setError(e.message))
        }} />}
    </Page>
  )
}
