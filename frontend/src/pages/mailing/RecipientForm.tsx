import { Controller, useForm } from 'react-hook-form'
import { recipientFormState, type MailingForm } from '@/lib/mailing'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'

/**
 * 新增或編輯帖子收件人（react-hook-form）。填了戶號就連到戶：寄給戶長、用戶地址，地址欄收起來；
 * 存檔規則（戶號格式、沒連到戶要有姓名地址）用 lib/mailing 的 recipientFormState，跟後端一致。
 */
export default function RecipientForm({ title, initial, onSave, onCancel, saving }: {
  title: string; initial: MailingForm; onSave: (form: MailingForm) => void; onCancel: () => void; saving: boolean
}) {
  const { register, control, watch, handleSubmit } = useForm<MailingForm>({ defaultValues: initial })
  const form = watch()
  const { linked, canSave, zipHint, householdError } = recipientFormState(form)
  const id = (name: string) => `rf-${initial.version ?? 'new'}-${name}`
  return (
    <form className="flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-xs" onSubmit={handleSubmit((values) => { if (canSave) onSave(values) })}>
      <strong className="text-sm">{title}</strong>
      <FieldGroup className="grid gap-4 sm:grid-cols-3">
        <Field className="gap-1.5" data-invalid={!!householdError || undefined}>
          <FieldLabel htmlFor={id('hh')}>戶號（連到戶，寄給戶長、用戶地址）</FieldLabel>
          <Input id={id('hh')} inputMode="numeric" autoFocus aria-invalid={!!householdError} {...register('householdNumber')} />
          <FieldError className="text-xs">{householdError}</FieldError>
        </Field>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={id('name')}>{linked ? '收件人（空白＝戶長）' : '收件人'}</FieldLabel>
          <Input id={id('name')} {...register('recipientName')} />
        </Field>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={id('zip')}>郵遞區號（留空會依地址自動查）</FieldLabel>
          <Input id={id('zip')} inputMode="numeric" placeholder={zipHint} {...register('zip')} />
        </Field>
      </FieldGroup>
      {!linked && (
        <Field className="gap-1.5">
          <FieldLabel htmlFor={id('addr')}>地址（含縣市鄉鎮）</FieldLabel>
          <Input id={id('addr')} {...register('address')} />
        </Field>
      )}
      <Field className="gap-1.5">
        <FieldLabel htmlFor={id('note')}>備註</FieldLabel>
        <Input id={id('note')} {...register('note')} />
      </Field>
      <div className="flex items-center gap-2">
        <Controller control={control} name="active" render={({ field }) => (
          <Checkbox id={id('active')} checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
        )} />
        <Label htmlFor={id('active')} className="font-normal">寄送（取消就暫停，不會刪掉）</Label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || !canSave}>{saving && <Spinner />}{saving ? '儲存中…' : '儲存'}</Button>
        <Button type="button" variant="outline" onClick={onCancel}>取消</Button>
      </div>
    </form>
  )
}
