import { describe, expect, it } from 'vitest'
import { createUndoScope } from '../../src/features/editor/undoScope'

type FakeInput = EventTarget & { value: string }

/** 只模拟用到的成员 */
function fakeElement(tag: 'input' | 'div', ancestors: string[] = []): FakeInput {
  return {
    value: '',
    matches: (selector: string) => selector.split(/,\s*/).includes(tag),
    closest: (selector: string) => (ancestors.includes(selector) ? {} : null),
  } as unknown as FakeInput
}

function setup() {
  const doc = { version: 0 }
  const clock = { time: 0 }
  const scope = createUndoScope(
    () => doc.version,
    () => clock.time,
  )
  /** 打字；bound 表示这个输入框直接改文档 */
  const type = (el: FakeInput, value: string, bound = false) => {
    scope.beforeInput(el)
    el.value = value
    if (bound) doc.version++
    scope.afterInput(el)
  }
  /** 按快捷键，像页面那样把结果写回输入框（写回只有 input 事件，没有 beforeinput） */
  const press = (el: FakeInput | null, action: 'undo' | 'redo' = 'undo') => {
    const route = scope.route(el, action)
    if (typeof route === 'object') {
      el!.value = route.value
      scope.afterInput(el)
      return route.value
    }
    return route
  }
  return { doc, clock, type, press }
}

describe('撤销快捷键归谁', () => {
  it('直接改文档的输入框：撤销文档', () => {
    const { type, press } = setup()
    const field = fakeElement('input')
    type(field, '作者', true)
    expect(press(field)).toBe('doc')
  })

  it('不属于文档的输入框：只撤销自己，撤完也不去动文档', () => {
    const { type, press } = setup()
    const author = fakeElement('input')
    const prompt = fakeElement('input')
    type(author, '作者', true)
    type(prompt, 'n')
    type(prompt, 'new')
    expect(press(prompt)).toBe('')
    expect(press(prompt)).toBe('none')
    expect(press(prompt, 'redo')).toBe('new')
    expect(press(prompt, 'redo')).toBe('none')
    // 焦点回到文档的输入框，照常撤销文档
    expect(press(author)).toBe('doc')
  })

  it('停顿之后再打字另算一步；撤销后再打字清掉重做', () => {
    const { clock, type, press } = setup()
    const el = fakeElement('input')
    type(el, 'a')
    type(el, 'ab')
    clock.time = 5000
    type(el, 'ab c')
    expect(press(el)).toBe('ab')
    type(el, 'ab d')
    expect(press(el, 'redo')).toBe('none')
    expect(press(el)).toBe('ab')
    expect(press(el)).toBe('')
  })

  it('打完字又应用到文档（比如标签输入按回车）：撤销文档', () => {
    const { doc, type, press } = setup()
    const tag = fakeElement('input')
    type(tag, 'tagA')
    doc.version++
    tag.value = ''
    expect(press(tag)).toBe('doc')
  })

  it('弹窗里还没打过字的输入框：不去动弹窗后面的文档；页面上的照常撤销文档', () => {
    const { press } = setup()
    expect(press(fakeElement('input', ['[role=dialog]']))).toBe('none')
    expect(press(fakeElement('input'))).toBe('doc')
  })

  it('正文编辑器在弹窗（全屏编辑）里也撤销文档；自己记撤销的草稿编辑器除外', () => {
    const { press } = setup()
    expect(press(fakeElement('div', ['[role=dialog]']))).toBe('doc')
    expect(press(fakeElement('div', ['[data-own-undo]']))).toBe('editor')
    expect(press(null)).toBe('doc')
  })
})
