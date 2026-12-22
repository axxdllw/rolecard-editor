/**
 * 自动保存：内容变化后停顿一会儿写入；页面隐藏或组件卸载时立即保存。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DocStore } from './docStore'

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error'

export interface Autosave {
  status: SaveStatus
  /** 马上保存还没保存的改动 */
  flush: () => Promise<void>
  /** 有没有还没写进库里的改动 */
  isDirty: () => boolean
}

/**
 * 自动保存：内容变化后停顿 delay 毫秒写入；页面隐藏或组件卸载时立即保存。
 */
export function useAutosave<T>(store: DocStore<T>, save: (doc: T) => Promise<void>, delay = 600): Autosave {
  const [status, setStatus] = useState<SaveStatus>('saved')
  const saveRef = useRef(save)
  const flushRef = useRef<() => Promise<void>>(() => Promise.resolve())
  const dirtyRef = useRef<() => boolean>(() => false)
  useEffect(() => {
    saveRef.current = save
  })

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let savedVersion = store.getState().version
    /** 已经排进队列的版本 */
    let queuedVersion = savedVersion
    let queue: Promise<void> = Promise.resolve()

    // 保存一个接一个执行；doc 在排队时就取好，卸载后编辑器换成别的内容也不受影响
    const flush = () => {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      const { doc, version } = store.getState()
      if (!doc || version === queuedVersion) return queue
      queuedVersion = version
      setStatus('saving')
      queue = queue
        .then(() => saveRef.current(doc))
        .then(() => {
          savedVersion = version
          setStatus(store.getState().version === version ? 'saved' : 'pending')
        })
        .catch((error) => {
          console.error('保存失败', error)
          // 下次再试
          if (queuedVersion === version) queuedVersion = savedVersion
          setStatus('error')
        })
      return queue
    }
    flushRef.current = flush
    dirtyRef.current = () => store.getState().version !== savedVersion

    const unsubscribe = store.subscribe((state, prev) => {
      if (state.version === prev.version) return
      if (prev.doc === null || state.version === 0) {
        savedVersion = state.version
        queuedVersion = state.version
        setStatus('saved')
        return
      }
      setStatus('pending')
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void flush(), delay)
    })

    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)

    return () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
      void flush()
    }
  }, [store, delay])

  return { status, flush: useCallback(() => flushRef.current(), []), isDirty: useCallback(() => dirtyRef.current(), []) }
}
