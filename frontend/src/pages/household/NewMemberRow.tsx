import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { UserPlusIcon } from 'lucide-react'
import { GENDER } from '@/lib/labels'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

interface Props {
  onAdd: (name: string, gender: string) => Promise<void>
  onError: (message: string) => void
  /** 同一列最右邊（圖例） */
  extra?: ReactNode
}

/** 矩陣最下面一列：打姓名、選性別、Enter 加入，生辰之後再補。 */
export default function NewMemberRow({ onAdd, onError, extra }: Props) {
  const [name, setName] = useState('')
  const [gender, setGender] = useState('M')
  const [adding, setAdding] = useState(false)

  async function add() {
    if (!name.trim() || adding) return
    setAdding(true)
    try {
      await onAdd(name.trim(), gender)
      setName('')
    } catch (e) {
      onError(e instanceof Error ? e.message : '新增失敗')
    } finally {
      setAdding(false)
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-3 py-2">
      <Input id="newName" aria-label="新成員姓名" className="h-9 max-w-64 min-w-40 flex-1 bg-background" placeholder="新成員姓名，Enter 加入" value={name}
        onChange={(e) => setName(e.target.value)} onKeyDown={onKey} />
      <Select value={gender} onValueChange={setGender}>
        <SelectTrigger id="newGender" aria-label="性別" className="w-20 bg-background"><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(GENDER).map(([code, label]) => <SelectItem key={code} value={code}>{label}</SelectItem>)}</SelectContent>
      </Select>
      <Button type="button" variant="outline" onClick={add} disabled={adding || !name.trim()}><UserPlusIcon />{adding ? '加入中…' : '加入成員'}</Button>
      <span className="text-xs text-muted-foreground">生辰之後從該列「⋯」選單改生辰資料</span>
      {extra && <div className="ml-auto">{extra}</div>}
    </div>
  )
}
