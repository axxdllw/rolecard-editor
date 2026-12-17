/**
 * 全卡文字转换（简繁转换等）：每个文本槽整体转换一遍，再把改动切成一处处“命中”，
 * 交给查找替换同一套勾选、应用、整批撤销流程。
 *
 * 转换器（如 OpenCC）不改换行，所以按行对齐：
 * - 长度不变的行（逐字转换）逐字比较，挨得近的改动合成一处；
 * - 长度变了的行（词语转换，如 内存→記憶體）按字符差异切分，太长的行整段算一处。
 */
import { diffChars } from 'diff'
import type { SearchHit, TextSlot } from './search'

export type TextConverter = (text: string) => string

export interface ConvertedHit {
  hit: SearchHit
  replacement: string
}

/**
 * 默认不转换的部分：EJS 代码（getvar 的变量路径）和 {{…}} 宏（{{getvar::好感度}} 等）。
 * 变量名要和 [initvar]、脚本里的写法一致，转了就对不上。
 */
export const PROTECT_CODE = /<%[\s\S]*?%>|\{\{[\s\S]*?\}\}/g

/** MVU 变量相关的世界书条目（初始变量、更新规则），里面的中文多半是变量名 */
export const VARIABLE_ENTRY = /\[(?:initvar|mvu_update|mvu_plot)\]/i

/** 文本里的一段 [start, end) */
export type TextRange = [number, number]

/** 只转换 protect 匹配不到、也不在 ranges 里的部分 */
export function convertOutside(text: string, convert: TextConverter, protect?: RegExp, ranges: TextRange[] = []): string {
  const kept = [...ranges]
  if (protect) {
    const re = new RegExp(protect.source, protect.flags.includes('g') ? protect.flags : `${protect.flags}g`)
    for (const m of text.matchAll(re)) kept.push([m.index, m.index + m[0].length])
  }
  if (kept.length === 0) return convert(text)
  kept.sort((a, b) => a[0] - b[0])
  let out = ''
  let last = 0
  for (const [start, end] of kept) {
    if (end <= last) continue
    if (start > last) out += convert(text.slice(last, start))
    out += text.slice(Math.max(start, last), end)
    last = end
  }
  return out + convert(text.slice(last))
}

interface Change {
  start: number
  end: number
  text: string
}

/** 两处改动之间隔着不超过这么多个没变的字（且不跨行）就合成一处，免得一句话拆成十几条 */
const JOIN_GAP = 6
const CONTEXT = 16
/** 长度变了的行超过这个长度就不逐字比较，整段算一处 */
const DIFF_LINE_LIMIT = 4000

function trimmedChange(before: string, after: string, offset: number): Change[] {
  let head = 0
  while (head < before.length && head < after.length && before[head] === after[head]) head++
  let tail = 0
  while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++
  return [{ start: offset + head, end: offset + before.length - tail, text: after.slice(head, after.length - tail) }]
}

function lineChanges(before: string, after: string, offset: number): Change[] {
  if (before === after) return []
  const out: Change[] = []
  if (before.length === after.length) {
    for (let i = 0; i < before.length; i++) {
      if (before[i] === after[i]) continue
      const last = out[out.length - 1]
      if (last && last.end === offset + i) {
        last.end++
        last.text += after[i]
      } else {
        out.push({ start: offset + i, end: offset + i + 1, text: after[i] })
      }
    }
    return out
  }
  if (before.length + after.length > DIFF_LINE_LIMIT) return trimmedChange(before, after, offset)
  let pos = 0
  let current: Change | null = null
  for (const part of diffChars(before, after)) {
    if (part.added) {
      current ??= { start: offset + pos, end: offset + pos, text: '' }
      current.text += part.value
    } else if (part.removed) {
      current ??= { start: offset + pos, end: offset + pos, text: '' }
      pos += part.value.length
      current.end = offset + pos
    } else {
      if (current) out.push(current)
      current = null
      pos += part.value.length
    }
  }
  if (current) out.push(current)
  return out
}

/** 合并挨得近、不跨行的改动 */
function joinChanges(text: string, changes: Change[]): Change[] {
  const out: Change[] = []
  for (const c of changes) {
    const last = out[out.length - 1]
    if (last) {
      const gap = text.slice(last.end, c.start)
      if (gap.length <= JOIN_GAP && !gap.includes('\n')) {
        last.text += gap + c.text
        last.end = c.end
        continue
      }
    }
    out.push({ ...c })
  }
  return out
}

/** 计算一个文本转换后的改动位置（相对原文） */
export function textChanges(before: string, after: string): Change[] {
  if (before === after) return []
  const a = before.split('\n')
  const b = after.split('\n')
  if (a.length !== b.length) return trimmedChange(before, after, 0)
  const changes: Change[] = []
  let offset = 0
  a.forEach((line, i) => {
    changes.push(...lineChanges(line, b[i], offset))
    offset += line.length + 1
  })
  return joinChanges(before, changes)
}

/**
 * 把每个文本槽转换后的改动列成命中，命中的 id 带上前缀，和其他命中区分。
 * protect 匹配到的部分不转换；protectRanges 可以给某些槽（如脚本代码）额外指定不转换的区间。
 */
export function planConversion(
  slots: TextSlot[],
  convert: TextConverter,
  { protect, protectRanges, idPrefix = 'cv:' }: { protect?: RegExp; protectRanges?: (slot: TextSlot) => TextRange[] | undefined; idPrefix?: string } = {},
): ConvertedHit[] {
  const out: ConvertedHit[] = []
  slots.forEach((slot, slotIndex) => {
    const converted = convertOutside(slot.text, convert, protect, protectRanges?.(slot))
    for (const c of textChanges(slot.text, converted)) {
      out.push({
        hit: {
          id: `${idPrefix}${slotIndex}:${c.start}`,
          slotIndex,
          path: slot.path,
          label: slot.label,
          group: slot.group,
          isKey: slot.isKey === true,
          start: c.start,
          end: c.end,
          match: slot.text.slice(c.start, c.end),
          before: slot.text.slice(Math.max(0, c.start - CONTEXT), c.start),
          after: slot.text.slice(c.end, c.end + CONTEXT),
        },
        replacement: c.text,
      })
    }
  })
  return out
}
