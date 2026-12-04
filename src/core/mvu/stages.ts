/**
 * 按变量分阶段：根据 MVU 变量（stat_data）的值输出不同内容，生成「提示词模板」插件（ST-Prompt-Template）的 EJS 代码。
 *
 * 生成的结构：
 *   <%_ if (getvar('stat_data.好感度') >= 80) { _%>
 *   …
 *   <%_ } else if (…) { _%>
 *   …
 *   <%_ } else { _%>
 *   …
 *   <%_ } _%>
 *
 * 条件从上到下判断，先满足的先输出。模拟用同样的 JS 比较规则，不需要真的执行 EJS。
 */
import type { JsonValue } from '../render/initvar'

export type StageOp = 'gte' | 'gt' | 'lte' | 'lt' | 'eq' | 'neq' | 'range'

export interface VarStage {
  op: StageOp
  value: string
  /** 区间的上界（不含），只有 range 用 */
  to?: string
  content: string
}

export interface StageBlock {
  /** stat_data 下的路径，如 好感度、艾琳.好感度、好感度[0] */
  path: string
  stages: VarStage[]
  /** 都不满足时输出的内容，空字符串表示什么也不输出 */
  fallback: string
}

export const STAGE_OPS: Array<{ value: StageOp; label: string; hint: string }> = [
  { value: 'gte', label: '≥', hint: '大于等于' },
  { value: 'gt', label: '>', hint: '大于' },
  { value: 'lte', label: '≤', hint: '小于等于' },
  { value: 'lt', label: '<', hint: '小于' },
  { value: 'eq', label: '=', hint: '等于' },
  { value: 'neq', label: '≠', hint: '不等于' },
  { value: 'range', label: '区间', hint: '大于等于前一个数、小于后一个数' },
]

export interface StatVariable {
  path: string
  value: string | number | boolean
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 拼路径：普通键用点，带点、方括号、引号的键用 ["键"] */
function joinPath(base: string, key: string): string {
  if (/^[^.[\]'"\s]+$/.test(key)) return base ? `${base}.${key}` : key
  return `${base}[${JSON.stringify(key)}]`
}

/**
 * 列出 stat_data 里能用来分阶段的变量：数字、文字、布尔。
 * MVU 旧格式的 [值, 描述] 取第 0 项（路径写成 好感度[0]）；跳过 $、_ 开头的键（MVU 的元数据）。
 */
export function listStatVariables(stat: unknown, limit = 300): StatVariable[] {
  const out: StatVariable[] = []
  const walk = (value: unknown, path: string) => {
    if (out.length >= limit) return
    if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
      if (path) out.push({ path, value })
      return
    }
    if (Array.isArray(value)) {
      const [first, second] = value
      if (value.length === 2 && typeof second === 'string' && (typeof first === 'number' || typeof first === 'string' || typeof first === 'boolean')) {
        out.push({ path: `${path}[0]`, value: first })
      }
      return
    }
    if (!isPlainObject(value)) return
    for (const [key, child] of Object.entries(value)) {
      if (key.startsWith('$') || key.startsWith('_')) continue
      walk(child, joinPath(path, key))
    }
  }
  walk(stat, '')
  return out
}

/** 按路径取值（支持 a.b、a[0]、a["b.c"]），模拟时用来读 initvar 里的当前值 */
export function getByPath(root: unknown, path: string): JsonValue | undefined {
  const keys: string[] = []
  for (const m of path.matchAll(/\[\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\d+)\s*\]|([^.[\]]+)/g)) {
    if (m[2] !== undefined) keys.push(m[2])
    else if (m[1].startsWith('"')) keys.push(JSON.parse(m[1]) as string)
    else if (m[1].startsWith("'")) keys.push(m[1].slice(1, -1).replace(/\\(.)/g, '$1'))
    else keys.push(m[1])
  }
  let cur: unknown = root
  for (const key of keys) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[key]
  }
  return cur as JsonValue | undefined
}

/** 输入框里的值按 JS 字面量理解：数字、true/false，其余当文字 */
export function parseLiteral(raw: string): number | boolean | string {
  const text = raw.trim()
  if (text === 'true') return true
  if (text === 'false') return false
  if (text !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text)) return Number(text)
  return raw
}

function jsLiteral(raw: string): string {
  const value = parseLiteral(raw)
  if (typeof value === 'string') return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`
  return String(value)
}

export function getterFor(path: string): string {
  const full = `stat_data.${path.trim()}`.replace(/\.\[/g, '[')
  return `getvar('${full.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}')`
}

function conditionFor(getter: string, stage: VarStage): string {
  const a = jsLiteral(stage.value)
  const loose = typeof parseLiteral(stage.value) === 'number'
  switch (stage.op) {
    case 'gte':
      return `${getter} >= ${a}`
    case 'gt':
      return `${getter} > ${a}`
    case 'lte':
      return `${getter} <= ${a}`
    case 'lt':
      return `${getter} < ${a}`
    case 'eq':
      // 数字用 ==，变量里存成 "50" 也能比上
      return `${getter} ${loose ? '==' : '==='} ${a}`
    case 'neq':
      return `${getter} ${loose ? '!=' : '!=='} ${a}`
    case 'range':
      return `${getter} >= ${a} && ${getter} < ${jsLiteral(stage.to ?? '')}`
  }
}

function withNewline(text: string): string {
  return text.endsWith('\n') ? text : `${text}\n`
}

/** 生成 EJS；没有任何分段时返回空字符串 */
export function buildStageTemplate(block: StageBlock): string {
  if (!block.path.trim() || block.stages.length === 0) return ''
  const getter = getterFor(block.path)
  let out = ''
  block.stages.forEach((stage, i) => {
    out += `<%_ ${i === 0 ? 'if' : '} else if'} (${conditionFor(getter, stage)}) { _%>\n`
    if (stage.content) out += withNewline(stage.content)
  })
  if (block.fallback) out += `<%_ } else { _%>\n${withNewline(block.fallback)}`
  out += '<%_ } _%>'
  return out
}

/* oxlint-disable eqeqeq -- 模拟要和生成的 EJS 一样用 JS 的宽松比较 */
function matches(value: unknown, stage: VarStage): boolean {
  const a = parseLiteral(stage.value) as never
  const v = value as never
  switch (stage.op) {
    case 'gte':
      return v >= a
    case 'gt':
      return v > a
    case 'lte':
      return v <= a
    case 'lt':
      return v < a
    case 'eq':
      return typeof a === 'number' ? v == a : v === a
    case 'neq':
      return typeof a === 'number' ? v != a : v !== a
    case 'range':
      return v >= a && v < (parseLiteral(stage.to ?? '') as never)
  }
}
/* oxlint-enable eqeqeq */

/** 变量等于 value 时输出第几段；都不满足返回 -1（输出“其他情况”） */
export function pickStage(block: StageBlock, value: unknown): number {
  return block.stages.findIndex((stage) => matches(value, stage))
}

/** 检查明显的问题：比较的值没填、≥ 的阈值从小到大排（后面的永远轮不到） */
export function stageWarnings(block: StageBlock): string[] {
  const out: string[] = []
  if (!block.path.trim()) out.push('还没选变量')
  block.stages.forEach((stage, i) => {
    if (stage.value.trim() === '') out.push(`第 ${i + 1} 段没填比较的值`)
    if (stage.op === 'range' && (stage.to ?? '').trim() === '') out.push(`第 ${i + 1} 段的区间没填上界`)
  })
  for (let i = 0; i < block.stages.length; i++) {
    for (let j = 0; j < i; j++) {
      const earlier = block.stages[j]
      const later = block.stages[i]
      const x = parseLiteral(earlier.value)
      const y = parseLiteral(later.value)
      if (typeof x !== 'number' || typeof y !== 'number') continue
      const shadowed =
        (earlier.op === 'gte' && (later.op === 'gte' || later.op === 'gt') && y >= x) ||
        (earlier.op === 'gt' && later.op === 'gt' && y >= x) ||
        (earlier.op === 'lte' && (later.op === 'lte' || later.op === 'lt') && y <= x) ||
        (earlier.op === 'lt' && later.op === 'lt' && y <= x)
      if (shadowed) {
        out.push(`第 ${i + 1} 段会被第 ${j + 1} 段先接住，永远不会输出。条件从上到下判断，“≥”的阈值要从大到小排`)
        break
      }
    }
  }
  return out
}

/** 选了一个变量后的默认分段：数字分三档，布尔分是/否，文字按当前值 */
export function defaultStages(sample: string | number | boolean | undefined): VarStage[] {
  if (typeof sample === 'boolean') return [{ op: 'eq', value: 'true', content: '' }]
  if (typeof sample === 'string') return [{ op: 'eq', value: sample, content: '' }]
  return [
    { op: 'gte', value: '80', content: '' },
    { op: 'gte', value: '50', content: '' },
    { op: 'gte', value: '20', content: '' },
  ]
}
