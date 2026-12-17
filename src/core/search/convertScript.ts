/**
 * 酒馆助手脚本的简繁转换。脚本是 JS 代码，只转注释和给人看的文字（界面、提示、说明），
 * 和变量数据打交道的部分保持原样——[initvar] 默认不转换，脚本里的写法要和它对得上：
 * - 代码里的中文标识符：变量名、属性名、对象键（data.好感度、{ 好感度: … }、data['好感度']）；
 * - zod 的 z.enum / z.literal 的取值和 .prefault / .default 的默认值；
 * - 和变量名、变量取值一模一样的字符串（'好感度'、'未触发'），带变量名的路径（'角色.好感度'、stat_data.xxx）；
 *   变量名和取值从 [initvar]、角色变量、脚本变量和所有脚本的对象键、枚举值、默认值里收集；
 * - 按钮名：酒馆助手按名字派发按钮事件，脚本里写的按钮名改了就收不到。
 *
 * 用 CodeMirror 自带的 lezer JS 解析器分出注释、字符串、模板字符串和标识符；解析不了的地方当普通文字转换。
 */
import { javascriptLanguage } from '@codemirror/lang-javascript'
import type { CharacterCardV3 } from '../card/types'
import { initVariablesFromBook } from '../render/initvar'
import { flattenScripts, readHelper } from '../tavern-helper/scripts'
import type { TextRange } from './convert'
import type { TextSlot } from './search'

type Tree = ReturnType<typeof javascriptLanguage.parser.parse>
type SyntaxNode = Tree['topNode']

const HAN = /\p{Script=Han}/u
/** 标识符节点：变量名、属性名、对象键、私有字段、标签 */
const IDENTIFIERS = new Set(['VariableName', 'VariableDefinition', 'PropertyName', 'PropertyDefinition', 'PrivatePropertyName', 'PrivatePropertyDefinition', 'Label'])
/** 参数是变量取值的方法：zod 的枚举、字面量和默认值 */
const VALUE_METHODS = new Set(['enum', 'nativeEnum', 'literal', 'prefault', 'default', 'catch'])
/** 变量路径：stat_data.角色.好感度、stat_data['好感度'] */
const STAT_PATH = /\bstat_data(?:\??\.[\p{L}\p{N}_$]+|\[[^\]\n]*\])+/gu

export interface ScriptVocabulary {
  /** 变量名：对象键、代码里的中文标识符、[initvar] 等变量数据的键 */
  names: Set<string>
  /** 变量取值：[initvar] 等变量数据里的字符串、zod 枚举值和默认值 */
  values: Set<string>
  buttons: Set<string>
}

function addHan(set: Set<string>, text: string): void {
  if (HAN.test(text)) set.add(text)
}

/** 字符串是不是对象键或下标：{ '好感度': 1 }、data['好感度'] */
function isKeyString(node: SyntaxNode): boolean {
  const parent = node.parent?.name
  if (parent === 'MemberExpression') return true
  return parent === 'Property' && (!node.prevSibling || node.prevSibling.name === '[')
}

/** 字符串作为参数时所在调用的方法名，如 z.enum(['甲', '乙']) 里的字符串得到 enum */
function calledMethod(node: SyntaxNode, code: string): string | undefined {
  let p = node.parent
  while (p && p.name !== 'ArgList') p = p.parent
  const callee = p?.parent?.name === 'CallExpression' ? p.parent.firstChild : null
  const prop = callee?.name === 'MemberExpression' ? callee.lastChild : null
  return prop?.name === 'PropertyName' ? code.slice(prop.from, prop.to) : undefined
}

/** 引号里的内容 */
function stringText(code: string, node: { from: number; to: number }): string {
  return code.slice(node.from + 1, node.to - 1)
}

/** 收集一个脚本里的变量名（中文标识符、对象键）和变量取值（枚举值、默认值） */
function scanScript(code: string, tree: Tree, vocab: ScriptVocabulary): void {
  tree.iterate({
    enter(ref) {
      if (IDENTIFIERS.has(ref.name)) {
        addHan(vocab.names, code.slice(ref.from, ref.to))
      } else if (ref.name === 'String') {
        const text = stringText(code, ref)
        if (isKeyString(ref.node)) addHan(vocab.names, text)
        else if (VALUE_METHODS.has(calledMethod(ref.node, code) ?? '')) addHan(vocab.values, text)
      }
    },
  })
}

/** 收集变量数据（[initvar]、角色变量）里的键和字符串值 */
function scanData(value: unknown, vocab: ScriptVocabulary): void {
  if (typeof value === 'string') addHan(vocab.values, value)
  else if (Array.isArray(value)) value.forEach((v) => scanData(v, vocab))
  else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      addHan(vocab.names, key)
      scanData(v, vocab)
    }
  }
}

/** 一段文字是不是变量名、变量取值、按钮名或带变量名的路径 */
function isVariableText(text: string, vocab: ScriptVocabulary): boolean {
  const t = text.trim()
  if (!HAN.test(t)) return false
  if (vocab.names.has(t) || vocab.values.has(t) || vocab.buttons.has(t)) return true
  if (/\s/.test(t)) return false
  return t.split(/[.?[\]'"]+/).some((s) => vocab.names.has(s))
}

/** 一个脚本里不能转换的区间 */
function protectedRanges(code: string, tree: Tree, vocab: ScriptVocabulary): TextRange[] {
  const ranges: TextRange[] = []
  const keepIf = (from: number, to: number, cond: boolean) => cond && ranges.push([from, to])
  tree.iterate({
    enter(ref) {
      if (IDENTIFIERS.has(ref.name)) {
        keepIf(ref.from, ref.to, HAN.test(code.slice(ref.from, ref.to)))
      } else if (ref.name === 'String') {
        const text = stringText(code, ref)
        if (!HAN.test(text)) return
        const method = calledMethod(ref.node, code)
        keepIf(ref.from, ref.to, isKeyString(ref.node) || VALUE_METHODS.has(method ?? '') || isVariableText(text, vocab))
      } else if (ref.name === 'TemplateString') {
        // 插值之间的文字片段；插值里的代码继续往下遍历
        let pos = ref.from + 1
        for (let child = ref.node.firstChild; child; child = child.nextSibling) {
          if (child.name !== 'Interpolation') continue
          keepIf(pos, child.from, isVariableText(code.slice(pos, child.from), vocab))
          pos = child.to
        }
        keepIf(pos, ref.to - 1, isVariableText(code.slice(pos, ref.to - 1), vocab))
      }
    },
  })
  for (const m of code.matchAll(STAT_PATH)) ranges.push([m.index, m.index + m[0].length])
  return ranges
}

/**
 * 给简繁转换用：先从整张卡收集变量名和取值，返回的函数对脚本代码槽给出不转换的区间，其他槽返回 undefined。
 */
export function createScriptProtector(card: CharacterCardV3): (slot: TextSlot) => TextRange[] | undefined {
  const vocab: ScriptVocabulary = { names: new Set(), values: new Set(), buttons: new Set() }
  const trees = new Map<string, Tree>()
  const parse = (code: string) => {
    let tree = trees.get(code)
    if (!tree) trees.set(code, (tree = javascriptLanguage.parser.parse(code)))
    return tree
  }

  const view = readHelper(card.data.extensions ?? {})
  for (const script of flattenScripts(view.nodes)) {
    scanScript(script.content, parse(script.content), vocab)
    scanData(script.data, vocab)
    script.buttons.forEach((b) => addHan(vocab.buttons, b.name))
  }
  scanData(view.variables, vocab)
  scanData(initVariablesFromBook(card.data.character_book).data, vocab)

  return (slot) => (slot.isCode ? protectedRanges(slot.text, parse(slot.text), vocab) : undefined)
}
