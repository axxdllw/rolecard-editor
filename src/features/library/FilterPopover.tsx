import { FilterIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  CARD_FEATURE_LABELS,
  EMPTY_FILTER,
  SOURCE_FORMAT_LABELS,
  TOKEN_RANGE_LABELS,
  activeFilterCount,
  type CardFeature,
  type LibraryFilter,
  type TokenRange,
} from '@/core/library/organize'
import { cn } from '@/lib/utils'

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
        on ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
      )}
    >
      {children}
    </button>
  )
}

function Section({ title, children, extra }: { title: string; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-xs font-medium">
        {title}
        {extra}
      </div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}

/** 卡库的多条件筛选：标签（同时 / 任一）、内容、常驻 token、来源、只看置顶 */
export function FilterPopover({
  filter,
  onChange,
  tags,
}: {
  filter: LibraryFilter
  onChange: (f: LibraryFilter) => void
  tags: Array<[string, number]>
}) {
  const count = activeFilterCount(filter)
  const patch = (p: Partial<LibraryFilter>) => onChange({ ...filter, ...p })
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={count ? 'secondary' : 'outline'}>
          <FilterIcon /> 筛选
          {count > 0 && <Badge className="h-4 min-w-4 px-1 text-[10px]">{count}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3">
        <Section
          title="本地标签"
          extra={
            tags.length > 0 && (
              <ToggleGroup
                type="single"
                size="sm"
                variant="outline"
                className="ml-auto"
                value={filter.tagMode}
                onValueChange={(v) => v && patch({ tagMode: v as LibraryFilter['tagMode'] })}
              >
                <ToggleGroupItem value="all" className="h-6 px-2 text-xs">
                  同时有
                </ToggleGroupItem>
                <ToggleGroupItem value="any" className="h-6 px-2 text-xs">
                  任一个
                </ToggleGroupItem>
              </ToggleGroup>
            )
          }
        >
          {tags.length === 0 && <span className="text-xs text-muted-foreground">还没有本地标签</span>}
          {tags.map(([tag, n]) => (
            <Chip key={tag} on={filter.tags.includes(tag)} onClick={() => patch({ tags: toggle(filter.tags, tag) })}>
              {tag} <span className="opacity-60">{n}</span>
            </Chip>
          ))}
        </Section>
        <Section title="内容（要同时满足）">
          {(Object.keys(CARD_FEATURE_LABELS) as CardFeature[]).map((f) => (
            <Chip key={f} on={filter.features.includes(f)} onClick={() => patch({ features: toggle(filter.features, f) })}>
              {CARD_FEATURE_LABELS[f]}
            </Chip>
          ))}
        </Section>
        <Section title="常驻 token">
          {(Object.keys(TOKEN_RANGE_LABELS) as TokenRange[]).map((r) => (
            <Chip key={r} on={filter.tokenRanges.includes(r)} onClick={() => patch({ tokenRanges: toggle(filter.tokenRanges, r) })}>
              {TOKEN_RANGE_LABELS[r]}
            </Chip>
          ))}
        </Section>
        <Section title="来源">
          {Object.entries(SOURCE_FORMAT_LABELS).map(([k, label]) => (
            <Chip key={k} on={filter.formats.includes(k)} onClick={() => patch({ formats: toggle(filter.formats, k) })}>
              {label}
            </Chip>
          ))}
        </Section>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={filter.pinnedOnly} onCheckedChange={(v) => patch({ pinnedOnly: v === true })} />
          只看置顶
        </label>
        {count > 0 && (
          <Button size="sm" variant="ghost" className="self-start" onClick={() => onChange(EMPTY_FILTER)}>
            清空筛选
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}
