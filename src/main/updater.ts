import { app, dialog, net, Notification, shell } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

export const LATEST_RELEASE_API =
  'https://api.github.com/repos/linxiaowang/work-thief/releases/latest'
export const RELEASES_PAGE =
  'https://github.com/linxiaowang/work-thief/releases/latest'

const REQUEST_TIMEOUT_MS = 15_000
const DOWNLOAD_TIMEOUT_MS = 180_000

export interface ReleaseAsset {
  name: string
  browser_download_url: string
  size?: number
}

interface GithubReleasePayload {
  tag_name?: string
  html_url?: string
  assets?: ReleaseAsset[]
}

export interface UpdateInfo {
  tag: string
  version: string
  releaseUrl: string
  asset: ReleaseAsset | null
  sha256Asset: ReleaseAsset | null
}

export interface UpdateStatus {
  checking: boolean
  downloading: boolean
  progress: number
  available: UpdateInfo | null
}

let checking = false
let downloading = false
let progress = 0
let available: UpdateInfo | null = null
let activeCheck: Promise<void> | null = null
let startupTimer: ReturnType<typeof setTimeout> | null = null
let onStateChanged: (() => void) | null = null

export function setUpdateStateChangedHandler(fn: () => void): void {
  onStateChanged = fn
}

export function getUpdateStatus(): UpdateStatus {
  return {
    checking,
    downloading,
    progress,
    available
  }
}

function notifyChanged(): void {
  try {
    onStateChanged?.()
  } catch (err) {
    console.error('[WorkThief] updater onStateChanged failed:', err)
  }
}

/**
 * Compare two semver-like strings (strips leading `v` and prerelease/build tags).
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareVersions(a: string, b: string): number {
  const parse = (raw: string): number[] => {
    const clean = raw.trim().replace(/^v/i, '').split(/[-+]/)[0]
    if (!clean) return [0, 0, 0]
    const parts = clean.split('.').map((p) => {
      const n = Number.parseInt(p, 10)
      return Number.isFinite(n) && n >= 0 ? n : 0
    })
    while (parts.length < 3) parts.push(0)
    return parts.slice(0, 3)
  }
  const pa = parse(a)
  const pb = parse(b)
  for (let i = 0; i < 3; i++) {
    if (pa[i] < pb[i]) return -1
    if (pa[i] > pb[i]) return 1
  }
  return 0
}

/**
 * Parse SHA256SUMS.txt content (`<64-hex>  <filename>` or `<64-hex> *<filename>`).
 */
export function parseSha256Sums(content: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const line of content.split(/\r?\n/)) {
    const match = /^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line)
    if (!match) continue
    map.set(basename(match[2].trim()), match[1].toLowerCase())
  }
  return map
}

/**
 * Pick the platform-appropriate release asset and optional SHA256SUMS.txt asset.
 */
export function selectReleaseAsset(
  assets: ReleaseAsset[],
  platform: NodeJS.Platform,
  isPortable: boolean
): { asset: ReleaseAsset | null; sha256Asset: ReleaseAsset | null } {
  const byName = (name: string) => assets.find((a) => a.name === name) ?? null
  const sha256Asset = byName('SHA256SUMS.txt')

  if (platform === 'win32') {
    const primary = isPortable
      ? byName('WorkThief-Win-Portable.exe')
      : byName('WorkThief-Win-Setup.exe')
    const fallback = isPortable
      ? byName('WorkThief-Win-Setup.exe')
      : byName('WorkThief-Win-Portable.exe')
    return { asset: primary ?? fallback, sha256Asset }
  }

  if (platform === 'darwin') {
    return { asset: byName('WorkThief-Mac.dmg'), sha256Asset }
  }

  return { asset: null, sha256Asset }
}

function getCurrentVersion(): string {
  try {
    return app.getVersion()
  } catch {
    return '0.0.0'
  }
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const fn = typeof net?.fetch === 'function' ? net.fetch.bind(net) : globalThis.fetch
    return await fn(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': `WorkThief/${getCurrentVersion()}`,
        Accept: 'application/vnd.github+json'
      }
    })
  } finally {
    clearTimeout(timer)
  }
}

function formatSizeMb(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return ''
  return `（${(bytes / 1024 / 1024).toFixed(1)} MB）`
}

export function scheduleStartupUpdateCheck(delayMs = 12_000): void {
  cancelStartupUpdateCheck()
  if (!app.isPackaged) return
  startupTimer = setTimeout(() => {
    startupTimer = null
    void checkForUpdates({ interactive: false })
  }, delayMs)
}

export function cancelStartupUpdateCheck(): void {
  if (startupTimer) {
    clearTimeout(startupTimer)
    startupTimer = null
  }
}

export async function checkForUpdates(opts?: { interactive?: boolean }): Promise<void> {
  const interactive = Boolean(opts?.interactive)

  if (downloading) {
    if (interactive) {
      await dialog.showMessageBox({
        type: 'info',
        title: 'WorkThief 更新',
        message: `正在下载更新中（${progress}%）…`,
        buttons: ['知道了']
      })
    }
    return
  }

  if (activeCheck) {
    await activeCheck
    if (interactive && available) {
      await promptAvailableUpdate(available)
    }
    return
  }

  activeCheck = runCheck(interactive).finally(() => {
    activeCheck = null
  })
  await activeCheck
}

async function runCheck(interactive: boolean): Promise<void> {
  checking = true
  notifyChanged()
  try {
    const res = await fetchWithTimeout(LATEST_RELEASE_API, REQUEST_TIMEOUT_MS)
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }
    const payload = (await res.json()) as GithubReleasePayload
    const tag = (payload.tag_name ?? '').trim()
    const version = tag.replace(/^v/i, '')
    const current = getCurrentVersion()

    if (!tag || compareVersions(version, current) <= 0) {
      available = null
      notifyChanged()
      if (interactive) {
        await dialog.showMessageBox({
          type: 'info',
          title: '检查更新',
          message: `当前已是最新版本（v${current}）`,
          buttons: ['确定']
        })
      }
      return
    }

    const isPortable =
      process.platform === 'win32' && Boolean(process.env.PORTABLE_EXECUTABLE_FILE)
    const { asset, sha256Asset } = selectReleaseAsset(
      Array.isArray(payload.assets) ? payload.assets : [],
      process.platform,
      isPortable
    )
    const info: UpdateInfo = {
      tag,
      version,
      releaseUrl: payload.html_url || RELEASES_PAGE,
      asset,
      sha256Asset
    }
    available = info
    notifyChanged()

    if (interactive) {
      await promptAvailableUpdate(info)
    } else if (Notification.isSupported()) {
      try {
        const n = new Notification({
          title: `发现新版本 WorkThief ${info.tag}`,
          body: '点击此通知或右键菜单「发现新版本」即可一键更新。'
        })
        n.on('click', () => {
          void promptAvailableUpdate(info)
        })
        n.show()
      } catch (err) {
        console.error('[WorkThief] update Notification failed:', err)
      }
    }
  } catch (err) {
    console.error('[WorkThief] checkForUpdates failed:', err)
    if (interactive) {
      const { response } = await dialog.showMessageBox({
        type: 'warning',
        title: '检查更新失败',
        message: '无法连接 GitHub 获取最新版本信息。',
        detail: err instanceof Error ? err.message : String(err),
        buttons: ['打开 Releases 页面', '关闭'],
        defaultId: 0,
        cancelId: 1
      })
      if (response === 0) {
        void shell.openExternal(RELEASES_PAGE)
      }
    }
  } finally {
    checking = false
    notifyChanged()
  }
}

async function promptAvailableUpdate(info: UpdateInfo): Promise<void> {
  const current = getCurrentVersion()
  const assetLine = info.asset
    ? `安装包：${info.asset.name}${formatSizeMb(info.asset.size)}`
    : '未匹配到当前平台的安装包，将打开 Releases 页面。'
  const detail =
    process.platform === 'win32'
      ? `当前版本：v${current}\n最新版本：${info.tag}\n${assetLine}\n\n下载完成后将自动校验 SHA-256 并重启更新。`
      : `当前版本：v${current}\n最新版本：${info.tag}\n${assetLine}\n\n下载并校验 SHA-256 后将自动打开 DMG。`

  const buttons = info.asset
    ? ['立即更新', '打开 Releases 页面', '稍后再说']
    : ['打开 Releases 页面', '稍后再说']

  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: `发现新版本 ${info.tag}`,
    message: `WorkThief ${info.tag} 已发布`,
    detail,
    buttons,
    defaultId: 0,
    cancelId: buttons.length - 1
  })

  if (info.asset) {
    if (response === 0) {
      await downloadAndApplyUpdate(info)
    } else if (response === 1) {
      void shell.openExternal(info.releaseUrl)
    }
  } else if (response === 0) {
    void shell.openExternal(info.releaseUrl)
  }
}

async function downloadAndApplyUpdate(info: UpdateInfo): Promise<void> {
  if (!info.asset) {
    void shell.openExternal(info.releaseUrl)
    return
  }
  if (downloading) return

  downloading = true
  progress = 0
  notifyChanged()

  const updateDir = join(app.getPath('temp'), 'WorkThief-update')
  const targetFile = join(updateDir, `${info.tag}-${basename(info.asset.name)}`)

  try {
    mkdirSync(updateDir, { recursive: true })

    const res = await fetchWithTimeout(info.asset.browser_download_url, DOWNLOAD_TIMEOUT_MS)
    if (!res.ok || !res.body) {
      throw new Error(`下载失败（HTTP ${res.status}）`)
    }

    const total = Number(res.headers.get('content-length') || info.asset.size || 0)
    const hash = createHash('sha256')
    const out = createWriteStream(targetFile)

    let received = 0
    let lastNotifiedPct = -10
    const reader = res.body.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value || value.byteLength === 0) continue
        hash.update(value)
        await new Promise<void>((resolve, reject) => {
          out.write(value, (err) => (err ? reject(err) : resolve()))
        })
        received += value.byteLength
        if (total > 0) {
          progress = Math.min(99, Math.round((received / total) * 100))
          if (progress - lastNotifiedPct >= 10) {
            lastNotifiedPct = progress
            notifyChanged()
          }
        }
      }
      await new Promise<void>((resolve, reject) => {
        out.end((err?: Error | null) => (err ? reject(err) : resolve()))
      })
    } catch (streamErr) {
      out.destroy()
      throw streamErr
    }

    progress = 100
    notifyChanged()

    const actualSha = hash.digest('hex').toLowerCase()
    if (info.sha256Asset) {
      const sumRes = await fetchWithTimeout(info.sha256Asset.browser_download_url, REQUEST_TIMEOUT_MS)
      if (!sumRes.ok) {
        throw new Error(`无法下载 SHA256SUMS.txt（HTTP ${sumRes.status}）`)
      }
      const sumText = await sumRes.text()
      const sums = parseSha256Sums(sumText)
      const expected = sums.get(basename(info.asset.name))
      if (!expected) {
        throw new Error(`SHA256SUMS.txt 中缺少 ${info.asset.name} 的校验值`)
      }
      if (expected !== actualSha) {
        try {
          unlinkSync(targetFile)
        } catch {
          // ignore
        }
        throw new Error('安装包 SHA-256 校验失败，已删除下载文件，请重试或前往 Releases 手动下载。')
      }
    }

    if (process.platform === 'win32') {
      const portableTarget = process.env.PORTABLE_EXECUTABLE_FILE
      if (portableTarget) {
        const scriptPath = join(updateDir, 'apply-portable.cmd')
        const script = [
          '@echo off',
          'setlocal',
          `set "SRC=${targetFile}"`,
          `set "DST=${portableTarget}"`,
          'for /L %%i in (1,1,30) do (',
          '  move /Y "%SRC%" "%DST%" >nul 2>&1',
          '  if not errorlevel 1 goto done',
          '  timeout /t 1 /nobreak >nul',
          ')',
          ':done',
          'start "" "%DST%"',
          'del "%~f0"',
          ''
        ].join('\r\n')
        writeFileSync(scriptPath, script, 'utf8')
        const child = spawn('cmd.exe', ['/c', scriptPath], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        })
        child.unref()
        app.quit()
        return
      }

      const installer = spawn(targetFile, [], {
        detached: true,
        stdio: 'ignore'
      })
      installer.unref()
      app.quit()
      return
    }

    if (process.platform === 'darwin') {
      const errMsg = await shell.openPath(targetFile)
      if (errMsg) {
        throw new Error(`无法打开 DMG：${errMsg}`)
      }
      await dialog.showMessageBox({
        type: 'info',
        title: `WorkThief ${info.tag} 已下载`,
        message: '已自动打开新版本 DMG（已通过 SHA-256 校验）。',
        detail: '请将 WorkThief.app 拖入「应用程序」替换旧版并重启即可。',
        buttons: ['知道了']
      })
    }
  } catch (err) {
    console.error('[WorkThief] downloadAndApplyUpdate failed:', err)
    const { response } = await dialog.showMessageBox({
      type: 'error',
      title: '更新失败',
      message: '自动更新未完成。',
      detail: err instanceof Error ? err.message : String(err),
      buttons: ['打开 Releases 页面', '关闭'],
      defaultId: 0,
      cancelId: 1
    })
    if (response === 0) {
      void shell.openExternal(info.releaseUrl)
    }
  } finally {
    downloading = false
    progress = 0
    notifyChanged()
  }
}
