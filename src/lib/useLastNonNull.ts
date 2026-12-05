import { useState } from 'react'

/**
 * 记住最后一次非空的值。对话框用“值为 null 即关闭”控制开关时，
 * 关闭动画期间还能显示原来的内容，不会闪成空的。
 */
export function useLastNonNull<T>(value: T | null | undefined): T | null {
  const [last, setLast] = useState<T | null>(value ?? null)
  if (value != null && value !== last) setLast(value)
  return value ?? last
}
