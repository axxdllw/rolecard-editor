/// <reference types="vite-plugin-pwa/react" />

// 构建时由 vite.config.ts 的 appInfo 插件注入
declare const __APP_VERSION__: string
/** 短提交号，构建环境没有 git 时为空 */
declare const __APP_COMMIT__: string
/** 提交时间（秒），构建环境没有 git 时为 0 */
declare const __APP_COMMITTED_AT__: number

declare module 'virtual:changelog' {
  const entries: import('./core/changelog').ChangelogEntry[]
  export default entries
}
