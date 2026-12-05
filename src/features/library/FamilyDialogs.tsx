import { useMemo, useState } from 'react'
import { SearchIcon } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { CardAvatar } from '@/components/CardAvatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { compareCards } from '@/core/card/compare'
import { familyKey } from '@/core/library/organize'
import type { CardRecord } from '@/db/db'
import { ChangeList } from '@/features/originals/OriginalPanel'
import { formatTime } from '@/lib/format'
import { useLastNonNull } from '@/lib/useLastNonNull'
import { joinFamily, leaveFamily } from '@/services/library'

/** 同一角色的多个版本：列表、打开、移出分组、任选两个版本对比 */
export function FamilyDialog({ cards, onClose }: { cards: CardRecord[] | null; onClose: () => void }) {
  const navigate = useNavigate()
  // 关闭动画期间 cards 已经是 null，沿用最后一次的内容，免得标题闪成“0 个版本”
  const shown = useLastNonNull(cards)
  const list = useMemo(() => shown ?? [], [shown])
  const [fromId, setFromId] = useState<string | null>(null)
  const [toId, setToId] = useState<string | null>(null)
  // 默认拿最旧的和最新的比
  const byTime = [...list].sort((a, b) => a.updatedAt - b.updatedAt)
  const from = list.find((c) => c.id === fromId) ?? byTime[0]
  const to = list.find((c) => c.id === toId) ?? byTime[byTime.length - 1]
  const changes = useMemo(() => (from && to && from.id !== to.id ? compareCards(from.card, to.card) : null), [from, to])

  const close = () => {
    setFromId(null)
    setToId(null)
    onClose()
  }

  const pickVersion = (value: string | undefined, onChange: (id: string) => void) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 min-w-0 flex-1">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {list.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}（{formatTime(c.updatedAt)}）
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <Dialog open={!!cards} onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[90svh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            「{list[0]?.name}」的 {list.length} 个版本
          </DialogTitle>
          <DialogDescription>名字去掉版本号、括号说明后相同的卡会自动归到一组，也可以手动归组或移出。</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          <div className="flex flex-col divide-y rounded-lg border">
            {list.map((c) => (
              <div key={c.id} className="flex items-center gap-3 p-2">
                <CardAvatar blob={c.avatar} name={c.name} className="size-10 shrink-0 rounded-md" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{c.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatTime(c.updatedAt)} 修改 · {c.stats.entries} 条世界书 · {c.stats.greetings} 个开场白
                    {c.card.data.character_version ? ` · 版本 ${c.card.data.character_version}` : ''}
                  </span>
                </div>
                <Button size="sm" variant="outline" onClick={() => navigate(`/card/${c.id}`)}>
                  打开
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await leaveFamily([c.id])
                    toast.success(`「${c.name}」已移出分组`)
                    if (list.length <= 2) close()
                  }}
                >
                  移出
                </Button>
              </div>
            ))}
          </div>
          {list.length >= 2 && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">版本对比</span>
              <div className="flex items-center gap-2 text-sm">
                {pickVersion(from?.id, setFromId)}
                <span className="shrink-0 text-muted-foreground">→</span>
                {pickVersion(to?.id, setToId)}
              </div>
              {changes === null ? (
                <p className="text-xs text-muted-foreground">选两个不同的版本。</p>
              ) : changes.length === 0 ? (
                <p className="text-sm text-muted-foreground">两个版本内容完全一样。</p>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">从左边的版本到右边的版本，共 {changes.length} 处改动。</p>
                  <ChangeList key={`${from?.id}-${to?.id}`} changes={changes} readOnly labels={{ before: `「${from?.name}」`, after: `「${to?.name}」` }} />
                </>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** 手动把卡归到另一张卡所在的组 */
export function JoinFamilyDialog({ ids, candidates, onClose }: { ids: string[] | null; candidates: CardRecord[]; onClose: () => void }) {
  const count = useLastNonNull(ids)?.length ?? 0
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const options = candidates.filter((c) => !ids?.includes(c.id) && (!q || c.name.toLowerCase().includes(q))).slice(0, 50)

  const close = () => {
    setQuery('')
    onClose()
  }

  return (
    <Dialog open={!!ids} onOpenChange={(open) => !open && close()}>
      <DialogContent className="flex max-h-[80svh] flex-col">
        <DialogHeader>
          <DialogTitle>归到哪张卡的版本组？</DialogTitle>
          <DialogDescription>选中的 {count} 张卡会和你选的卡归成同一个角色的不同版本。</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus className="pl-8" placeholder="搜索卡名" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="flex min-h-0 flex-col divide-y overflow-y-auto rounded-lg border">
          {options.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">没有匹配的卡</p>}
          {options.map((c) => (
            <button
              key={c.id}
              type="button"
              className="flex items-center gap-3 p-2 text-left hover:bg-muted/50"
              onClick={async () => {
                if (!ids) return
                await joinFamily(ids, familyKey(c))
                toast.success(`已归到「${c.name}」的版本组`)
                close()
              }}
            >
              <CardAvatar blob={c.avatar} name={c.name} className="size-8 shrink-0 rounded-md" />
              <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
              <span className="text-xs text-muted-foreground">{formatTime(c.updatedAt)}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
