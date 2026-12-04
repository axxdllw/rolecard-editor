import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { isChipOn, PROFILE_SECTIONS, renderProfile, toggleChip, type ProfileField, type ProfileFormat, type ProfileValues } from '@/core/card/profile'
import { cn } from '@/lib/utils'

function FieldRow({ field, value, onChange }: { field: ProfileField; value: string; onChange: (value: string) => void }) {
  const id = `profile-${field.key}`
  const placeholder = field.placeholder ?? (field.single ? '点下面的词，或直接填写' : field.list || field.presets ? '点下面的词，或直接填写（多个用顿号分隔）' : '')
  return (
    <div className="grid gap-1 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:items-start">
      <Label htmlFor={id} className="text-xs sm:pt-2">
        {field.label}
      </Label>
      <div className="flex min-w-0 flex-col gap-1.5">
        {field.multiline ? (
          <Textarea id={id} rows={2} className="min-h-14 text-sm" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <Input id={id} className="h-8" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
        )}
        {field.presets?.map((group, i) => (
          <div key={group.label ?? i} className="flex flex-wrap items-center gap-1">
            {group.label && <span className="mr-0.5 text-[11px] text-muted-foreground">{group.label}</span>}
            {group.items.map((item) => {
              const on = isChipOn(value, item, field.single)
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange(toggleChip(value, item, field.single))}
                  className={cn(
                    'rounded-full border px-2 py-0.5 text-xs transition',
                    on ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {item}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * 快速设定：勾选要写的栏目，常用字段点候选词填写，按描述写法实时生成描述。
 * 姓名跟着上面填的角色名走，这里不单独填。
 */
export function QuickProfile({
  format,
  name,
  sections,
  onSectionsChange,
  values,
  onValuesChange,
}: {
  format: ProfileFormat
  name: string
  sections: string[]
  onSectionsChange: (sections: string[]) => void
  values: ProfileValues
  onValuesChange: (values: ProfileValues) => void
}) {
  const active = PROFILE_SECTIONS.filter((s) => sections.includes(s.id))
  const preview = renderProfile(format, sections, { ...values, name })

  const toggleSection = (id: string) =>
    onSectionsChange(sections.includes(id) ? sections.filter((s) => s !== id) : PROFILE_SECTIONS.map((s) => s.id).filter((s) => s === id || sections.includes(s)))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">要写哪些栏目</span>
        <div className="flex flex-wrap gap-1.5">
          {PROFILE_SECTIONS.map((s) => {
            const on = sections.includes(s.id)
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleSection(s.id)}
                className={cn(
                  'rounded-md border px-2 py-1 text-xs transition',
                  on ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {s.label}
              </button>
            )
          })}
        </div>
      </div>

      {active.map((section) => {
        const fields = section.fields.filter((f) => f.key !== 'name')
        if (fields.length === 0) return null
        return (
          <div key={section.id} className="flex flex-col gap-2.5 rounded-lg border p-2.5">
            <span className="text-xs font-medium">{section.label}</span>
            {fields.map((field) => (
              <FieldRow key={field.key} field={field} value={values[field.key] ?? ''} onChange={(v) => onValuesChange({ ...values, [field.key]: v })} />
            ))}
          </div>
        )
      })}

      {active.length > 0 && (
        <details className="rounded-lg bg-muted/40 p-2.5">
          <summary className="cursor-pointer text-xs text-muted-foreground">描述预览（没填的地方留空，建卡后接着写）</summary>
          <pre className="mt-2 max-h-56 overflow-auto rounded-md border bg-background p-2 text-xs whitespace-pre-wrap">{preview}</pre>
        </details>
      )}
    </div>
  )
}
