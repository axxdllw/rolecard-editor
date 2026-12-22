import { useCallback, useEffect, useState } from 'react'
import type { DocStore } from './docStore'
import { createUndoScope } from './undoScope'

/** 按 React 认得的方式改输入框的内容：直接赋值会被 React 当成没变，不触发 onChange */
function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * 撤销/重做快捷键的归属（规则见 undoScope.ts）。
 * 返回的函数在按下快捷键时调用：返回 true 表示已经在输入框里处理了，不用再动文档。
 */
export function useUndoScope<T>(store: DocStore<T>): (e: KeyboardEvent) => boolean {
  const [scope] = useState(() => createUndoScope(() => store.getState().version))
  useEffect(() => {
    const before = (e: Event) => scope.beforeInput(e.target)
    // window 的冒泡阶段最后执行，这时 React 的 onChange 已经跑完
    const after = (e: Event) => scope.afterInput(e.target)
    window.addEventListener('beforeinput', before, true)
    window.addEventListener('input', after)
    return () => {
      window.removeEventListener('beforeinput', before, true)
      window.removeEventListener('input', after)
    }
  }, [scope])
  return useCallback(
    (e: KeyboardEvent) => {
      const route = scope.route(e.target, e.key.toLowerCase() === 'z' && !e.shiftKey ? 'undo' : 'redo')
      if (route === 'doc') return false
      if (route === 'editor') return true
      e.preventDefault()
      if (route !== 'none') setInputValue(e.target as HTMLInputElement | HTMLTextAreaElement, route.value)
      return true
    },
    [scope],
  )
}
