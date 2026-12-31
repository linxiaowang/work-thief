import { getDb } from './client'
import {
  DEFAULT_APP_SETTINGS,
  LEGACY_HOTKEY_DEFAULTS,
  type AppSettings,
  type PreferredEncoding
} from '@shared/types'

const SETTINGS_KEY = 'app_settings'
/** One-shot: force showPageNumber off for existing installs; then user preference sticks. */
const MIGRATED_PAGE_NUMBER_OFF_KEY = 'migrated_page_number_off'

const MIN_CHARS = 20
const MAX_CHARS = 120
const MIN_BAR_WIDTH = 220
const MAX_BAR_WIDTH = 1200
const MIN_BAR_FONT_SIZE = 11
const MAX_BAR_FONT_SIZE = 22

/**
 * In-memory cache keyed by the active SQLite Database instance so hot-path
 * reads (e.g. every page turn render) avoid repeated SQLite queries + JSON.parse,
 * while tests that swap DB via _setDbForTesting automatically miss cache.
 */
let cachedDb: ReturnType<typeof getDb> | null = null
let cachedSettings: AppSettings | null = null

function defaultSettings(): AppSettings {
  return { ...DEFAULT_APP_SETTINGS, watchedFolder: null }
}

function upsertSetting(key: string, value: string): void {
  getDb()
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, value)
}

function hasMigrationFlag(key: string): boolean {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined
  return Boolean(row)
}

/**
 * Existing users may still have showPageNumber: true persisted.
 * One-shot migrate to false on load; flag prevents re-forcing if they turn it back on.
 */
function migratePageNumberOff(settings: AppSettings): AppSettings {
  if (hasMigrationFlag(MIGRATED_PAGE_NUMBER_OFF_KEY)) return settings
  upsertSetting(MIGRATED_PAGE_NUMBER_OFF_KEY, '1')
  if (!settings.showPageNumber) return settings
  const next: AppSettings = { ...settings, showPageNumber: false }
  upsertSetting(SETTINGS_KEY, JSON.stringify(next))
  return next
}

/** Read settings; on DB/native failure return defaults (never throw). */
export function getSettingsOrDefault(): AppSettings {
  try {
    return getSettings()
  } catch (err) {
    console.error('[WorkThief] getSettings failed — using defaults', err)
    return defaultSettings()
  }
}

export function getSettings(): AppSettings {
  const d = getDb()
  if (cachedSettings && cachedDb === d) {
    return { ...cachedSettings }
  }
  const row = d.prepare('SELECT value FROM settings WHERE key = ?').get(SETTINGS_KEY) as
    | { value: string }
    | undefined
  let settings: AppSettings
  if (!row) {
    settings = defaultSettings()
  } else {
    try {
      const parsed = JSON.parse(row.value) as Partial<AppSettings>
      settings = mergeWithDefaults(parsed)
    } catch {
      settings = defaultSettings()
    }
  }
  const migrated = migratePageNumberOff(settings)
  cachedDb = d
  cachedSettings = migrated
  return { ...migrated }
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const current = getSettings()
  const merged: AppSettings = { ...current, ...patch }
  if (typeof patch.charsPerPage === 'number') {
    merged.charsPerPage = clampChars(patch.charsPerPage)
  }
  if (patch.preferredEncoding !== undefined) {
    merged.preferredEncoding = normalizeEncoding(patch.preferredEncoding)
  }
  if (patch.moyuText !== undefined) {
    merged.moyuText = String(patch.moyuText)
  }
  if (patch.showPageNumber !== undefined) {
    merged.showPageNumber = Boolean(patch.showPageNumber)
  }
  if (patch.barX !== undefined) {
    merged.barX = normalizeCoord(patch.barX)
  }
  if (patch.barY !== undefined) {
    merged.barY = normalizeCoord(patch.barY)
  }
  if (typeof patch.barWidth === 'number') {
    merged.barWidth = clampBarWidth(patch.barWidth)
  }
  if (typeof patch.barFontSize === 'number') {
    merged.barFontSize = clampBarFontSize(patch.barFontSize)
  }
  if (typeof patch.barBgOpacity === 'number') {
    merged.barBgOpacity = clampBarBgOpacity(patch.barBgOpacity)
  }
  if (patch.barTextColor !== undefined) {
    merged.barTextColor = normalizeHexColor(patch.barTextColor)
  }
  const d = getDb()
  d.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(SETTINGS_KEY, JSON.stringify(merged))
  cachedDb = d
  cachedSettings = merged
  return { ...merged }
}

export function resetSettings(): AppSettings {
  const fresh = defaultSettings()
  const d = getDb()
  d.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(SETTINGS_KEY, JSON.stringify(fresh))
  cachedDb = d
  cachedSettings = fresh
  return { ...fresh }
}

function migrateHotkey(
  stored: string | undefined,
  nextDefault: string,
  legacyDefault: string
): string {
  if (stored == null || stored === '' || stored === legacyDefault) return nextDefault
  return stored
}

function mergeWithDefaults(parsed: Partial<AppSettings>): AppSettings {
  const d = defaultSettings()
  return {
    hotkeyNextPage: migrateHotkey(
      parsed.hotkeyNextPage,
      d.hotkeyNextPage,
      LEGACY_HOTKEY_DEFAULTS.hotkeyNextPage
    ),
    hotkeyPrevPage: migrateHotkey(
      parsed.hotkeyPrevPage,
      d.hotkeyPrevPage,
      LEGACY_HOTKEY_DEFAULTS.hotkeyPrevPage
    ),
    // Chapter hotkeys are menu-only; empty / legacy → stay empty.
    hotkeyNextChapter:
      parsed.hotkeyNextChapter === LEGACY_HOTKEY_DEFAULTS.hotkeyNextChapter
        ? ''
        : (parsed.hotkeyNextChapter ?? d.hotkeyNextChapter),
    hotkeyPrevChapter:
      parsed.hotkeyPrevChapter === LEGACY_HOTKEY_DEFAULTS.hotkeyPrevChapter
        ? ''
        : (parsed.hotkeyPrevChapter ?? d.hotkeyPrevChapter),
    hotkeyToggleHidden: migrateHotkey(
      parsed.hotkeyToggleHidden,
      d.hotkeyToggleHidden,
      LEGACY_HOTKEY_DEFAULTS.hotkeyToggleHidden
    ),
    watchedFolder: parsed.watchedFolder ?? d.watchedFolder,
    charsPerPage: clampChars(parsed.charsPerPage ?? d.charsPerPage),
    moyuText: parsed.moyuText ?? d.moyuText,
    showPageNumber: parsed.showPageNumber ?? d.showPageNumber,
    preferredEncoding: normalizeEncoding(parsed.preferredEncoding ?? d.preferredEncoding),
    barX: normalizeCoord(parsed.barX ?? d.barX),
    barY: normalizeCoord(parsed.barY ?? d.barY),
    barWidth: clampBarWidth(parsed.barWidth ?? d.barWidth),
    barFontSize: clampBarFontSize(parsed.barFontSize ?? d.barFontSize),
    barBgOpacity: clampBarBgOpacity(parsed.barBgOpacity ?? d.barBgOpacity),
    barTextColor: normalizeHexColor(parsed.barTextColor ?? d.barTextColor)
  }
}

function clampChars(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_APP_SETTINGS.charsPerPage
  return Math.max(MIN_CHARS, Math.min(MAX_CHARS, Math.round(n)))
}

function clampBarWidth(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_APP_SETTINGS.barWidth
  return Math.max(MIN_BAR_WIDTH, Math.min(MAX_BAR_WIDTH, Math.round(n)))
}

function clampBarFontSize(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_APP_SETTINGS.barFontSize
  return Math.max(MIN_BAR_FONT_SIZE, Math.min(MAX_BAR_FONT_SIZE, Math.round(n)))
}

function clampBarBgOpacity(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_APP_SETTINGS.barBgOpacity
  return Math.round(Math.max(0, Math.min(1, n)) * 100) / 100
}

function normalizeHexColor(v: unknown): string {
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim())) {
    return v.trim().toLowerCase()
  }
  return DEFAULT_APP_SETTINGS.barTextColor
}

function normalizeCoord(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v)
  return null
}

function normalizeEncoding(v: string): PreferredEncoding {
  if (v === 'utf-8' || v === 'gbk' || v === 'auto') return v
  return 'auto'
}
