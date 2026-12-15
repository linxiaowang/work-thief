import { BrowserWindow, ipcMain, app } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { getSettings, updateSettings } from './db/settings'
import { getState, reloadPagination, render } from './menuBar'
import { getBook } from './db/books'
import {
  applyShortcuts,
  formatShortcutCopy,
  friendlyAccel,
  resetHotkeysToDefaults,
  startHotkeyRecording,
  type HotkeyBinding
} from './shortcuts'
import { chooseNovel } from './chooseNovel'
import type { AppSettings, PreferredEncoding } from '@shared/types'

let win: BrowserWindow | null = null
let onSaved: (() => void) | null = null

export function setSettingsSavedHandler(fn: () => void): void {
  onSaved = fn
}

export function notifySettingsHotkeysChanged(): void {
  void pushSettingsToWindow()
}

function settingsHtmlPath(): string {
  const candidates = [
    join(process.cwd(), 'resources/settings.html'),
    join(app.getAppPath(), 'resources/settings.html'),
    join(__dirname, '../../resources/settings.html')
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return candidates[0]
}

export function openSettingsWindow(): void {
  if (win && !win.isDestroyed()) {
    if (process.platform === 'darwin') {
      try {
        app.focus({ steal: true })
      } catch {
        // ignore
      }
    }
    win.show()
    win.focus()
    void pushSettingsToWindow()
    return
  }

  win = new BrowserWindow({
    width: 440,
    height: 600,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: 'WorkThief 设置',
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  })

  const html = settingsHtmlPath()
  void win.loadURL(pathToFileURL(html).href)

  win.once('ready-to-show', () => {
    if (process.platform === 'darwin') {
      try {
        app.focus({ steal: true })
      } catch {
        // ignore
      }
    }
    win?.show()
    win?.focus()
    void pushSettingsToWindow()
  })

  win.on('closed', () => {
    win = null
  })
}

function getOpenAtLogin(): boolean {
  try {
    return app.getLoginItemSettings().openAtLogin
  } catch {
    return false
  }
}

function settingsPayload() {
  const s = getSettings()
  const state = getState()
  const book = state && state.bookId > 0 ? getBook(state.bookId) : null
  return {
    charsPerPage: s.charsPerPage,
    preferredEncoding: s.preferredEncoding,
    moyuText: s.moyuText,
    showPageNumber: s.showPageNumber,
    openAtLogin: getOpenAtLogin(),
    novelPath: book?.filePath ?? '',
    novelTitle: book?.title ?? '',
    hotkeyNextPage: friendlyAccel(s.hotkeyNextPage),
    hotkeyPrevPage: friendlyAccel(s.hotkeyPrevPage),
    hotkeyToggleHidden: friendlyAccel(s.hotkeyToggleHidden),
    hotkeyCopy: formatShortcutCopy(s)
  }
}

async function pushSettingsToWindow(): Promise<void> {
  if (!win || win.isDestroyed()) return
  win.webContents.send('settings:data', settingsPayload())
}

let ipcWired = false

export function wireSettingsIpc(): void {
  if (ipcWired) return
  ipcWired = true

  ipcMain.handle('settings:pick-novel', async () => {
    const id = await chooseNovel(win)
    if (id != null) {
      await pushSettingsToWindow()
      onSaved?.()
    }
    return id
  })

  ipcMain.handle(
    'settings:save',
    async (
      _e,
      payload: {
        charsPerPage: number
        preferredEncoding: PreferredEncoding
        moyuText: string
        showPageNumber: boolean
        openAtLogin?: boolean
      }
    ) => {
      const prevEncoding = getSettings().preferredEncoding
      const patch: Partial<AppSettings> = {
        charsPerPage: Number(payload.charsPerPage),
        preferredEncoding: payload.preferredEncoding,
        moyuText: String(payload.moyuText ?? ''),
        showPageNumber: Boolean(payload.showPageNumber)
      }
      const next = updateSettings(patch)
      if (typeof payload.openAtLogin === 'boolean') {
        try {
          app.setLoginItemSettings({ openAtLogin: payload.openAtLogin })
        } catch (err) {
          console.error('[WorkThief] setLoginItemSettings failed:', err)
        }
      }
      applyShortcuts()
      await reloadPagination({ refreshChapters: next.preferredEncoding !== prevEncoding })
      render()
      onSaved?.()
      return next
    }
  )

  ipcMain.handle('settings:rebind-hotkey', (_e, binding: HotkeyBinding) => {
    startHotkeyRecording(binding)
  })

  ipcMain.handle('settings:reset-hotkeys', () => {
    resetHotkeysToDefaults()
    void pushSettingsToWindow()
    onSaved?.()
  })

  ipcMain.handle('settings:close', () => {
    win?.close()
  })

  ipcMain.handle('settings:get', () => settingsPayload())
}
