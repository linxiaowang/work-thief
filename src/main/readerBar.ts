import { BrowserWindow, app, ipcMain, screen } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { getSettingsOrDefault, updateSettings } from './db/settings'

export interface ReaderBarHandlers {
  onClick: () => void
  onPrevPage: () => void
  onNextPage: () => void
  onContextMenu: () => void
  onResized: () => void
}

export interface ReaderBarPayload {
  text: string
  tooltip?: string
}

const DEFAULT_MARGIN_X = 16
const DEFAULT_MARGIN_Y = 8
const BOUNDS_PERSIST_DEBOUNCE_MS = 400

const MIN_BAR_WIDTH = 220
const MAX_BAR_WIDTH = 1200

export interface ReaderBarMetrics {
  availPx: number
  cjkPx: number
}

let barWin: BrowserWindow | null = null
let ipcWired = false
let barVisible = true
let pageLoaded = false
let lastPayload: ReaderBarPayload = { text: 'WorkThief', tooltip: 'WorkThief' }
let boundsTimer: ReturnType<typeof setTimeout> | null = null
let metricsTimer: ReturnType<typeof setTimeout> | null = null
let pendingResizeNotify = false
let measuredMetrics: ReaderBarMetrics | null = null
let dragOrigin: {
  cursorX: number
  cursorY: number
  winX: number
  winY: number
  width: number
  height: number
} | null = null
let resizeOrigin: {
  side: 'left' | 'right'
  cursorX: number
  winX: number
  winY: number
  width: number
  height: number
} | null = null

export function isFloatingBarPlatform(): boolean {
  return process.platform !== 'darwin' || process.env.WORKTHIEF_FLOATING_BAR === '1'
}

function readerBarHtmlPath(): string {
  const candidates = [
    join(process.cwd(), 'resources/reader-bar.html'),
    join(app.getAppPath(), 'resources/reader-bar.html'),
    join(__dirname, '../../resources/reader-bar.html')
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return candidates[0]
}

function computeBarHeight(fontSize: number): number {
  return Math.max(28, Math.min(48, Math.round(fontSize) + 16))
}

function defaultBounds(width: number, height: number): { x: number; y: number } {
  const wa = screen.getPrimaryDisplay().workArea
  return {
    x: wa.x + wa.width - width - DEFAULT_MARGIN_X,
    y: wa.y + wa.height - height - DEFAULT_MARGIN_Y
  }
}

function isPositionVisibleOnAnyDisplay(x: number, y: number, width: number, height: number): boolean {
  return screen.getAllDisplays().some((display) => {
    const wa = display.workArea
    const overlapX = Math.min(x + width, wa.x + wa.width) - Math.max(x, wa.x)
    const overlapY = Math.min(y + height, wa.y + wa.height) - Math.max(y, wa.y)
    return overlapX >= 40 && overlapY >= 16
  })
}

function sendCurrentPayload(): void {
  if (!barWin || barWin.isDestroyed()) return
  const s = getSettingsOrDefault()
  barWin.webContents.send('bar:update', {
    text: lastPayload.text,
    tooltip: lastPayload.tooltip ?? lastPayload.text,
    fontSize: s.barFontSize,
    bgOpacity: s.barBgOpacity,
    textColor: s.barTextColor
  })
}

function schedulePersistBounds(handlers: ReaderBarHandlers, didResize: boolean): void {
  if (didResize) pendingResizeNotify = true
  if (boundsTimer) {
    clearTimeout(boundsTimer)
    boundsTimer = null
  }
  boundsTimer = setTimeout(() => {
    boundsTimer = null
    if (!barWin || barWin.isDestroyed()) return
    try {
      const b = barWin.getBounds()
      updateSettings({
        barX: b.x,
        barY: b.y,
        barWidth: b.width
      })
    } catch (err) {
      console.error('[WorkThief] persist reader bar bounds failed:', err)
    }
    if (pendingResizeNotify) {
      pendingResizeNotify = false
      handlers.onResized()
    }
  }, BOUNDS_PERSIST_DEBOUNCE_MS)
}

export function initReaderBar(handlers: ReaderBarHandlers): void {
  if (!ipcWired) {
    ipcWired = true
    ipcMain.on('bar:click', () => {
      handlers.onClick()
    })
    ipcMain.on('bar:context-menu', () => {
      handlers.onContextMenu()
    })
    ipcMain.on('bar:wheel', (_e, dir: unknown) => {
      if (dir === 'prev') handlers.onPrevPage()
      else if (dir === 'next') handlers.onNextPage()
    })
    ipcMain.on('bar:drag-start', () => {
      if (!barWin || barWin.isDestroyed()) return
      try {
        const pt = screen.getCursorScreenPoint()
        const b = barWin.getBounds()
        dragOrigin = {
          cursorX: pt.x,
          cursorY: pt.y,
          winX: b.x,
          winY: b.y,
          width: b.width,
          height: b.height
        }
      } catch {
        dragOrigin = null
      }
    })
    ipcMain.on('bar:drag-move', () => {
      if (!dragOrigin || !barWin || barWin.isDestroyed()) return
      try {
        const pt = screen.getCursorScreenPoint()
        barWin.setBounds({
          x: Math.round(dragOrigin.winX + (pt.x - dragOrigin.cursorX)),
          y: Math.round(dragOrigin.winY + (pt.y - dragOrigin.cursorY)),
          width: dragOrigin.width,
          height: dragOrigin.height
        })
      } catch {
        // ignore
      }
    })
    ipcMain.on('bar:drag-end', () => {
      dragOrigin = null
      schedulePersistBounds(handlers, false)
    })
    ipcMain.on('bar:resize-start', (_e, side: unknown) => {
      if (!barWin || barWin.isDestroyed()) return
      const s = side === 'left' ? 'left' : 'right'
      try {
        const pt = screen.getCursorScreenPoint()
        const b = barWin.getBounds()
        resizeOrigin = {
          side: s,
          cursorX: pt.x,
          winX: b.x,
          winY: b.y,
          width: b.width,
          height: b.height
        }
      } catch {
        resizeOrigin = null
      }
    })
    ipcMain.on('bar:resize-move', (_e, side: unknown) => {
      if (!resizeOrigin || !barWin || barWin.isDestroyed()) return
      const s = side === 'left' ? 'left' : 'right'
      try {
        const pt = screen.getCursorScreenPoint()
        const dx = pt.x - resizeOrigin.cursorX
        let newWidth: number
        let newX: number
        if (s === 'left') {
          newWidth = Math.max(MIN_BAR_WIDTH, Math.min(MAX_BAR_WIDTH, resizeOrigin.width - dx))
          newX = resizeOrigin.winX + (resizeOrigin.width - newWidth)
        } else {
          newWidth = Math.max(MIN_BAR_WIDTH, Math.min(MAX_BAR_WIDTH, resizeOrigin.width + dx))
          newX = resizeOrigin.winX
        }
        barWin.setBounds({
          x: Math.round(newX),
          y: resizeOrigin.winY,
          width: Math.round(newWidth),
          height: resizeOrigin.height
        })
      } catch {
        // ignore
      }
    })
    ipcMain.on('bar:resize-end', () => {
      resizeOrigin = null
      schedulePersistBounds(handlers, true)
    })
    ipcMain.on('bar:metrics', (_e, raw: unknown) => {
      if (!raw || typeof raw !== 'object') return
      const m = raw as { availPx?: unknown; cjkPx?: unknown }
      const availPx = Number(m.availPx)
      const cjkPx = Number(m.cjkPx)
      if (!Number.isFinite(availPx) || !Number.isFinite(cjkPx) || availPx < 80 || cjkPx < 8) {
        return
      }
      const prev = measuredMetrics
      const changed =
        !prev || Math.abs(availPx - prev.availPx) >= 6 || Math.abs(cjkPx - prev.cjkPx) >= 0.5
      measuredMetrics = { availPx, cjkPx }
      if (changed) {
        if (metricsTimer) {
          clearTimeout(metricsTimer)
          metricsTimer = null
        }
        metricsTimer = setTimeout(() => {
          metricsTimer = null
          if (!resizeOrigin) {
            handlers.onResized()
          }
        }, 120)
      }
    })
  }

  if (barWin && !barWin.isDestroyed()) return

  const settings = getSettingsOrDefault()
  const width = settings.barWidth
  const height = computeBarHeight(settings.barFontSize)
  let pos = defaultBounds(width, height)
  if (
    settings.barX != null &&
    settings.barY != null &&
    isPositionVisibleOnAnyDisplay(settings.barX, settings.barY, width, height)
  ) {
    pos = { x: settings.barX, y: settings.barY }
  }

  pageLoaded = false
  const win = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width,
    height,
    minWidth: 220,
    maxWidth: 1200,
    minHeight: 24,
    maxHeight: 48,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  })

  barWin = win
  win.setAlwaysOnTop(true, 'screen-saver')

  const html = readerBarHtmlPath()
  void win.loadURL(pathToFileURL(html).href)

  const flushAndShow = () => {
    if (!barWin || barWin !== win || win.isDestroyed()) return
    sendCurrentPayload()
    if (barVisible && !win.isVisible()) {
      win.showInactive()
    }
  }

  win.once('ready-to-show', flushAndShow)
  win.webContents.on('did-finish-load', () => {
    pageLoaded = true
    flushAndShow()
  })

  win.on('moved', () => {
    schedulePersistBounds(handlers, false)
  })
  win.on('resized', () => {
    schedulePersistBounds(handlers, true)
  })
  win.on('closed', () => {
    if (barWin === win) {
      barWin = null
      pageLoaded = false
    }
  })
}

export function updateReaderBar(payload: ReaderBarPayload): void {
  lastPayload = payload
  if (!pageLoaded) return
  sendCurrentPayload()
}

export function setReaderBarVisible(visible: boolean): void {
  barVisible = visible
  if (!barWin || barWin.isDestroyed()) return
  if (visible) {
    if (!barWin.isVisible()) barWin.showInactive()
    sendCurrentPayload()
  } else {
    if (barWin.isVisible()) barWin.hide()
  }
}

export function applyReaderBarSettings(): void {
  if (!barWin || barWin.isDestroyed()) return
  const s = getSettingsOrDefault()
  const desiredHeight = computeBarHeight(s.barFontSize)
  const b = barWin.getBounds()
  if (b.height !== desiredHeight) {
    barWin.setBounds({ x: b.x, y: b.y, width: b.width, height: desiredHeight })
  }
  if (pageLoaded) {
    sendCurrentPayload()
  }
}

export function getReaderBarWidth(): number {
  if (barWin && !barWin.isDestroyed()) {
    try {
      return barWin.getBounds().width
    } catch {
      // ignore
    }
  }
  return getSettingsOrDefault().barWidth
}

export function getReaderBarMetrics(): ReaderBarMetrics | null {
  return measuredMetrics
}

export function resetReaderBarPosition(): void {
  const s = getSettingsOrDefault()
  const width = s.barWidth
  const height = computeBarHeight(s.barFontSize)
  const pos = defaultBounds(width, height)
  try {
    updateSettings({ barX: pos.x, barY: pos.y })
  } catch (err) {
    console.error('[WorkThief] resetReaderBarPosition persist failed:', err)
  }
  if (barWin && !barWin.isDestroyed()) {
    barWin.setBounds({ x: pos.x, y: pos.y, width, height })
    if (barVisible && !barWin.isVisible()) {
      barWin.showInactive()
    }
  }
}

export function destroyReaderBar(): void {
  dragOrigin = null
  resizeOrigin = null
  measuredMetrics = null
  if (boundsTimer) {
    clearTimeout(boundsTimer)
    boundsTimer = null
  }
  if (metricsTimer) {
    clearTimeout(metricsTimer)
    metricsTimer = null
  }
  pendingResizeNotify = false
  const win = barWin
  barWin = null
  pageLoaded = false
  if (win && !win.isDestroyed()) {
    try {
      win.removeAllListeners('moved')
      win.removeAllListeners('resized')
      win.removeAllListeners('closed')
      win.destroy()
    } catch {
      // ignore
    }
  }
}
