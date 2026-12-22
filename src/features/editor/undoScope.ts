/**
 * 判断撤销/重做快捷键该归谁：文档的撤销记录，还是正在打字的输入框自己。
 *
 * 编辑页会在全局拦下 Ctrl+Z，但页面上还有不属于文档的输入框（改名向导、AI 助手、搜索框……）。
 * 规则是撤销最近的那次改动：在这种输入框里打完字，文档之后没再变过，就撤销输入框里的字；
 * 文档之后又变过（比如按回车应用了），就撤销文档。
 * 输入框属不属于文档不用逐个标记，看打字时文档有没有跟着变就知道。
 *
 * 输入框的历史由这里自己记，不能交给浏览器：浏览器的撤销记录是整个页面共用的，
 * 这个输入框没得撤销时会接着撤销别的输入框，把文档里的字段改掉。
 */

/** 只用到输入框的这几个成员 */
interface TextInputLike {
  value: string
  closest: (selector: string) => unknown
  matches: (selector: string) => boolean
}

interface HistoryStep {
  value: string
  time: number
}

interface LocalInput {
  /** 最近一次打字（或撤销）时的文档版本 */
  version: number
  past: HistoryStep[]
  future: string[]
}

export type UndoAction = 'undo' | 'redo'

/**
 * - doc：撤销文档
 * - editor：交给编辑器自己处理（自己记撤销的草稿编辑器）
 * - none：什么都不做
 * - 对象：把输入框的内容换成 value
 */
export type UndoRoute = 'doc' | 'editor' | 'none' | { value: string }

export interface UndoScope {
  /** 输入框的内容改变之前调用（beforeinput） */
  beforeInput: (target: EventTarget | null) => void
  /** 改变之后、页面处理完时调用（input），看文档有没有跟着变 */
  afterInput: (target: EventTarget | null) => void
  /** 在 target 上按了撤销或重做 */
  route: (target: EventTarget | null, action: UndoAction) => UndoRoute
}

/** 连续打字合并成一步，和文档的撤销一致 */
const MERGE_WINDOW = 1500
const MAX_STEPS = 100

function asElement(target: EventTarget | null): TextInputLike | null {
  const el = target as TextInputLike | null
  return typeof el?.closest === 'function' ? el : null
}

const isTextInput = (el: TextInputLike) => el.matches('input, textarea')

export function createUndoScope(getVersion: () => number, now: () => number = Date.now): UndoScope {
  /** 不属于文档的输入框的历史；'doc' 表示打字会直接改文档 */
  const inputs = new WeakMap<TextInputLike, LocalInput | 'doc'>()
  let pending: { el: TextInputLike; value: string; version: number } | null = null
  return {
    beforeInput: (target) => {
      const el = asElement(target)
      pending = el && isTextInput(el) ? { el, value: el.value, version: getVersion() } : null
    },

    afterInput: (target) => {
      const before = pending
      pending = null
      if (!before || asElement(target) !== before.el) return
      const { el, value } = before
      const version = getVersion()
      if (version !== before.version) {
        inputs.set(el, 'doc')
        return
      }
      const known = inputs.get(el)
      const local: LocalInput = known && known !== 'doc' ? known : { version, past: [], future: [] }
      const last = local.past.at(-1)
      const time = now()
      if (last && local.version === version && local.future.length === 0 && time - last.time < MERGE_WINDOW) last.time = time
      else local.past = [...local.past, { value, time }].slice(-MAX_STEPS)
      local.future = []
      local.version = version
      inputs.set(el, local)
    },

    route: (target, action) => {
      const el = asElement(target)
      if (!el) return 'doc'
      // 自己记撤销的草稿编辑器（TextEditor 的 ownHistory）
      if (el.closest('[data-own-undo]')) return 'editor'
      // 正文编辑器（CodeMirror）的内容都直接写进文档
      if (!isTextInput(el)) return 'doc'
      const local = inputs.get(el)
      // 还没打过字：弹窗里的输入框不去动弹窗后面的文档
      if (!local) return el.closest('[role=dialog]') ? 'none' : 'doc'
      if (local === 'doc' || local.version !== getVersion()) return 'doc'
      if (action === 'undo') {
        const step = local.past.pop()
        if (!step) return 'none'
        local.future.push(el.value)
        return { value: step.value }
      }
      const value = local.future.pop()
      if (value === undefined) return 'none'
      // 时间记成 0：重做之后再打字另算一步
      local.past.push({ value: el.value, time: 0 })
      return { value }
    },
  }
}
