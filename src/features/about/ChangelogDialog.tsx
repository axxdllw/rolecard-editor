import { ExternalLinkIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { CHANGE_TYPE_LABELS, groupByDate, type ChangeType, type ChangelogEntry } from '@/core/changelog'
import { cn } from '@/lib/utils'
import { closeChangelog, REPO_URL, useUpdateState, versionLabel } from './updates'

const TYPE_STYLES: Record<ChangeType, string> = {
  feat: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  fix: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  perf: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
}

/** 更新日志：日志随构建打包，打开时才加载 */
export function ChangelogDialog() {
  const since = useUpdateState((s) => s.changelogSince)
  const [entries, setEntries] = useState<ChangelogEntry[] | null>(null)

  useEffect(() => {
    if (since !== null && !entries) void import('virtual:changelog').then((m) => setEntries(m.default))
  }, [since, entries])

  const groups = useMemo(() => groupByDate(entries ?? []), [entries])
  const freshCount = since ? (entries ?? []).filter((e) => e.time > since).length : 0

  return (
    <Dialog open={since !== null} onOpenChange={(open) => !open && closeChangelog()}>
      <DialogContent className="flex max-h-[85svh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>更新日志</DialogTitle>
          <DialogDescription>
            当前版本 {versionLabel()}
            {freshCount > 0 && `。标「新」的 ${freshCount} 项是你上次打开之后的改动`}
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
          {entries === null ? (
            <p className="py-6 text-center text-muted-foreground">加载中…</p>
          ) : groups.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">这个版本没有附带更新日志。</p>
          ) : (
            <div className="flex flex-col gap-4">
              {groups.map((group) => (
                <section key={group.date}>
                  <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{group.date}</h3>
                  <ul className="flex flex-col gap-1.5">
                    {group.entries.map((entry) => (
                      <li key={entry.hash} className="flex items-start gap-2">
                        <span className={cn('mt-0.5 shrink-0 rounded px-1.5 text-xs leading-5', TYPE_STYLES[entry.type])}>
                          {CHANGE_TYPE_LABELS[entry.type]}
                        </span>
                        <span className="min-w-0 flex-1 leading-6">
                          {/* 「卡库：卡库新增全文搜索」这种重复的就不加模块名 */}
                          {entry.scope && !entry.text.startsWith(entry.scope) && (
                            <span className="text-muted-foreground">{entry.scope}：</span>
                          )}
                          {entry.text}
                          {!!since && entry.time > since && (
                            <span className="ml-1.5 rounded bg-primary px-1 text-xs text-primary-foreground">新</span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
        <a
          href={`${REPO_URL}/commits/main`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          在 GitHub 上看完整提交记录 <ExternalLinkIcon className="size-3" />
        </a>
      </DialogContent>
    </Dialog>
  )
}
