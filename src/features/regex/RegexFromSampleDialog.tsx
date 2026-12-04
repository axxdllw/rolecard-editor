import { CropIcon, EraserIcon, VariableIcon, WavesIcon } from 'lucide-react'
import { useMemo, useRef, useState, type MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { buildRegexFromSample, guessScriptName, normalizeMarks, type SampleMark, type SampleMarkKind, type SampleRange } from '@/core/regex/fromSample'
import { regexFromString } from '@/core/regex/regex'
import { cn } from '@/lib/utils'

export interface SampleRegexApply {
  name: string
  findRegex: string
  /** undefined 表示不改替换内容 */
  replaceString?: string
}

type TemplateKind = 'html' | 'keep' | 'empty' | 'unchanged'

const TEMPLATE_HINT: Record<TemplateKind, string> = {
  html: '每个变量一行的简单卡片，之后在“替换为”里改样式',
  keep: '原样输出，变量换成 $1、$2…，适合在此基础上加标签',
  empty: '替换成空，用来隐藏这段内容（例如只给模型看的状态块）',
  unchanged: '只改查找正则，保留现在的替换内容',
}

const PLACEHOLDER = '粘贴一段 AI 回复，例如：\n\n<status>\n好感度: 50\n心情: 开心\n</status>'

/** 当前选区在容器文字里的起止位置；选区不在容器里或为空时返回 null */
function selectionIn(container: HTMLElement | null): SampleRange | null {
  const sel = window.getSelection()
  if (!container || !sel || sel.rangeCount === 0 || sel.isCollapsed) return null
  const range = sel.getRangeAt(0)
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) return null
  const before = document.createRange()
  before.selectNodeContents(container)
  before.setEnd(range.startContainer, range.startOffset)
  const start = before.toString().length
  const end = start + range.toString().length
  return end > start ? { start, end } : null
}

interface Segment {
  start: number
  end: number
  kind: 'plain' | SampleMarkKind
  outside?: boolean
  group?: number
}

function buildSegments(length: number, marks: SampleMark[], range: SampleRange): Segment[] {
  const out: Segment[] = []
  const plain = (from: number, to: number) => {
    const cuts = [from, ...[range.start, range.end].filter((c) => c > from && c < to), to]
    for (let i = 0; i < cuts.length - 1; i++) {
      if (cuts[i + 1] > cuts[i]) out.push({ start: cuts[i], end: cuts[i + 1], kind: 'plain', outside: cuts[i] < range.start || cuts[i] >= range.end })
    }
  }
  let cursor = 0
  let group = 0
  for (const m of marks) {
    plain(cursor, m.start)
    out.push({ start: m.start, end: m.end, kind: m.kind, group: m.kind === 'capture' ? ++group : undefined })
    cursor = m.end
  }
  plain(cursor, length)
  return out
}

/**
 * 从示例生成正则：粘贴一段示例，选中会变的文字标成变量，自动拼出查找正则和替换模板。
 * mode=fill 时填进已有的正则，可以选择不改替换内容。
 */
export function RegexFromSampleDialog({
  open,
  onOpenChange,
  mode,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'new' | 'fill'
  onApply: (result: SampleRegexApply) => void
}) {
  const [sample, setSample] = useState('')
  const [step, setStep] = useState<'input' | 'mark'>('input')
  const [marks, setMarks] = useState<SampleMark[]>([])
  const [range, setRange] = useState<SampleRange | null>(null)
  const [looseSpace, setLooseSpace] = useState(true)
  const [template, setTemplate] = useState<TemplateKind>(mode === 'fill' ? 'unchanged' : 'html')
  const [hint, setHint] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  const effectiveRange = useMemo(() => range ?? { start: 0, end: sample.length }, [range, sample.length])
  const normalized = useMemo(() => normalizeMarks(marks, effectiveRange), [marks, effectiveRange])
  const segments = useMemo(() => buildSegments(sample.length, normalized, effectiveRange), [sample.length, normalized, effectiveRange])
  const result = useMemo(() => buildRegexFromSample(sample, marks, { range, looseSpace }), [sample, marks, range, looseSpace])

  const replaceString = template === 'html' ? result.htmlTemplate : template === 'keep' ? result.keepTemplate : template === 'empty' ? '' : undefined

  // 在示例上试跑：生成的正则能不能找到这段、分组是不是标记的内容
  const check = useMemo(() => {
    const re = regexFromString(result.findRegex)
    if (!re) return { ok: false, text: '生成的正则无效' }
    const m = new RegExp(re.source, re.flags.replace('g', '')).exec(sample)
    if (!m) return { ok: false, text: '在示例里找不到匹配，试试勾选“空白宽松匹配”或减少标记' }
    const mismatch = result.groups.find((g) => (m[g.index] ?? '') !== g.sample)
    if (mismatch) return { ok: false, text: `$${mismatch.index} 匹配到「${(m[mismatch.index] ?? '').slice(0, 20)}」，和标记的「${mismatch.sample.slice(0, 20)}」不一致，可能是前面相同的文字先出现了，试试缩小匹配范围` }
    return { ok: true, text: result.groups.length ? '在示例上试跑通过，分组和标记一致' : '在示例上试跑通过' }
  }, [result, sample])

  const reset = () => {
    setSample('')
    setStep('input')
    setMarks([])
    setRange(null)
    setHint(null)
  }

  const keepSelection = (e: MouseEvent) => e.preventDefault()

  const mark = (kind: SampleMarkKind) => {
    const sel = selectionIn(boxRef.current)
    if (!sel) {
      setHint('先在上面的示例里用鼠标选中一段文字')
      return
    }
    setHint(null)
    setMarks((prev) => [...prev.filter((m) => m.end <= sel.start || m.start >= sel.end), { ...sel, kind }].sort((a, b) => a.start - b.start))
    window.getSelection()?.removeAllRanges()
  }

  const markRange = () => {
    const sel = selectionIn(boxRef.current)
    if (!sel) {
      setHint('先选中要匹配的那一段，范围外的文字不参与生成')
      return
    }
    setHint(null)
    setRange(sel)
    window.getSelection()?.removeAllRanges()
  }

  const removeMark = (seg: Segment) => {
    // 在标记里拖选文字时也会触发 click，这时不取消
    if (window.getSelection()?.isCollapsed === false) return
    setMarks((prev) => prev.filter((m) => !(m.start < seg.end && m.end > seg.start)))
  }

  const apply = () => {
    onApply({ name: guessScriptName(sample, range), findRegex: result.findRegex, replaceString })
    onOpenChange(false)
    reset()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90svh] min-w-0 flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>从示例生成正则</DialogTitle>
          <DialogDescription>
            {step === 'input'
              ? '不会写正则也没关系：贴一段 AI 回复，再把每次会变的文字标出来，自动生成查找正则和替换模板。'
              : '选中会变的文字点“设为变量”，替换时用 $1、$2 引用；会变但不需要的点“设为可变”；点已标记的文字可以取消。示例里带着不需要匹配的前后文时，选中要匹配的那段点“只匹配选中部分”。'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
          {step === 'input' ? (
            <Textarea
              rows={10}
              className="font-mono text-xs"
              placeholder={PLACEHOLDER}
              value={sample}
              onChange={(e) => {
                // 示例改了，之前的标记位置就对不上了
                setSample(e.target.value)
                setMarks([])
                setRange(null)
              }}
            />
          ) : (
            <>
              <div
                ref={boxRef}
                className="max-h-64 min-h-24 overflow-auto rounded-md border bg-background p-2 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap select-text"
              >
                {segments.map((seg) => {
                  const text = sample.slice(seg.start, seg.end)
                  if (seg.kind === 'plain') {
                    return (
                      <span key={seg.start} className={cn(seg.outside && 'opacity-35')}>
                        {text}
                      </span>
                    )
                  }
                  return (
                    <mark
                      key={seg.start}
                      data-label={seg.kind === 'capture' ? `$${seg.group}` : '可变'}
                      title="点击取消标记"
                      onClick={() => removeMark(seg)}
                      className={cn(
                        'cursor-pointer rounded-sm px-0.5 after:ml-0.5 after:align-super after:text-[9px] after:font-sans after:content-[attr(data-label)]',
                        seg.kind === 'capture'
                          ? 'bg-sky-200 text-sky-950 after:text-sky-700 dark:bg-sky-800/60 dark:text-sky-50 dark:after:text-sky-300'
                          : 'bg-muted text-muted-foreground line-through after:text-muted-foreground',
                      )}
                    >
                      {text}
                    </mark>
                  )
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onMouseDown={keepSelection} onClick={() => mark('capture')}>
                  <VariableIcon /> 设为变量
                </Button>
                <Button size="sm" variant="outline" onMouseDown={keepSelection} onClick={() => mark('skip')}>
                  <WavesIcon /> 设为可变
                </Button>
                <Button size="sm" variant="outline" onMouseDown={keepSelection} onClick={markRange} title="示例里有不需要匹配的内容时，只用选中的这段生成">
                  <CropIcon /> 只匹配选中部分
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={marks.length === 0 && !range}
                  onClick={() => {
                    setMarks([])
                    setRange(null)
                  }}
                >
                  <EraserIcon /> 清除标记
                </Button>
                <label className="ml-auto flex items-center gap-1.5 text-xs" title="空格、换行的数量不同也能匹配">
                  <Checkbox checked={looseSpace} onCheckedChange={(v) => setLooseSpace(v === true)} />
                  空白宽松匹配
                </label>
              </div>
              {hint && <p className="text-xs text-amber-600 dark:text-amber-400">{hint}</p>}

              <div className="flex flex-col gap-1.5">
                <Label>查找正则</Label>
                <Input readOnly className="font-mono text-xs" value={result.findRegex} onFocus={(e) => e.target.select()} />
                <p className={cn('text-xs', check.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive')}>{check.text}</p>
                {result.warnings.map((w) => (
                  <p key={w} className="text-xs text-amber-600 dark:text-amber-400">
                    {w}
                  </p>
                ))}
                {result.groups.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {result.groups.map((g) => (
                      <span key={g.index} className="rounded bg-muted px-1.5 py-0.5">
                        <span className="font-mono text-sky-700 dark:text-sky-300">${g.index}</span> {g.label}：{g.sample.length > 16 ? `${g.sample.slice(0, 16)}…` : g.sample}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>替换为</Label>
                <ToggleGroup type="single" variant="outline" size="sm" value={template} onValueChange={(v) => v && setTemplate(v as TemplateKind)} className="flex-wrap">
                  <ToggleGroupItem value="html">HTML 卡片</ToggleGroupItem>
                  <ToggleGroupItem value="keep">保留原文</ToggleGroupItem>
                  <ToggleGroupItem value="empty">隐藏这段</ToggleGroupItem>
                  {mode === 'fill' && <ToggleGroupItem value="unchanged">不改替换内容</ToggleGroupItem>}
                </ToggleGroup>
                <p className="text-xs text-muted-foreground">{TEMPLATE_HINT[template]}</p>
                {replaceString !== undefined && replaceString !== '' && (
                  <pre className="max-h-40 overflow-auto rounded-md border bg-muted/30 p-2 text-xs whitespace-pre-wrap">{replaceString}</pre>
                )}
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          {step === 'mark' && (
            <Button variant="ghost" className="sm:mr-auto" onClick={() => setStep('input')}>
              返回修改示例
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          {step === 'input' ? (
            <Button
              disabled={!sample.trim()}
              onClick={() => {
                setHint(null)
                setStep('mark')
              }}
            >
              下一步：标记会变的内容
            </Button>
          ) : (
            <Button disabled={!check.ok} onClick={apply}>
              {mode === 'new' ? '新建正则' : '填入当前正则'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
