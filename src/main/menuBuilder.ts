import { app, Menu, MenuItemConstructorOptions } from 'electron'
import { listBooks, getBook, touchBookOpened } from './db/books'
import { listChapters } from './db/chapters'
import {
  getState,
  getCurrentPages,
  isAutoPageEnabled,
  isFloatingBarPlatform
} from './menuBar'
import {
  friendlyAccel,
  getHotkeyAccelerators,
  type HotkeyBinding
} from './shortcuts'
import { DEFAULT_APP_SETTINGS } from '@shared/types'
import { getUpdateStatus } from './updater'

export interface ContextMenuCallbacks {
  onOpenSettings: () => void
  onChooseNovel: () => void
  onPrevPage: () => void
  onNextPage: () => void
  onSwitchBook: (id: number) => void
  onRemoveBook: (id: number) => void
  onCleanMissingBooks: () => void
  onJumpToChapter: (idx: number) => void
  onToggleHidden: () => void
  onToggleAutoPage: () => void
  onResetBarPosition?: () => void
  onToggleOpenAtLogin: () => void
  onRebindHotkey: (binding: HotkeyBinding) => void
  onResetHotkeys: () => void
  onCheckForUpdates: () => void
  onQuit: () => void
}

function appVersionLabel(): string {
  try {
    return `WorkThief ${app.getVersion()}`
  } catch {
    return 'WorkThief'
  }
}

function getOpenAtLogin(): boolean {
  try {
    const opts =
      process.platform === 'win32'
        ? { path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath }
        : undefined
    return app.getLoginItemSettings(opts).openAtLogin
  } catch {
    return false
  }
}

const DEFAULT_HOTKEYS = {
  nextPage: DEFAULT_APP_SETTINGS.hotkeyNextPage,
  prevPage: DEFAULT_APP_SETTINGS.hotkeyPrevPage,
  toggleHidden: DEFAULT_APP_SETTINGS.hotkeyToggleHidden
} as const

/**
 * Minimal tray menu when SQLite / native module is unavailable.
 * Always includes 选择小说… + 退出 so the app stays usable.
 */
function buildDegradedMenu(cb: ContextMenuCallbacks, err?: unknown): Menu {
  const msg = err instanceof Error ? err.message : err != null ? String(err) : ''
  const arch = /incompatible architecture|x86_64|arm64|better-sqlite3|native/i.test(msg)
  const items: MenuItemConstructorOptions[] = [
    {
      label: '选择小说…',
      click: cb.onChooseNovel
    },
    { type: 'separator' },
    {
      label: '数据库不可用（降级菜单）',
      enabled: false
    },
    {
      label: arch
        ? '架构不匹配：见 README · 原生模块'
        : '见 README · 原生模块 / pnpm setup',
      enabled: false
    },
    { type: 'separator' },
    { label: appVersionLabel(), enabled: false },
    { label: '退出', click: cb.onQuit }
  ]
  return Menu.buildFromTemplate(items)
}

function safeHotkeys(): Record<HotkeyBinding, string> {
  try {
    return getHotkeyAccelerators()
  } catch (err) {
    console.error('[WorkThief] getHotkeyAccelerators failed — using defaults', err)
    return { ...DEFAULT_HOTKEYS }
  }
}

/**
 * Tray menu: Settings / Choose novel / Prev·Next / Boss / Hotkeys / Quit.
 * Bookshelf + chapter jump stay as optional extras.
 *
 * All DB access is wrapped: listBooks / getBook / listChapters / getSettings
 * (via getHotkeyAccelerators) must NEVER escape as UnhandledPromiseRejection.
 * On failure → degraded menu (至少 选择小说… / 退出).
 */
export function buildContextMenu(cb: ContextMenuCallbacks): Menu {
  try {
    return buildFullContextMenu(cb)
  } catch (err) {
    console.error(
      '[WorkThief] buildContextMenu failed (DB/native) — serving degraded menu',
      err
    )
    try {
      return buildDegradedMenu(cb, err)
    } catch (degradedErr) {
      console.error('[WorkThief] degraded menu build failed', degradedErr)
      // Absolute last resort — Quit only
      return Menu.buildFromTemplate([{ label: '退出', click: cb.onQuit }])
    }
  }
}

function buildFullContextMenu(cb: ContextMenuCallbacks): Menu {
  const state = getState()
  // Isolate each DB touch so one failure still degrades the whole menu safely
  // (outer try in buildContextMenu is the comprehensive catch).
  const currentBook =
    state && state.bookId > 0 ? getBook(state.bookId) : null
  const allBooks = listBooks()
  const chapters = currentBook ? listChapters(currentBook.id) : []
  const totalPages = getCurrentPages().length
  const currentPage = (state?.pageIndex ?? 0) + 1
  const pct =
    totalPages > 0 ? Math.min(100, Math.round((currentPage / totalPages) * 1000) / 10) : 0

  const hotkeys = safeHotkeys()

  const items: MenuItemConstructorOptions[] = []

  if (currentBook && totalPages > 0) {
    const shortTitle =
      currentBook.title.length > 14 ? currentBook.title.slice(0, 13) + '…' : currentBook.title
    items.push({
      label: `《${shortTitle}》 · ${currentPage}/${totalPages} (${pct}%)`,
      enabled: false
    })
    items.push({ type: 'separator' })
  }

  items.push({
    label: '打开设置…',
    click: cb.onOpenSettings
  })

  items.push({
    label: '选择小说…',
    click: cb.onChooseNovel
  })

  if (allBooks.length > 0) {
    const missingCount = allBooks.filter((b) => b.missing).length
    const bookSubmenu: MenuItemConstructorOptions[] = allBooks
      .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
      .slice(0, 30)
      .map((book) => ({
        label: book.missing ? `${book.title} (缺失)` : book.title,
        type: 'checkbox' as const,
        checked: state?.bookId === book.id,
        click: () => {
          try {
            touchBookOpened(book.id)
          } catch (err) {
            console.error('[WorkThief] touchBookOpened failed', err)
          }
          cb.onSwitchBook(book.id)
        }
      }))
    if (currentBook || missingCount > 0) {
      bookSubmenu.push({ type: 'separator' })
      if (currentBook) {
        bookSubmenu.push({
          label: `移除当前书籍（${currentBook.title}）`,
          click: () => cb.onRemoveBook(currentBook.id)
        })
      }
      if (missingCount > 0) {
        bookSubmenu.push({
          label: `清理缺失书籍 (${missingCount})`,
          click: cb.onCleanMissingBooks
        })
      }
    }
    items.push({ label: `书架 (${allBooks.length})`, submenu: bookSubmenu })
  }

  items.push({ type: 'separator' })

  items.push({
    label: `上一页　${friendlyAccel(hotkeys.prevPage)}`,
    enabled: !!currentBook,
    click: cb.onPrevPage
  })
  items.push({
    label: `下一页　${friendlyAccel(hotkeys.nextPage)}`,
    enabled: !!currentBook,
    click: cb.onNextPage
  })
  items.push({
    label: '自动翻页',
    type: 'checkbox',
    checked: isAutoPageEnabled(),
    enabled: !!currentBook,
    click: cb.onToggleAutoPage
  })

  if (isFloatingBarPlatform() && cb.onResetBarPosition) {
    items.push({
      label: '重置阅读条位置',
      click: cb.onResetBarPosition
    })
  }

  if (currentBook && chapters.length > 1) {
    const activeChapter = state?.chapterIndex ?? -1
    const chapterItem = (c: (typeof chapters)[number]): MenuItemConstructorOptions => ({
      label: `${c.index + 1}. ${c.title}`,
      type: 'checkbox' as const,
      checked: activeChapter === c.index,
      click: () => cb.onJumpToChapter(c.index)
    })

    let chapterSubmenu: MenuItemConstructorOptions[]
    if (chapters.length > 100) {
      chapterSubmenu = []
      for (let start = 0; start < chapters.length; start += 100) {
        const group = chapters.slice(start, start + 100)
        const from = start + 1
        const to = start + group.length
        const containsActive = group.some((c) => c.index === activeChapter)
        chapterSubmenu.push({
          label: containsActive ? `● ${from}–${to}` : `${from}–${to}`,
          submenu: group.map(chapterItem)
        })
      }
    } else {
      chapterSubmenu = chapters.map(chapterItem)
    }

    items.push({
      label: `跳转章节 (共 ${chapters.length} 章)`,
      submenu: chapterSubmenu
    })
  }

  items.push({ type: 'separator' })

  const bossLabel = isFloatingBarPlatform()
    ? state?.hidden
      ? '显示阅读条'
      : '隐藏阅读条'
    : state?.hidden
      ? 'Boss：显示小说'
      : 'Boss：伪装'
  items.push({
    label: `${bossLabel}　${friendlyAccel(hotkeys.toggleHidden)}`,
    click: cb.onToggleHidden
  })

  items.push({
    label: '快捷键',
    submenu: [
      {
        label: `上一页　${friendlyAccel(hotkeys.prevPage)}`,
        click: () => cb.onRebindHotkey('prevPage')
      },
      {
        label: `下一页　${friendlyAccel(hotkeys.nextPage)}`,
        click: () => cb.onRebindHotkey('nextPage')
      },
      {
        label: `Boss　${friendlyAccel(hotkeys.toggleHidden)}`,
        click: () => cb.onRebindHotkey('toggleHidden')
      },
      { type: 'separator' },
      {
        label: '恢复默认',
        click: cb.onResetHotkeys
      }
    ]
  })

  items.push({
    label: '开机自启动',
    type: 'checkbox',
    checked: getOpenAtLogin(),
    click: cb.onToggleOpenAtLogin
  })

  const updateStatus = getUpdateStatus()
  if (updateStatus.downloading) {
    items.push({
      label: `正在下载更新… (${updateStatus.progress}%)`,
      enabled: false
    })
  } else if (updateStatus.available) {
    items.push({
      label: `发现新版本 ${updateStatus.available.tag} · 立即更新`,
      click: cb.onCheckForUpdates
    })
  } else {
    items.push({
      label: '检查更新…',
      click: cb.onCheckForUpdates
    })
  }

  items.push({ type: 'separator' })
  items.push({ label: appVersionLabel(), enabled: false })
  items.push({ label: '退出', click: cb.onQuit })

  return Menu.buildFromTemplate(items)
}
