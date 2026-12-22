/**
 * 自动保存 + 和别处的改动保持一致（规则见 docSync.ts），以及冲突时的选择框。
 */
import { liveQuery } from 'dexie'
import { useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useAutosave, type SaveStatus } from './autosave'
import { createDocSync, type ConflictSide, type DocSource } from './docSync'
import type { DocStore } from './docStore'

export interface DocSyncTexts {
  /** 如“这张卡” */
  subject: string
  /** 没选上的那一份去哪里找 */
  kept: string
}

/** source 和 texts 只取第一次渲染时的值 */
export function useDocSync<T extends object, R extends { rev?: string }>(
  store: DocStore<T>,
  record: R,
  source: DocSource<T, R>,
  texts: DocSyncTexts,
): { status: SaveStatus; conflictDialog: ReactNode } {
  const [conflict, setConflict] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sync] = useState(() =>
    createDocSync({
      store,
      source,
      rev: record.rev,
      onConflict: () => setConflict(true),
      onReloaded: () => toast.info(`${texts.subject}在别处改过，已载入最新内容`, { id: 'doc-reloaded' }),
      onLost: () => toast.warning(`${texts.subject}在别处也改过，这里没保存上的内容${texts.kept}`, { duration: 15000 }),
    }),
  )
  const { status, flush, isDirty } = useAutosave(store, sync.save)

  useEffect(() => {
    sync.setActive(true)
    return () => sync.setActive(false)
  }, [sync])

  const [read] = useState(() => source.read)
  useEffect(() => {
    // Dexie 会把其他标签页的写入也通知过来
    const sub = liveQuery(read).subscribe({
      next: (r) => {
        if (r) void sync.checkExternal(r.rev, isDirty)
      },
      error: (error) => console.error('查询失败', error),
    })
    return () => sub.unsubscribe()
  }, [read, sync, isDirty])

  const choose = async (side: ConflictSide) => {
    setBusy(true)
    try {
      await sync.resolve(side)
      setConflict(false)
      if (side === 'here') await flush()
    } catch (error) {
      toast.error(`没处理成功：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const conflictDialog = (
    <AlertDialog open={conflict}>
      {/* 必须选一份，不能按 Esc 跳过 */}
      <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()} className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{texts.subject}在别处也改过</AlertDialogTitle>
          <AlertDialogDescription>
            另一个标签页（或者覆盖导入、恢复备份）保存了不同的内容，和这里的改动冲突了。选一份继续编辑，另一份{texts.kept}。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => void choose('other')}>
            用别处保存的
          </Button>
          <Button disabled={busy} onClick={() => void choose('here')}>
            用这里的
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { status, conflictDialog }
}
