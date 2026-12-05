/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { GIT_LOG_FORMAT, parseGitLog } from './src/core/changelog.ts'

// Tauri CLI 跑 beforeDevCommand / beforeBuildCommand 时会带上 TAURI_ENV_* 环境变量
const isTauri = !!process.env.TAURI_ENV_PLATFORM

function git(args: string[]): string {
  try {
    return execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
}

/**
 * 版本号和更新日志：构建时读 package.json 和 git 记录。
 * 没有 git（比如下载的源码包、浅克隆）时提交号为空、日志不全，界面会照常显示版本号。
 */
function appInfo(): Plugin {
  const { version } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string }
  const [commit = '', committedAt = ''] = git(['log', '-1', '--format=%h%x1f%ct']).trim().split('\x1f')
  const changelog = parseGitLog(git(['log', '-n', '500', `--format=${GIT_LOG_FORMAT}`]), 200)
  const virtualId = 'virtual:changelog'
  return {
    name: 'app-info',
    config: () => ({
      define: {
        __APP_VERSION__: JSON.stringify(version),
        __APP_COMMIT__: JSON.stringify(commit),
        __APP_COMMITTED_AT__: JSON.stringify(Number(committedAt) || 0),
      },
    }),
    resolveId: (id) => (id === virtualId ? `\0${virtualId}` : undefined),
    load: (id) => (id === `\0${virtualId}` ? `export default ${JSON.stringify(changelog)}` : undefined),
  }
}

// https://vite.dev/config/
export default defineConfig({
  // 相对路径，打包产物放在任意子目录（如 GitHub Pages 的仓库路径）都能用
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    appInfo(),
    VitePWA({
      // 桌面版不需要离线缓存和“安装到桌面”
      disable: isTauri,
      // 新版本下载好后先提示，用户点了再刷新，不打断正在进行的编辑或小说抽取
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: '角色卡编辑器',
        short_name: '角色卡',
        description: '管理和编辑 SillyTavern 角色卡，数据只保存在本地',
        lang: 'zh-CN',
        theme_color: '#7c3aed',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // 分词器的词表比较大，也要缓存才能离线估算 token
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  // 代码里用 import.meta.env.TAURI_ENV_PLATFORM 判断是否桌面版，网页版构建时相关分支会被整段删掉
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  // 桌面版开发服务器换个端口，不和网页版的 5173 抢
  server: isTauri ? { port: 5174, strictPort: true } : undefined,
  build: {
    // 桌面版单独输出，不覆盖网页版的 dist
    outDir: isTauri ? 'dist-tauri' : 'dist',
    // 分词器词表（约 2MB）和编辑器都是按需加载的，放宽提示阈值
    chunkSizeWarningLimit: 2500,
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
