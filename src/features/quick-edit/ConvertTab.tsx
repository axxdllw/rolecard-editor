import { LanguagesIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DialogFooter } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { CharacterCardV3 } from '@/core/card/types'
import { planConversion, PROTECT_CODE, VARIABLE_ENTRY } from '@/core/search/convert'
import { collectTextSlots, type SearchHit, type TextSlot } from '@/core/search/search'
import { CHINESE_DIRECTIONS, loadChineseConverter, type ChineseDirection } from '@/core/text/chinese'
import { useCardDoc } from '@/features/editor/cardDoc'
import { toggleIds, useApply } from './applyPlan'
import { HitList, type PlannedHit } from './HitList'

const GROUPS: TextSlot['group'][] = ['角色字段', '开场白', '世界书', '正则', '扩展', '脚本']

/** 命中是否在 [initvar] 等 MVU 变量条目里：变量名要和脚本里一致，默认不转 */
function inVariableEntry(card: CharacterCardV3, hit: SearchHit): boolean {
  const index = hit.path[3]
  if (hit.path[1] !== 'character_book' || typeof index !== 'number') return false
  const comment = card.data.character_book?.entries[index]?.comment
  return typeof comment === 'string' && VARIABLE_ENTRY.test(comment)
}

/** 全卡简繁转换：OpenCC 词典整卡转换，逐处列出改动，勾选后应用，整批可撤销 */
export function ConvertTab({ onDone }: { onDone: () => void }) {
  const card = useCardDoc((s) => s.doc?.card)
  const [direction, setDirection] = useState<ChineseDirection>('s2tw')
  const [groups, setGroups] = useState<Set<string>>(new Set(GROUPS))
  const [planned, setPlanned] = useState<PlannedHit[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [skipped, setSkipped] = useState(0)
  const [loading, setLoading] = useState(false)
  const apply = useApply(onDone)
  const option = CHINESE_DIRECTIONS.find((d) => d.value === direction) ?? CHINESE_DIRECTIONS[0]

  const preview = async () => {
    if (!card) return
    setLoading(true)
    try {
      const slots = collectTextSlots(card, { scripts: true }).filter((s) => groups.has(s.group))
      const [convert, protectRanges] = await Promise.all([
        loadChineseConverter(direction),
        slots.some((s) => s.isCode) ? import('@/core/search/convertScript').then((m) => m.createScriptProtector(card)) : undefined,
      ])
      const plan = planConversion(slots, convert, { protect: PROTECT_CODE, protectRanges })
      const chosen = plan.filter((p) => !inVariableEntry(card, p.hit))
      setPlanned(plan)
      setSelected(new Set(chosen.map((p) => p.hit.id)))
      setSkipped(plan.length - chosen.length)
    } catch (error) {
      toast.error(`加载简繁词典失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={direction}
          onValueChange={(v) => {
            setDirection(v as ChineseDirection)
            setPlanned(null)
          }}
        >
          <SelectTrigger className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CHINESE_DIRECTIONS.map((d) => (
              <SelectItem key={d.value} value={d.value}>
                {d.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">{option.hint}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-muted-foreground">范围：</span>
        {GROUPS.map((g) => (
          <label key={g} className="flex items-center gap-1.5">
            <Checkbox
              checked={groups.has(g)}
              onCheckedChange={(v) => {
                setGroups((prev) => toggleIds(prev, [g], v === true))
                setPlanned(null)
              }}
            />
            {g}
          </label>
        ))}
        <Button size="sm" className="ml-auto" onClick={preview} disabled={loading || groups.size === 0}>
          <LanguagesIcon /> {loading ? '加载词典…' : '预览改动'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        使用 OpenCC 词典，第一次用要下载约 1MB。只改中文；EJS 代码和 {'{{…}}'} 宏里的内容（多半是变量名）保持原样；酒馆助手脚本只转注释和界面文字，变量名、变量取值和按钮名保持原样；转换前会自动存一个版本。
      </p>
      {planned &&
        (planned.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">没有需要转换的文字</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              有 {planned.length} 处要转换，已选 {selected.size} 处。取消勾选的地方保持原样。
              {skipped > 0 && ` [initvar] 等 MVU 变量条目里的 ${skipped} 处默认没勾选：变量名要和脚本里的写法一致，确认没问题再勾上。`}
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <HitList hits={planned} selected={selected} onToggle={(ids, on) => setSelected((prev) => toggleIds(prev, ids, on))} />
            </div>
            <DialogFooter>
              <Button disabled={selected.size === 0} onClick={() => apply(planned, selected, undefined, option.label.replace(/（.*?）/g, ''))}>
                转换选中的 {selected.size} 处
              </Button>
            </DialogFooter>
          </>
        ))}
    </div>
  )
}
