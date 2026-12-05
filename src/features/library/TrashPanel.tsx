import { RotateCcwIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { CardAvatar } from '@/components/CardAvatar'
import { confirm } from '@/components/confirm'
import { Button } from '@/components/ui/button'
import type { CardRecord } from '@/db/db'
import { formatTime } from '@/lib/format'
import { deleteCards } from '@/services/cards'
import { restoreCards, TRASH_KEEP_DAYS } from '@/services/library'

const DAY = 24 * 3600 * 1000

function daysLeft(deletedAt: number): number {
  return Math.max(0, Math.ceil((deletedAt + TRASH_KEEP_DAYS * DAY - Date.now()) / DAY))
}

/** 回收站：还原、彻底删除、清空 */
export function TrashPanel({ records }: { records: CardRecord[] }) {
  const sorted = [...records].sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))

  const purge = async (ids: string[], title: string) => {
    const ok = await confirm({
      title,
      description: '卡片和它的原件、版本、助手对话都会被彻底删除，无法恢复。',
      confirmText: '彻底删除',
      destructive: true,
    })
    if (!ok) return
    await deleteCards(ids)
    toast.success(`已彻底删除 ${ids.length} 张卡`)
  }

  const restore = async (ids: string[]) => {
    await restoreCards(ids)
    toast.success(`已还原 ${ids.length} 张卡`)
  }

  if (sorted.length === 0) {
    return <p className="py-16 text-center text-sm text-muted-foreground">回收站是空的。删除的卡会在这里保留 {TRASH_KEEP_DAYS} 天。</p>
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">删除的卡保留 {TRASH_KEEP_DAYS} 天，到期自动彻底删除。</p>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void restore(sorted.map((r) => r.id))}>
            <RotateCcwIcon /> 全部还原
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() =>
              void purge(
                sorted.map((r) => r.id),
                `清空回收站里的 ${sorted.length} 张卡？`,
              )
            }
          >
            <Trash2Icon /> 清空回收站
          </Button>
        </div>
      </div>
      <div className="flex flex-col divide-y rounded-lg border">
        {sorted.map((record) => (
          <div key={record.id} className="flex items-center gap-3 p-2">
            <CardAvatar blob={record.avatar} name={record.name} className="size-10 shrink-0 rounded-md" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{record.name || '未命名'}</span>
              <span className="text-xs text-muted-foreground">
                {formatTime(record.deletedAt!)} 删除 · 还剩 {daysLeft(record.deletedAt!)} 天
              </span>
            </div>
            <Button size="sm" variant="outline" onClick={() => void restore([record.id])}>
              还原
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label="彻底删除" onClick={() => void purge([record.id], `彻底删除「${record.name}」？`)}>
              <Trash2Icon />
            </Button>
          </div>
        ))}
      </div>
    </div>
  )
}
