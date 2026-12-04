/**
 * 从示例生成正则：在一段示例文字里标出“会变的部分”，其余当作固定文字，拼出查找正则和替换模板。
 *
 * - 变量（capture）：生成捕获组，替换模板里用 $1、$2 引用；
 * - 可变（skip）：会变但不需要的内容，只匹配不捕获；
 * - 匹配范围（range）：只用示例里的一段生成正则，范围外的文字不参与。
 *
 * 变量按示例内容选匹配方式：纯数字用数字匹配，多行用 [\s\S]，单行用 [^\n]；
 * 后面没有固定文字时改用贪婪匹配，否则懒惰匹配会匹配到空串。
 */

export type SampleMarkKind = 'capture' | 'skip'

export interface SampleMark {
  start: number
  end: number
  kind: SampleMarkKind
}

export interface SampleRange {
  start: number
  end: number
}

export interface SampleRegexOptions {
  /** 只用示例里的这一段；不填用整段 */
  range?: SampleRange | null
  /** 连续空白匹配任意数量的空白（AI 输出的空格、换行常常不固定） */
  looseSpace?: boolean
}

export interface SampleGroup {
  /** $n 的 n */
  index: number
  /** 示例里这个变量的内容 */
  sample: string
  /** 从前面的文字猜的名字，如“好感度: 50”里 50 的名字是“好感度” */
  label: string
}

export interface SampleRegexResult {
  /** /pattern/g 形式，可以直接填进 ST 正则的查找框 */
  findRegex: string
  groups: SampleGroup[]
  /** 保留原文，变量换成 $n（可变部分去掉） */
  keepTemplate: string
  /** 每个变量一行的简单 HTML 卡片 */
  htmlTemplate: string
  warnings: string[]
}

const NUMBER = /^[-+]?\d+(?:\.\d+)?$/

function escapeLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

function literalPattern(text: string, looseSpace: boolean): string {
  if (!looseSpace) return escapeLiteral(text)
  return text
    .split(/(\s+)/)
    .map((part, i) => (i % 2 === 1 ? '\\s*' : escapeLiteral(part)))
    .join('')
}

function variablePattern(sample: string, last: boolean): string {
  if (NUMBER.test(sample)) return '[-+]?\\d+(?:\\.\\d+)?'
  const body = sample.includes('\n') ? '[\\s\\S]' : '[^\\n]'
  return last ? `${body}*` : `${body}*?`
}

/** 从变量前面同一行的文字猜名字：去掉 HTML 标签和结尾的冒号、等号、括号，取最后一段 */
export function guessLabel(before: string): string {
  const line = before.slice(before.lastIndexOf('\n') + 1).replace(/<[^>]*>/g, ' ')
  const trimmed = line.replace(/[\s:：=＝\-—|｜>》】\])）(（[【《<]+$/, '')
  const parts = trimmed.split(/[\s>|｜,，;；、【[（(《<]+/).filter(Boolean)
  const tail = parts[parts.length - 1] ?? ''
  return tail.length > 12 ? tail.slice(-12) : tail
}

/** 整理标记：裁到范围内、去掉空的和与前面重叠的，按位置排序 */
export function normalizeMarks(marks: SampleMark[], range: SampleRange): SampleMark[] {
  const sorted = marks
    .map((m) => ({ ...m, start: Math.max(m.start, range.start), end: Math.min(m.end, range.end) }))
    .filter((m) => m.end > m.start)
    .sort((a, b) => a.start - b.start || b.end - a.end)
  const out: SampleMark[] = []
  for (const m of sorted) {
    const prev = out[out.length - 1]
    if (prev && m.start < prev.end) continue
    out.push(m)
  }
  return out
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)
}

export function buildRegexFromSample(sample: string, marks: SampleMark[], options: SampleRegexOptions = {}): SampleRegexResult {
  const looseSpace = options.looseSpace ?? true
  const range = options.range && options.range.end > options.range.start ? options.range : { start: 0, end: sample.length }
  const list = normalizeMarks(marks, range)
  const warnings: string[] = []

  let pattern = ''
  let keep = ''
  const groups: SampleGroup[] = []
  let cursor = range.start

  list.forEach((mark, i) => {
    const literal = sample.slice(cursor, mark.start)
    pattern += literalPattern(literal, looseSpace)
    keep += literal

    const text = sample.slice(mark.start, mark.end)
    const next = list[i + 1]
    const literalAfter = sample.slice(mark.end, next ? next.start : range.end)
    const last = !next && literalAfter.trim() === ''
    if (next && literalAfter === '') {
      warnings.push(`「${text.slice(0, 10)}」和后面的标记之间没有固定文字，前一个可能只匹配到空内容`)
    }
    const body = variablePattern(text, last)
    if (mark.kind === 'capture') {
      pattern += `(${body})`
      const index = groups.length + 1
      keep += `$${index}`
      groups.push({ index, sample: text, label: guessLabel(sample.slice(range.start, mark.start)) || `变量${index}` })
    } else {
      pattern += body
    }
    cursor = mark.end
  })

  const tail = sample.slice(cursor, range.end)
  pattern += literalPattern(tail, looseSpace)
  keep += tail

  if (!sample.slice(range.start, range.end).trim()) warnings.push('示例是空的')
  else if (list.length === 0) warnings.push('还没有标记会变的内容，生成的正则只能匹配一模一样的文字')
  if (groups.length > 9) warnings.push('变量超过 9 个，ST 的 $10 及以后可能被当成 $1 加 0，建议减少变量')

  const rows = groups.map((g) => `  <div><b>${escapeHtml(g.label)}</b>：$${g.index}</div>`)
  const htmlTemplate = [
    '<div style="border:1px solid #8884;border-radius:8px;padding:8px 12px;margin:4px 0;line-height:1.6">',
    ...(rows.length ? rows : ['  <div>{{match}}</div>']),
    '</div>',
  ].join('\n')

  return { findRegex: `/${pattern}/g`, groups, keepTemplate: keep, htmlTemplate, warnings }
}

/** 从示例里猜个正则名：优先用第一个 XML 标签名，否则取开头几个字 */
export function guessScriptName(sample: string, range?: SampleRange | null): string {
  const text = range ? sample.slice(range.start, range.end) : sample
  const tag = text.match(/<([A-Za-z一-龥][\w一-龥-]*)[^>]*>/)
  if (tag) return `${tag[1]} 美化`
  const head = text.trim().split('\n')[0].slice(0, 12)
  return head ? `${head} 美化` : '示例生成的正则'
}
