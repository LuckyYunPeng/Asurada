# Changelog / 更新日志

## v0.8.3（2026-12-18）

### Features

- Search by provider or model name in Settings. Combine keywords such as `glm flash` in any order. Search ignores case.
- Use the arrow keys to navigate results, Enter to select a model, or Esc to close the list.

### 新功能

- 在设置中选择模型时，可以搜索渠道名或模型名。支持用空格组合多个关键词，例如 `glm flash`，不区分大小写和顺序。
- 支持用方向键浏览结果，按 Enter 选择模型，按 Esc 关闭列表。

## v0.8.2（2026-12-15）

### Fixes

- Asurada now sets the upstream automatically when you first push a new branch. If a branch with the same name already has new commits on the remote, Asurada rebases your changes and retries the push. If conflicts occur, it cancels the rebase and keeps your local commit.
- The main panel and diff window now tell you when a local commit succeeded but the push failed.

### 修复

- 新分支首次推送成功后会自动关联远端同名分支。如果远端同名分支已有新提交，Asurada 会自动拉取、变基并重新推送。遇到冲突时会撤销变基，保留本地提交。
- 本地提交成功但推送失败时，主面板和差异窗口会明确提示「已提交，推送失败」。

## v0.8.1（2026-12-12）

### Fixes

- Restored smooth slide-and-fade animations when expanding and collapsing the edge panel by driving the native macOS window (`NSAnimationContext`) directly, keeping the underlying frosted glass (`NSVisualEffectView`) and panel content perfectly synchronized.
- Fixed push-success and other toast notifications getting stuck on screen indefinitely in the macOS floating panel by adding a deterministic auto-dismiss timer and clearing active toasts when collapsing the panel.

### 修复

- 修复点击悬浮按钮展开主面板缺少动画的问题：改用 macOS 原生 `NSAnimationContext` 同步驱动整窗滑入/滑出与淡入/淡出，让底层原生毛玻璃与面板内容完全同步过渡。
- 修复推送成功等底部消息提示在悬浮面板里久久不消失的问题：为 toast 增加兜底自动关闭定时器，并在提示过期或收起面板时主动清除残留提示。

## v0.8.0（2026-12-12）

### Features

- Per-agent model configuration: pick a faster, lighter model (or enter any custom model ID) for each AI agent in Settings → Commit instead of always using the agent's default model, with one-click testing.

### Improvements

- Native macOS frosted glass UI: upgraded the edge panel and the Diff window header/sidebar with native `NSVisualEffectView` translucency that stays synced with light/dark appearance, softened amber glass styling for ready-to-commit actions, grouped Diff toolbar controls, added a clearable file search bar, and unified the floating zoom bar into a single glass pill.
- Cleaner menu bar: removed the top menu bar tray icon. Quit Asurada anytime from Settings → About or by right-clicking the screen-edge tag.

### Fixes

- Replaying the intro from Settings now shows "Done" on the final step and exits directly back to the app without re-running initial environment checks.

### 新功能

- 支持为每个 AI Agent 单独配置模型：在「设置 → 提交」里可为当前 Agent 选择轻量快捷模型或自定义输入任意模型名（不再强制使用 Agent 默认模型），并支持一键测试验证。

### 改进

- macOS 原生毛玻璃 UI 升级：主面板与差异窗口顶栏/侧栏接入原生 `NSVisualEffectView` 桌面穿透毛玻璃并跟随浅色/深色外观同步切换；优化待提交卡片与推送按钮为柔和琥珀玻璃风格；差异窗口顶栏按功能分组、文件树筛选框支持搜索图标与一键清空、底部缩放条整合为单一磨砂胶囊。
- 精简系统菜单栏：不再显示顶部状态栏托盘图标，可随时在「设置 → 关于」底部或右键点击屏幕边缘小标签退出应用。

### 修复

- 从设置重看引导时，最后一步显示「完成」，点击或按 Esc 直接退出引导，不再重复走初始化环境检查。

## v0.7.3（2026-12-12）

### Fixes

- Fixed window jitter and flashing on launch by keeping the panel hidden until its macOS floating panel properties and rounded edge coordinates are applied, and skipping redundant frame updates.
- Fixed panel height oscillation during transitions caused by transient scrollbars changing content width, and prevented rapid expand/collapse or post-drag callbacks from snapping the panel back.

### 修复

- 修复打开应用时窗口可能抖动或闪跳的问题：主窗口在完成 macOS 悬浮面板配置和整数坐标定位后再显示，并跳过无变化的重复定位。
- 修复面板高度过渡时滚动条闪现导致的内容宽度跳变与高度震荡，以及快速收起/展开或拖动后延迟回调误缩窗的问题。

## v0.7.2（2026-11-07）

### Improvements

- Asurada no longer shows up in the Dock or the Command+Tab switcher. Open it from the tag on the screen edge or the menu bar icon.
- Updated the app icon.

### 改进

- Asurada 不再出现在 Dock 和 Command+Tab 切换列表中，通过屏幕边缘的标签或菜单栏图标打开
- 更新应用图标

## v0.7.1（2026-11-06）

### 修复

- 改动较多的文件，在变更窗口里滚动不再卡顿
- 面板顶部控件获得焦点时，焦点框不再被裁掉一截

## v0.7.0（2026-11-06）

### Features

- Search projects: type in the box at the top of the project list to filter by name or path. Press Esc to clear it.
- Copy log: when a commit fails, click the copy button on that row to copy the full error, which makes it easier to troubleshoot or share.

### 新功能

- 项目搜索：在项目列表顶部输入关键词，可按名称或路径筛选项目，按 Esc 清空。
- 复制日志：提交失败时，点击该行的复制按钮即可复制完整报错，方便排查或发给别人看。

## v0.6.0（2026-11-06）

### Features

- Faster commits: once a project's changes stop changing, Asurada writes the commit message in the background, so clicking Commit only waits for git. Turn it on or off and set how often to check in Settings. Nothing is generated when there are no changes.
- Sort projects: choose Recently updated, Uncommitted first, Name, or Date added from the top of the project list. Recently updated is the default, so the project you're working on stays on top.
- The diff window shows the current branch next to the project name.

### Improvements

- Settings are grouped into General, Commit, and About, with a back arrow in the top-left corner.
- Tidier diff window header: the project name, branch, and change counts line up and are easier to tell apart.
- The project list no longer has extra space on the right when it scrolls.

### 新功能

- 提交更快：项目改动停下来后，Asurada 会在后台提前生成提交信息，点提交时只需等 git 推送。可以在设置中开关，并调整检查间隔；没有改动时不会生成。
- 项目排序：在项目列表顶部选择「最近更新」「待提交优先」「名称」或「添加顺序」。默认按最近更新排列，正在改的项目排在最上面。
- 差异窗口在项目名旁显示当前分支。

### 改进

- 设置页分为「通用」「提交」「关于」三组，左上角新增返回箭头。
- 差异窗口标题栏更整齐：项目名、分支和改动统计对齐，层次更清楚。
- 项目列表出现滚动条时，右侧不再多出留白。

## v0.5.2（2026-11-05）

### Fixes

- The entry button no longer jumps up when you open the panel.

### 修复

- 修复展开面板时入口按钮会往上跳一下的问题。

## v0.5.1（2026-11-05）

### Features

- Intel Macs are now supported alongside Apple Silicon. Download `*_aarch64.dmg` for Apple Silicon or `*_x64.dmg` for Intel; the in-app updater fetches the build for your Mac.

### 新功能

- 新增 Intel 芯片 Mac 安装包，Apple Silicon 和 Intel 机型都能下载安装，App 内更新会自动下载对应芯片的版本。

## v0.5.0（2026-11-05）

### Features
- Choose your AI agent for commit messages: Asurada detects Pi, Claude Code, Codex, Grok, OpenCode and Kimi on your Mac. Pick one on first launch, and switch or test it anytime in Settings. If none is installed, you'll see install commands you can copy.
- Commit messages now cover only what you commit: Asurada reads the diff itself and sends it to the agent in a short, separate session, so partial commits are described accurately and lock files and generated files don't add noise.
- Add many projects at once: the "+" button now offers "Scan a folder…", which finds every Git repository in a folder so you can tick the ones to add.

### Improvements
- A rewritten five-page introduction. Tap the page dots to jump to any page.
- Tooltips are easier to read in dark mode.

### 新功能
- 自选 AI Agent 生成提交信息：自动检测本机的 Pi、Claude Code、Codex、Grok、OpenCode、Kimi，首次启动时选择，之后可在设置中随时切换和测试；一个都没装时会给出可复制的安装命令
- 提交信息只描述你提交的内容：Asurada 自己读取改动交给 Agent，在独立短会话里生成，部分提交也能写准，lock 文件和生成文件不再干扰
- 批量添加项目：「+」按钮新增「扫描文件夹…」，自动找出文件夹里的所有 Git 仓库，勾选后一次添加

### 改进
- 重写了五页新手引导，点击底部圆点可直接跳转
- 深色模式下的提示框更易读

## v0.4.0（2026-11-05）

### Features
- Commit only the files you pick: tick files or folders in the diff window to commit and push just those; everything else stays in your working tree. Test files hidden from view are still included.
- Discard changes: right-click a file or folder in the diff window and choose "Discard Changes…" to revert it to the last commit (new files are deleted). This can't be undone.
- Zoom the diff: press ⌘+ / ⌘- (or use the controls at the bottom) to resize code and the file list together; click the percentage or press ⌘0 to reset. Your zoom level is remembered.
- The Settings button shows a red dot when a new version is available.

### Improvements
- Cleaner checkboxes in the diff window file list.

### 新功能
- 只提交选中的文件：在差异窗口勾选文件或目录，只提交并推送选中的部分，其余改动留在工作区；隐藏的测试文件照常一起提交
- 丢弃改动：在差异窗口右键文件或目录，选择「丢弃改动…」即可恢复到上次提交的状态，新增的文件会被删除，无法撤销
- 差异缩放：按 ⌘+ / ⌘-（或点底部的缩放按钮）同时放大缩小代码和文件列表，点击百分比或按 ⌘0 恢复，会记住上次的比例
- 有新版本时，设置按钮上会显示红点提示

### 改进
- 差异窗口文件列表的勾选框换了更清爽的样式

## v0.3.0（2026-11-05）

### Features
- New Pull button on project rows and in the diff window: fast-forward pulls remote commits in one click (never creates merge commits).

### Improvements
- Notifications have a new, cleaner look, consistent between the main panel and the diff window.
- Project row actions now use outlined buttons with tooltips.
- The diff window always uses a side-by-side layout; the layout toggle is removed.

### Fixes
- In colorblind mode, highlighted words in the diff have higher text contrast and are easier to read.

### 新功能
- 项目行和差异窗口新增「拉取」按钮：一键快进拉取远端新提交，不会产生合并提交

### 改进
- 提示消息换了更简洁的新样式，主面板和差异窗口保持一致
- 项目行的操作按钮改为描边样式，并带悬停提示
- 差异窗口固定为左右对比，去掉了对比方式切换

### 修复
- 色弱模式下，差异中高亮的词文字对比度更高，更容易看清

## v0.2.0 (2026-11-05)

### Features
- UI supports Chinese and English (follows the system language by default; switchable in Settings). Generated commit messages follow the selected language.
- Click the logo or brand name in the top-left to return to the project list.
- New-user tip: on first use, a banner at the top of the panel says to click a project with changes to review the diff; it hides after you have used it.

### Improvements
- Default shortcut is now ⌃E (Control + E). Custom shortcuts already set are unchanged.
- The “one click stages all changes, commits, and pushes” hint stops staying after the first successful commit.
- More spacing in the diff window toolbar so English UI is less cramped.
- Downloaded `.dmg` installers are Apple-notarized, so Gatekeeper no longer blocks opening them.

### Fixes
- Opening the diff window in dark mode no longer flashes white first.

### 新功能
- 界面支持中文和英文，默认跟随系统语言，可在设置中切换；生成的提交信息也跟随所选语言
- 点击左上角的 logo 或品牌名即可回到项目列表
- 新用户引导：首次使用时在面板顶部提示「点击有改动的项目，可查看本次改动」，学会后自动隐藏

### 改进
- 默认快捷键改为 ⌃E（Control + E），已自定义过快捷键的不受影响
- 「一键会暂存全部变更、提交并推送」提示在第一次成功提交后不再常驻
- 差异窗口顶栏控件间距加大，英文界面下不再拥挤
- 下载的 dmg 安装包也经过苹果公证，打开时不再被系统拦截

### 修复
- 暗色模式下打开差异窗口时会先闪一下白色

## v0.1.1 (2026-11-05)

First public release.

### Features
- Edge-docked panel: expand/collapse, drag to reposition; global shortcut (default Option+Command+G, changeable in Settings).
- One-click commit and push: `pi` writes the commit message; rejected pushes auto rebase and retry; conflicts are aborted safely.
- Collapsed result bubble for commit outcomes, with running and pending-change status.
- Diff window: directory tree of changed files, syntax highlighting and whole-word comparison; hide test files; color-vision-friendly mode.
- Diff file context menu: Open, Open With, Reveal in Finder, copy path/name.
- Settings: light / dark / system appearance, launch at login, confirm before commit.
- In-app update check with one-click download, install, and restart.
- Startup environment check for `pi`, `git`, and related tools.

### Improvements
- Apps launched from Finder can still find `pi` installed via nvm and similar tools.
- Diff window stays pre-warmed for faster opens.
- Neutral color palette and Geist typeface.

### 新功能
- 屏幕边缘停靠面板：点击展开、收起，可拖动调整停靠位置；支持全局快捷键（默认 Option+Command+G，可在设置中修改）
- 一键提交并推送：由 pi 生成提交信息，推送被拒时自动 rebase 重试，冲突时自动撤回
- 收起时用气泡提示提交结果，并显示运行中与待提交状态
- 差异窗口：目录树浏览变更文件，语法高亮与整词对比；可隐藏测试文件，提供色弱模式
- 差异窗口文件右键菜单：打开、打开方式、在访达中显示、复制路径和名称
- 设置：浅色/深色/跟随系统外观、开机自启动、提交前确认
- 应用内检查更新，一键下载安装并重启
- 启动时自动检查 pi、git 等运行环境

### 改进
- 从访达启动时也能找到通过 nvm 等方式安装的 pi
- 差异窗口常驻预热，打开更快
- 界面采用中性配色和 Geist 字体
