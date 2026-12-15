import chokidar, { FSWatcher } from 'chokidar'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { getSettings, updateSettings } from './db/settings'
import { importPaths, refreshMissingFlags } from './ipc'

let watcher: FSWatcher | null = null
let watchedPath: string | null = null
let onWatcherChanged: (() => void) | null = null

export function setWatcherChangedHandler(fn: () => void): void {
  onWatcherChanged = fn
}

export async function closeWatcher(): Promise<void> {
  if (watcher) {
    try {
      await watcher.close()
    } catch {
      /* ignore */
    }
    watcher = null
  }
}

export const DEFAULT_WATCHED_FOLDER_NAME = 'WorkThief'

/**
 * Default watched folder: ~/Documents/WorkThief/
 * Created automatically on first launch.
 */
export function getDefaultWatchedFolder(): string {
  return join(homedir(), 'Documents', DEFAULT_WATCHED_FOLDER_NAME)
}

/**
 * Make sure a watched folder exists. If settings don't have one yet,
 * set it to ~/Documents/WorkThief/ and create the directory.
 */
export async function ensureWatchedFolder(): Promise<string> {
  const settings = getSettings()
  let folder = settings.watchedFolder
  if (!folder) {
    folder = getDefaultWatchedFolder()
    updateSettings({ watchedFolder: folder })
  }
  try {
    mkdirSync(folder, { recursive: true })
  } catch {
    /* ignore */
  }
  watchedPath = folder
  return folder
}

export function getWatchedFolder(): string | null {
  return watchedPath
}

export async function setWatchedFolder(folder: string | null): Promise<void> {
  if (watcher) {
    await watcher.close()
    watcher = null
  }
  watchedPath = folder
  updateSettings({ watchedFolder: folder })

  if (!folder) return

  try {
    mkdirSync(folder, { recursive: true })
  } catch {
    /* ignore */
  }

  watcher = chokidar.watch(folder, {
    depth: 4,
    ignoreInitial: false,
    awaitWriteFinish: { stabilityThreshold: 600, pollInterval: 100 }
  })

  const onChange = async (path: string) => {
    if (!path.toLowerCase().endsWith('.txt')) return
    try {
      const res = await importPaths([path])
      if (res.imported > 0) onWatcherChanged?.()
    } catch (err) {
      console.error('[watcher] import failed:', err)
    }
  }

  const onUnlink = (path: string) => {
    if (!path.toLowerCase().endsWith('.txt')) return
    try {
      refreshMissingFlags()
      onWatcherChanged?.()
    } catch (err) {
      console.error('[watcher] refreshMissingFlags failed:', err)
    }
  }

  watcher.on('add', onChange)
  watcher.on('change', onChange)
  watcher.on('unlink', onUnlink)
}

/** Called at app startup to resume watching the previously-saved folder. */
export async function resumeWatching(): Promise<void> {
  const settings = getSettings()
  const folder = settings.watchedFolder ?? getDefaultWatchedFolder()
  await setWatchedFolder(folder)
}
