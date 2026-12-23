/**
 * AI 请求用的 fetch，默认是浏览器直连。
 *
 * 网页版在中转站不放行跨域时会失败；桌面版（Tauri）启动时用 setAiFetch 换成原生 HTTP，没有跨域限制。
 * core 不感知运行平台，由入口负责注入。
 */
let current: typeof fetch = (input, init) => fetch(input, init)

export const aiFetch: typeof fetch = (input, init) => current(input, init)

export function setAiFetch(impl: typeof fetch) {
  current = impl
}

/**
 * 请求从哪里发出，决定连不上时怎么提示用户：
 * - web：网页版，可能遇到跨域
 * - https-web：用 https 打开的网页版，除了跨域，浏览器还会拦截 http:// 的接口
 * - native：桌面版原生 HTTP，没有这些限制
 */
export type AiRuntime = 'web' | 'https-web' | 'native'

let runtime: AiRuntime = 'web'

export const aiRuntime = (): AiRuntime => runtime

export function setAiRuntime(value: AiRuntime) {
  runtime = value
}
