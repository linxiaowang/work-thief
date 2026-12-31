# WorkThief

[English](README.en.md)

轻量级跨平台摸鱼读 **TXT 小说** 工具：macOS 通过**菜单栏**纯文本展示，Windows 通过**透明置顶悬浮阅读条**展示；不占任务栏、不抢焦点，一键伪装或隐藏。

<p align="center">
  <img src="./resources/icon.png" width="96" height="96" alt="WorkThief 图标">
</p>

支持书架管理（移除 / 清理缺失书籍）、阅读进度与百分比、章节跳转（分组高亮当前章）、自动翻页、开机自启动、深色模式设置页（内置快捷键录制）及 Windows 悬浮条样式自定义。支持 **macOS & Windows**。

---

## 下载

<p align="center">
  <a href="https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Mac.dmg">
    <img src="https://img.shields.io/badge/macOS-下载%20DMG-000000?style=for-the-badge&logo=apple&logoColor=white" alt="下载 macOS 版">
  </a>
  <a href="https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Win-Setup.exe">
    <img src="https://img.shields.io/badge/Windows-安装版%20Setup-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="下载 Windows 安装版">
  </a>
  <a href="https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Win-Portable.exe">
    <img src="https://img.shields.io/badge/Windows-绿色版%20Portable-2B88D8?style=for-the-badge&logo=windows&logoColor=white" alt="下载 Windows 绿色版">
  </a>
</p>

| 平台 | 下载与说明 |
|------|------------|
| macOS（Apple Silicon，M 系列） | [WorkThief-Mac.dmg](https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Mac.dmg)，打开后拖入「应用程序」 |
| macOS（Intel） | 到 [Releases](https://github.com/linxiaowang/work-thief/releases/latest) 查看是否有 Intel 专用安装包 |
| Windows x64（安装版） | [WorkThief-Win-Setup.exe](https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Win-Setup.exe)，按向导安装 |
| Windows x64（绿色免安装版） | [WorkThief-Win-Portable.exe](https://github.com/linxiaowang/work-thief/releases/latest/download/WorkThief-Win-Portable.exe)，双击直接运行 |

更多版本说明、历史包与校验文件（`SHA256SUMS.txt`）：[Releases 页面](https://github.com/linxiaowang/work-thief/releases/latest)。

### 首次打开被系统拦截

安装包为开源未签名构建，首次打开可能被系统提示拦截，**不是文件损坏**：

- **macOS**（提示「已损坏」或「无法验证开发者」）：
  1. 弹窗点 **取消**（不要移到废纸篓）。
  2. 终端执行（路径按实际安装位置修改）：

  ```bash
  xattr -cr /Applications/WorkThief.app
  ```

  3. 再双击打开，或 **右键图标 → 打开 → 仍要打开**。必要时在 **系统设置 → 隐私与安全性** 里允许。

- **Windows**（弹出 SmartScreen 提示）：
  点击 **更多信息 → 仍要运行** 即可。

应用内置更新检查：启动后静默检查最新版本，也可以在右键菜单点击 **检查更新…**，下载完成后自动校验 `SHA256SUMS.txt` 并支持 Windows 安装版/绿色版一键更新重启（macOS 自动打开新版 DMG）。

---

## 快速上手

### macOS（菜单栏）
1. 打开 WorkThief，菜单栏**右侧**（靠近时钟）会出现文字；还没有书时会提示选 txt。
2. **左键**文字区域 → 选一本 `.txt`；或 **右键** → **选择小说…**。
3. **左键** → 下一页；**右键** → 菜单（进度、设置、书架、上下页、自动翻页、章节跳转、Boss、快捷键、开机自启、退出）。

### Windows（透明置顶悬浮阅读条）
1. 打开 WorkThief，屏幕**右下角**会出现无边框透明悬浮阅读条（不占任务栏与 Alt+Tab，不抢工作焦点）。
2. **拖动与调宽**：按住阅读条**任意位置**即可拖动；鼠标移至**左右边缘**出现缩放提示后可拖拉调整宽度，每页字数会动态重算。
3. **翻页与菜单**：**左键单击**阅读条或**鼠标滚轮上下滚动**翻页；**右键**阅读条或托盘图标弹出完整菜单；**左键单击**系统托盘图标可快速显隐阅读条。
4. 若阅读条被拖偏，可在右键菜单点击 **重置阅读条位置** 恢复到右下角。

### 设置项
右键 → **打开设置…**（适配系统深色模式，支持 `Esc` 关闭、`Enter` 保存）：
- 小说选择、每页最多字数上限、编码（自动 / UTF-8 / GBK）、是否显示页码
- Boss 伪装文字（留空时 macOS 显示实时 `HH:mm`）
- 开机自动启动
- **内置快捷键录制**与恢复默认
- **Windows 悬浮条样式**：字号、背景不透明度、文字颜色（含浅灰 / 纯白 / 深色预设）

## 快捷键

| macOS | Windows | 作用 |
|-------|---------|------|
| ⌘⌥. | Ctrl+Alt+. | 下一页 |
| ⌘⌥, | Ctrl+Alt+, | 上一页 |
| ⌘⌥M | Ctrl+Alt+M | Boss：macOS 切换为「工作中」等伪装（留空显示 `HH:mm`）；Windows **彻底隐藏悬浮条**；再按一次恢复 |

- **权限说明**：仅 **macOS** 需要 **辅助功能** 权限（授权后**重启一次** WorkThief）；Windows 无需额外权限。
- **自定义**：可在 **设置页** 或 **右键 → 快捷键** 里点击录制新组合键；**Esc** 取消录制；**恢复默认** 可还原上表。
- 章节跳转在 **右键菜单** 里选（超过 100 章时自动分组并标记当前所在分组），没有默认章节快捷键。

## 文件夹自动导入（可选）

把 `.txt` 放进 **文稿/WorkThief**（`Documents/WorkThief`，可在设置里改路径），新文件会自动进书架；文件被删除后会自动标记为缺失，可在书架菜单一键清理。第一次用也可以只用「选择小说」选文件。

## 常见问题

- **只支持 TXT**，不支持 EPUB 等格式。
- **中文乱码**：设置里把编码改成 UTF-8 或 GBK，或选「自动」，保存后正文与章节目录会自动同步重新解析。
- **热键没反应**：macOS 请确认已授予辅助功能权限并重启应用；Windows 请检查是否与其他软件快捷键冲突，可在设置中更换组合键。
- **Windows 找不到阅读条**：点击系统托盘图标显隐，或右键托盘图标选择 **重置阅读条位置**。
- **阅读记录在哪**：
  - macOS：`~/Library/Application Support/WorkThief`
  - Windows：`%APPDATA%\WorkThief`  
  卸载后如需彻底清理数据，删除对应目录即可。

## 开发者

从源码运行需要 Node 20+ 与 [pnpm](https://pnpm.io/)：`git clone` → `pnpm install` → `pnpm dev`。Apple Silicon 请用 arm64 版 Node；原生模块异常时可执行 `pnpm setup`。

- 打包 macOS（arm64 DMG）：`pnpm dist`
- 打包 Windows（x64 NSIS + Portable）：`pnpm dist:win`
- 维护者推送 `v*` 标签会触发 GitHub Actions 双平台自动构建并发布到 Release，见 [`.github/workflows/release.yml`](./.github/workflows/release.yml)；PR / `main` 分支 CI 检查见 [`.github/workflows/ci.yml`](./.github/workflows/ci.yml)。
- 设计与实现细节见 [`DESIGN.md`](./DESIGN.md)。

## 许可证

MIT
