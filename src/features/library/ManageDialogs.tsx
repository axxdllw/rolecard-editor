import { useState } from 'react'
import { CheckIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { confirm } from '@/components/confirm'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useLastNonNull } from '@/lib/useLastNonNull'
import { batchUpdateMeta, deleteTag, renameTag } from '@/services/library'

/** 标签管理：改名（改成已有标签即合并）、删除 */
export function TagManagerDialog({
  open,
  onOpenChange,
  tags,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tags: Array<[string, number]>
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const names = new Set(tags.map(([t]) => t))

  const save = async (from: string) => {
    const to = draft.trim()
    setEditing(null)
    if (!to || to === from) return
    if (names.has(to)) {
      const ok = await confirm({
        title: `把「${from}」合并到「${to}」？`,
        description: '这些卡会改用「' + to + '」，「' + from + '」这个标签会消失。',
        confirmText: '合并',
      })
      if (!ok) return
    }
    const n = await renameTag(from, to)
    toast.success(names.has(to) ? `已合并，涉及 ${n} 张卡` : `已改名，涉及 ${n} 张卡`)
  }

  const remove = async (tag: string, count: number) => {
    const ok = await confirm({
      title: `删除标签「${tag}」？`,
      description: `会从 ${count} 张卡上去掉这个标签，卡本身不受影响。`,
      confirmText: '删除',
      destructive: true,
    })
    if (!ok) return
    await deleteTag(tag)
    toast.success(`已删除标签「${tag}」`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85svh] flex-col">
        <DialogHeader>
          <DialogTitle>管理本地标签</DialogTitle>
          <DialogDescription>改名、合并或删除标签，一次改到所有卡。改成已有的标签名就是合并。</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {tags.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">还没有本地标签。在卡片菜单的「标签与备注」里加。</p>}
          {tags.map(([tag, count]) => (
            <div key={tag} className="flex items-center gap-2 border-b py-1.5 last:border-b-0">
              {editing === tag ? (
                <Input
                  autoFocus
                  className="h-7 flex-1"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void save(tag)
                    if (e.key === 'Escape') setEditing(null)
                  }}
                />
              ) : (
                <span className="min-w-0 flex-1 truncate text-sm">{tag}</span>
              )}
              <span className="shrink-0 text-xs text-muted-foreground">{count} 张</span>
              {editing === tag ? (
                <Button size="icon-xs" variant="ghost" aria-label="保存" onClick={() => void save(tag)}>
                  <CheckIcon />
                </Button>
              ) : (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="改名"
                  onClick={() => {
                    setEditing(tag)
                    setDraft(tag)
                  }}
                >
                  <PencilIcon />
                </Button>
              )}
              <Button size="icon-xs" variant="ghost" aria-label="删除" onClick={() => void remove(tag, count)}>
                <Trash2Icon />
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** 批量改作者、来源备注、来源链接 */
export function BatchMetaDialog({ ids, onClose }: { ids: string[] | null; onClose: () => void }) {
  const count = useLastNonNull(ids)?.length ?? 0
  const [useCreator, setUseCreator] = useState(false)
  const [creator, setCreator] = useState('')
  const [useNote, setUseNote] = useState(false)
  const [note, setNote] = useState('')
  const [noteMode, setNoteMode] = useState<'append' | 'replace'>('append')
  const [useUrl, setUseUrl] = useState(false)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const apply = async () => {
    if (!ids) return
    setBusy(true)
    try {
      await batchUpdateMeta(ids, {
        creator: useCreator ? creator.trim() : undefined,
        note: useNote ? { text: note, mode: noteMode } : undefined,
        sourceUrl: useUrl ? url : undefined,
      })
      toast.success(`已修改 ${ids.length} 张卡`, {
        description: useCreator ? '改作者前给每张卡存了一个自动版本' : undefined,
      })
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!ids} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>批量修改 {count} 张卡</DialogTitle>
          <DialogDescription>只改勾选的项。作者会写进卡里（导出后酒馆也能看到），备注和链接只在卡库里用。</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={useCreator} onCheckedChange={(v) => setUseCreator(v === true)} />
              作者
            </label>
            <Input value={creator} disabled={!useCreator} placeholder="留空会清空作者" onChange={(e) => setCreator(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={useNote} onCheckedChange={(v) => setUseNote(v === true)} />
                来源备注
              </label>
              <ToggleGroup
                type="single"
                size="sm"
                variant="outline"
                className="ml-auto"
                disabled={!useNote}
                value={noteMode}
                onValueChange={(v) => v && setNoteMode(v as typeof noteMode)}
              >
                <ToggleGroupItem value="append" className="h-6 px-2 text-xs">
                  追加一行
                </ToggleGroupItem>
                <ToggleGroupItem value="replace" className="h-6 px-2 text-xs">
                  覆盖
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
            <Textarea rows={2} value={note} disabled={!useNote} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={useUrl} onCheckedChange={(v) => setUseUrl(v === true)} />
              来源链接
            </label>
            <Input value={url} disabled={!useUrl} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button disabled={busy || !(useCreator || useNote || useUrl)} onClick={() => void apply()}>
            应用到 {count} 张卡
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
