import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { FlameIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useAuth } from '@/lib/auth'
import { APP_NAME } from '@/lib/config'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

const schema = z.object({
  username: z.string().trim().min(1, '請輸入帳號'),
  password: z.string().min(1, '請輸入密碼'),
})

type LoginForm = z.infer<typeof schema>

export default function LoginPage() {
  const { login } = useAuth()
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({
    resolver: zodResolver(schema), defaultValues: { username: '', password: '' },
  })

  // 登出回到登入頁時，分頁標題換回只有系統名稱（還沒登入讀不到宮名）
  useEffect(() => { document.title = APP_NAME }, [])

  const submit = handleSubmit(async ({ username, password }) => {
    setError('')
    try {
      await login(username, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : '登入失敗')
    }
  })

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground"><FlameIcon className="size-5" /></div>
          <CardTitle className="text-xl">{APP_NAME}</CardTitle>
          <CardDescription>請用工作人員帳號登入</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} noValidate>
            <FieldGroup className="gap-5">
              <Field data-invalid={!!errors.username || undefined}>
                <FieldLabel htmlFor="u">帳號</FieldLabel>
                <Input id="u" autoComplete="username" autoFocus aria-invalid={!!errors.username} {...register('username')} />
                <FieldError errors={[errors.username]} />
              </Field>
              <Field data-invalid={!!errors.password || undefined}>
                <FieldLabel htmlFor="p">密碼</FieldLabel>
                <Input id="p" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')} />
                <FieldError errors={[errors.password]} />
              </Field>
              {error && <FieldError>{error}</FieldError>}
              <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>{isSubmitting && <Spinner />}登入</Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
