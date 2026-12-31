import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getVersion: () => '0.6.1',
    getPath: () => '/tmp',
    quit: vi.fn()
  },
  dialog: { showMessageBox: vi.fn() },
  net: { fetch: vi.fn() },
  Notification: Object.assign(class {}, { isSupported: () => false }),
  shell: { openExternal: vi.fn(), openPath: vi.fn() }
}))

const { compareVersions, parseSha256Sums, selectReleaseAsset } = await import('./updater')

describe('updater helpers', () => {
  it('compares semver-like version strings', () => {
    expect(compareVersions('v0.6.1', '0.6.1')).toBe(0)
    expect(compareVersions('0.6.2', 'v0.6.1')).toBe(1)
    expect(compareVersions('v0.6.1', '0.7.0')).toBe(-1)
    expect(compareVersions('v1.0', '0.9.9')).toBe(1)
    expect(compareVersions('v0.6.2-beta.1', '0.6.1')).toBe(1)
  })

  it('parses SHA256SUMS.txt lines with spaces or asterisk markers', () => {
    const hashA = 'a'.repeat(64)
    const hashB = 'B'.repeat(64)
    const text = [
      `${hashA}  WorkThief-Win-Setup.exe`,
      `${hashB} *dist/WorkThief-Mac.dmg`,
      'invalid line'
    ].join('\n')
    const map = parseSha256Sums(text)
    expect(map.get('WorkThief-Win-Setup.exe')).toBe(hashA)
    expect(map.get('WorkThief-Mac.dmg')).toBe(hashB.toLowerCase())
    expect(map.size).toBe(2)
  })

  it('selects matching asset for Windows NSIS, Windows Portable, and macOS', () => {
    const assets = [
      { name: 'WorkThief-Mac.dmg', browser_download_url: 'https://example.com/mac.dmg' },
      { name: 'WorkThief-Win-Setup.exe', browser_download_url: 'https://example.com/setup.exe' },
      {
        name: 'WorkThief-Win-Portable.exe',
        browser_download_url: 'https://example.com/portable.exe'
      },
      { name: 'SHA256SUMS.txt', browser_download_url: 'https://example.com/SHA256SUMS.txt' }
    ]

    const winSetup = selectReleaseAsset(assets, 'win32', false)
    expect(winSetup.asset?.name).toBe('WorkThief-Win-Setup.exe')
    expect(winSetup.sha256Asset?.name).toBe('SHA256SUMS.txt')

    const winPortable = selectReleaseAsset(assets, 'win32', true)
    expect(winPortable.asset?.name).toBe('WorkThief-Win-Portable.exe')

    const mac = selectReleaseAsset(assets, 'darwin', false)
    expect(mac.asset?.name).toBe('WorkThief-Mac.dmg')
    expect(mac.sha256Asset?.name).toBe('SHA256SUMS.txt')

    const fallbackWin = selectReleaseAsset(
      [{ name: 'WorkThief-Win-Portable.exe', browser_download_url: 'https://example.com/p.exe' }],
      'win32',
      false
    )
    expect(fallbackWin.asset?.name).toBe('WorkThief-Win-Portable.exe')
    expect(fallbackWin.sha256Asset).toBeNull()
  })
})
