# WorkThief

[简体中文](README.md)

Lightweight cross-platform **TXT novel** sneak-reader: displays text right in the **macOS menu bar** or via a **transparent always-on-top floating bar on Windows**—off the taskbar, never steals focus, one hotkey to disguise or hide.

<p align="center">
  <img src="./resources/icon.png" width="96" height="96" alt="WorkThief icon">
</p>

Features bookshelf management (remove / clean missing books), reading progress & percentage, chapter jump (with active group indicator), auto-paging, launch at login, dark-mode settings with inline hotkey recording, and Windows floating bar customization. **macOS & Windows**.

---

## Download

<p align="center">
  <a href="https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Mac.dmg">
    <img src="https://img.shields.io/badge/macOS-Download%20DMG-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download macOS">
  </a>
  <a href="https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Win-Setup.exe">
    <img src="https://img.shields.io/badge/Windows-Installer%20Setup-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Download Windows Installer">
  </a>
  <a href="https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Win-Portable.exe">
    <img src="https://img.shields.io/badge/Windows-Portable-2B88D8?style=for-the-badge&logo=windows&logoColor=white" alt="Download Windows Portable">
  </a>
</p>

| Platform | Download & Notes |
|----------|------------------|
| macOS (Apple Silicon, M series) | [WorkThief-Mac.dmg](https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Mac.dmg) → drag to Applications |
| macOS (Intel) | Check [Releases](https://github.com/linxiaowang/work-thief/releases/latest) for an Intel build if listed |
| Windows x64 (Installer) | [WorkThief-Win-Setup.exe](https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Win-Setup.exe) → run setup wizard |
| Windows x64 (Portable) | [WorkThief-Win-Portable.exe](https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Win-Portable.exe) → run directly without installing |

Version notes, older builds, and checksums (`SHA256SUMS.txt`): [Releases](https://github.com/linxiaowang/work-thief/releases/latest).

### First launch blocked by the OS

Builds are **unsigned**. The OS may warn on first launch—the file is not corrupt:

- **macOS** (“app is damaged” or unverified developer):
  1. Click **Cancel** (don’t move to Trash).
  2. In Terminal (adjust the path if needed):

  ```bash
  xattr -cr /Applications/WorkThief.app
  ```

  3. Open again, or **Right-click → Open → Open anyway**. Allow in **System Settings → Privacy & Security** if prompted.

- **Windows** (SmartScreen prompt):
  Click **More info → Run anyway**.

Built-in updater: silently checks for new releases on startup or via **Check for updates…** in the right-click menu, verifies downloads against `SHA256SUMS.txt`, and supports one-click upgrade & restart on Windows (Installer & Portable) or opens the verified DMG on macOS.

---

## Quick start

### macOS (Menu bar)
1. Launch WorkThief; text appears on the **right** of the menu bar (near the clock). With no book loaded, it prompts you to pick a txt.
2. **Left-click** the text → choose a `.txt`; or **right-click** → **Choose novel…**.
3. **Left-click** → next page; **right-click** → menu (progress, settings, library, prev/next, auto-paging, chapters, Boss, hotkeys, launch at login, quit).

### Windows (Floating reader bar)
1. Launch WorkThief; a frameless transparent floating bar appears at the **bottom-right** above the taskbar (`skipTaskbar`, never steals focus).
2. **Move & resize**: drag **anywhere on the bar** to reposition; hover the **left or right edge** to reveal resize cues and drag horizontally to adjust characters per page dynamically.
3. **Turn pages & menu**: **left-click** the bar or **scroll the mouse wheel** to turn pages; **right-click** the bar or tray icon for the full menu; **left-click** the tray icon to quickly show/hide the bar.
4. If the bar gets moved off-screen, choose **Reset bar position** from the right-click menu.

### Settings
Right-click → **Settings…** (supports dark mode, `Esc` to close, `Enter` to save):
- Novel selection, max chars per page, encoding (Auto / UTF-8 / GBK), page number display
- Boss decoy text (when empty, macOS displays a live `HH:mm` clock)
- Launch at login
- **Inline hotkey recording** and restore defaults
- **Windows floating bar appearance**: font size, background opacity, text color (with light-gray / white / dark presets)

## Hotkeys

| macOS | Windows | Action |
|-------|---------|--------|
| ⌘⌥. | Ctrl+Alt+. | Next page |
| ⌘⌥, | Ctrl+Alt+, | Previous page |
| ⌘⌥M | Ctrl+Alt+M | Boss: on macOS swaps menu bar to decoy text (or live `HH:mm` when empty); on Windows **completely hides the floating bar**; press again to resume |

- **Permissions**: **Accessibility** permission is **macOS-only** (**restart WorkThief** after granting). Windows needs no extra permission.
- **Rebinding**: record new combos from **Settings** or **Right-click → Hotkeys**; **Esc** cancels recording; **Restore defaults** resets the table.
- Chapter jumps are in the **right-click menu** only (automatically grouped in chunks of 100 with an active indicator; no default chapter hotkeys).

## Folder watch (optional)

Drop `.txt` files into **Documents/WorkThief** (path configurable in settings) to add them automatically. Deleted files are flagged as missing and can be cleaned up in one click from the library menu. You can also import via **Choose novel** only.

## FAQ

- **TXT only**—no EPUB, etc.
- **Garbled Chinese**: try UTF-8 or GBK in settings (or Auto); saving re-parses both body text and chapter titles.
- **Hotkeys not working**: on macOS, confirm Accessibility permission and restart the app; on Windows, check for conflicts with other apps and rebind in Settings.
- **Can’t find the Windows bar**: click the system tray icon to toggle visibility, or right-click it and choose **Reset bar position**.
- **Where data lives**:
  - macOS: `~/Library/Application Support/WorkThief`
  - Windows: `%APPDATA%\WorkThief`  
  Delete that folder after uninstalling to wipe library/progress.

## Developers

Node 20+ and [pnpm](https://pnpm.io/): `git clone` → `pnpm install` → `pnpm dev`. Use arm64 Node on Apple Silicon; run `pnpm setup` if native modules fail.

- Package macOS (arm64 DMG): `pnpm dist`
- Package Windows (x64 NSIS + Portable): `pnpm dist:win`
- Maintainers: push a `v*` tag to trigger dual-platform CI builds and publish to GitHub Releases—see [`.github/workflows/release.yml`](./.github/workflows/release.yml) and [`.github/workflows/ci.yml`](./.github/workflows/ci.yml).
- Design notes: [`DESIGN.md`](./DESIGN.md).

## License

MIT
