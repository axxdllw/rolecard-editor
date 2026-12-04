import { DicesIcon, RefreshCwIcon } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { NAME_GENDERS, NAME_STYLES, randomName, type NameGender, type NameStyle } from '@/core/card/names'
import { useSettings } from '@/lib/settings'

/** 角色名旁边的骰子：点一下按上次的风格起名，弹出的面板里可以换风格、性别再掷 */
export function NameDice({ current, onPick }: { current: string; onPick: (name: string) => void }) {
  const style = useSettings((s) => s.nameStyle)
  const gender = useSettings((s) => s.nameGender)
  const setSettings = useSettings((s) => s.set)
  const [open, setOpen] = useState(false)

  const roll = (nextStyle: NameStyle = style, nextGender: NameGender = gender) => onPick(randomName(nextStyle, nextGender, { avoid: current }))

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="随机起名"
          title="随机起名"
          onClick={() => {
            if (!open) roll()
          }}
        >
          <DicesIcon />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-72 flex-col gap-2.5 p-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">风格</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            className="flex-wrap"
            value={style}
            onValueChange={(v) => {
              if (!v) return
              setSettings({ nameStyle: v as NameStyle })
              roll(v as NameStyle)
            }}
          >
            {NAME_STYLES.map((s) => (
              <ToggleGroupItem key={s.value} value={s.value}>
                {s.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="flex items-end gap-2">
          <div className="flex flex-1 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">性别</span>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={gender}
              onValueChange={(v) => {
                if (!v) return
                setSettings({ nameGender: v as NameGender })
                roll(style, v as NameGender)
              }}
            >
              {NAME_GENDERS.map((g) => (
                <ToggleGroupItem key={g.value} value={g.value}>
                  {g.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <Button type="button" size="sm" onClick={() => roll()}>
            <RefreshCwIcon /> 换一个
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">会避开 AI 写故事时用烂了的名字（顾景琛、林晚、Elara 之类）。</p>
      </PopoverContent>
    </Popover>
  )
}
