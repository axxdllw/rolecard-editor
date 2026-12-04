import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { Lorebook } from '@/core/card/types'
import {
  buildStageTemplate,
  defaultStages,
  getByPath,
  listStatVariables,
  parseLiteral,
  pickStage,
  STAGE_OPS,
  stageWarnings,
  type StageOp,
  type VarStage,
} from '@/core/mvu/stages'
import { initVariablesFromBook } from '@/core/render/initvar'
import { cn } from '@/lib/utils'

function formatValue(value: unknown): string {
  if (value === undefined) return '（没有）'
  return typeof value === 'string' ? `“${value}”` : String(value)
}

function primitiveAt(root: unknown, path: string): string | number | boolean | undefined {
  const value = path.trim() ? getByPath(root, path.trim()) : undefined
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : undefined
}

/** 路径的最后一段，用作新条目的备注名 */
function lastSegment(path: string): string {
  const parts = path.replace(/\[\d+\]$/, '').split(/[.[\]"]+/).filter(Boolean)
  return parts[parts.length - 1] ?? path
}

/**
 * 按变量分阶段：选一个 MVU 变量，按值分几段写不同内容，生成「提示词模板」插件的 EJS 代码。
 * 变量列表来自这本世界书里的 [initvar] 条目；没有时可以直接填路径。
 */
export function StageTemplateDialog({
  onOpenChange,
  book,
  canInsert,
  onCreate,
  onInsert,
}: {
  onOpenChange: (open: boolean) => void
  book: Lorebook | undefined
  /** 有选中的条目时可以插到它末尾 */
  canInsert: boolean
  onCreate: (title: string, content: string) => void
  onInsert: (content: string) => void
}) {
  const listId = useId()
  const initvar = useMemo(() => initVariablesFromBook(book), [book])
  const variables = useMemo(() => listStatVariables(initvar.data), [initvar])
  const [path, setPath] = useState(() => variables.find((v) => typeof v.value === 'number')?.path ?? variables[0]?.path ?? '')
  const [stages, setStages] = useState<VarStage[]>(() => defaultStages(primitiveAt(initvar.data, path)))
  const [fallback, setFallback] = useState('')
  const [testValue, setTestValue] = useState('')

  const current = primitiveAt(initvar.data, path)
  const block = useMemo(() => ({ path, stages, fallback }), [path, stages, fallback])
  const code = useMemo(() => buildStageTemplate(block), [block])
  const warnings = useMemo(() => stageWarnings(block), [block])
  const probe = testValue.trim() === '' ? current : parseLiteral(testValue)
  const picked = pickStage(block, probe)
  const output = picked >= 0 ? stages[picked].content : fallback

  const changePath = (next: string) => {
    setPath(next)
    setTestValue('')
    // 还没写内容时，换变量顺便换成适合它类型的默认分段
    const variable = variables.find((v) => v.path === next.trim())
    if (variable && stages.every((s) => !s.content.trim())) setStages(defaultStages(variable.value))
  }

  const editStage = (index: number, patch: Partial<VarStage>) => setStages((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)))
  const moveStage = (index: number, delta: number) =>
    setStages((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(index + delta, 0, item)
      return next
    })

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90svh] min-w-0 flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>按变量分阶段</DialogTitle>
          <DialogDescription>
            根据 MVU 变量的值输出不同内容，比如好感度越高态度越亲近。生成的是 EJS 代码，酒馆需要装「提示词模板」插件（ST-Prompt-Template）才会生效。
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${listId}-path`}>变量（stat_data 下的路径）</Label>
            <Input id={`${listId}-path`} list={listId} autoComplete="off" placeholder="例如 好感度、艾琳.好感度" value={path} onChange={(e) => changePath(e.target.value)} />
            <datalist id={listId}>
              {variables.map((v) => (
                <option key={v.path} value={v.path}>
                  {formatValue(v.value)}
                </option>
              ))}
            </datalist>
            <p className="text-xs text-muted-foreground">
              {variables.length > 0
                ? `从 [initvar] 条目里读到 ${variables.length} 个变量，点输入框可以选。${current !== undefined ? `初始值：${formatValue(current)}` : ''}`
                : '这本世界书里没有 [initvar] 条目（或读不出变量），可以直接填路径。'}
            </p>
            {initvar.errors.map((e) => (
              <p key={e} className="text-xs text-destructive">
                {e}
              </p>
            ))}
          </div>

          <div className="flex flex-col gap-3">
            {stages.map((stage, i) => (
              <div key={i} className={cn('flex flex-col gap-2 rounded-lg border p-2.5', picked === i && 'border-emerald-400 dark:border-emerald-700')}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">{i === 0 ? '如果' : '否则如果'}</span>
                  <Select value={stage.op} onValueChange={(v) => editStage(i, { op: v as StageOp })}>
                    <SelectTrigger size="sm" className="w-20">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STAGE_OPS.map((op) => (
                        <SelectItem key={op.value} value={op.value} title={op.hint}>
                          {op.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input className="h-8 w-28" placeholder="值" value={stage.value} onChange={(e) => editStage(i, { value: e.target.value })} />
                  {stage.op === 'range' && (
                    <>
                      <span className="text-xs text-muted-foreground">到（不含）</span>
                      <Input className="h-8 w-24" placeholder="上界" value={stage.to ?? ''} onChange={(e) => editStage(i, { to: e.target.value })} />
                    </>
                  )}
                  <div className="flex-1" />
                  <Button variant="ghost" size="icon-sm" aria-label="上移" disabled={i === 0} onClick={() => moveStage(i, -1)}>
                    <ArrowUpIcon />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="下移" disabled={i === stages.length - 1} onClick={() => moveStage(i, 1)}>
                    <ArrowDownIcon />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="删除这一段" onClick={() => setStages((prev) => prev.filter((_, k) => k !== i))}>
                    <Trash2Icon />
                  </Button>
                </div>
                <Textarea rows={3} placeholder="满足条件时输出的内容，可以用 {{char}}、{{user}}" value={stage.content} onChange={(e) => editStage(i, { content: e.target.value })} />
              </div>
            ))}
            <Button variant="outline" size="sm" className="self-start" onClick={() => setStages((prev) => [...prev, { op: prev[prev.length - 1]?.op ?? 'gte', value: '', content: '' }])}>
              <PlusIcon /> 添加一段
            </Button>
            <div className={cn('flex flex-col gap-1.5 rounded-lg border border-dashed p-2.5', picked < 0 && 'border-emerald-400 dark:border-emerald-700')}>
              <span className="text-xs text-muted-foreground">以上都不满足时</span>
              <Textarea rows={2} placeholder="可以留空，留空时什么也不输出" value={fallback} onChange={(e) => setFallback(e.target.value)} />
            </div>
          </div>

          {warnings.length > 0 && (
            <ul className="flex flex-col gap-1 text-xs text-amber-600 dark:text-amber-400">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-2.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Label htmlFor={`${listId}-test`}>试一下：变量等于</Label>
              <Input
                id={`${listId}-test`}
                className="h-8 w-32"
                placeholder={current !== undefined ? String(current) : '填个值'}
                value={testValue}
                onChange={(e) => setTestValue(e.target.value)}
              />
              <span className="text-xs text-muted-foreground">
                {probe === undefined ? '变量没有值时' : ''}
                {picked >= 0 ? `输出第 ${picked + 1} 段` : fallback ? '输出“都不满足”的内容' : '什么也不输出'}
              </span>
            </div>
            {output && <pre className="max-h-28 overflow-auto rounded-md border bg-background p-2 text-xs whitespace-pre-wrap">{output}</pre>}
            <details>
              <summary className="cursor-pointer text-xs text-muted-foreground">生成的 EJS 代码</summary>
              <pre className="mt-1.5 max-h-48 overflow-auto rounded-md border bg-background p-2 font-mono text-xs whitespace-pre-wrap">{code || '（选好变量、至少加一段后生成）'}</pre>
            </details>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          {canInsert && (
            <Button
              variant="outline"
              disabled={!code}
              onClick={() => {
                onInsert(code)
                onOpenChange(false)
              }}
            >
              插到当前条目末尾
            </Button>
          )}
          <Button
            disabled={!code}
            onClick={() => {
              onCreate(`[分阶段] ${lastSegment(path.trim())}`, code)
              onOpenChange(false)
            }}
          >
            新建条目
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
