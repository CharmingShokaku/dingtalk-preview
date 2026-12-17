# 钉钉多端预览（dingtalk-preview）

专为 **Antigravity 内置浏览器** 打造的钉钉容器多端原型预览插件。通过同源单端口服务 + 1:1 真实像素外壳，在调试本地前端原型或开发服务时直接对比手机端与 PC 端效果，并保持 **Inspect element to comment** 的精准定位。

## 功能特性

- **五种钉钉容器外壳**：
  - 手机端（默认 `375×812`）：**微应用**（状态栏 + 钉钉原生导航栏 + 底部安全区）、**沉浸式**（状态栏 + 安全区）
  - PC 端：**工作台内嵌**（默认 `1440×900`，还原钉钉桌面版顶部标题栏与左侧文字导航栏）、**独立窗口**（默认 `1024×720`）、**聊天侧边栏**（默认 `380×720`）
- **分辨率预设 + 自定义、可选适应窗口缩放**：每种容器提供常用机型/屏幕预设与 `280–3840` 自定义输入并自动记忆；默认保持 1:1 真实尺寸以确保 Inspect 精准，也支持一键切换「适应窗口」缩放全览。
- **1:1 真实尺寸 & 同源 Inspect**：无默认缩放、无脚本注入，不污染原型 DOM，Inspect 选中框与元素一一对应。
- **路由与滚动保留**：切换手机 / PC 或容器类型、触发刷新时自动保留当前页面路由与滚动位置比例。
- **双模式目标**：
  - **本地静态文件 / 文件夹**：内置安全静态服务，文件改动自动触发工作台热刷新（SSE）。
  - **本地开发服务（Vite / Next / Webpack 等）**：HTTP 反向代理（自动移除 `X-Frame-Options` 与 CSP `frame-ancestors`）+ WebSocket 透传支持 HMR。
- **零第三方依赖**：仅使用 Node.js 内置模块，克隆即可使用。

## 环境要求

- **Node.js ≥ 18**（已在 Node 24 上验证）

## 安装方式

### 新电脑安装

Windows（PowerShell）：

```powershell
git clone https://github.com/CharmingShokaku/dingtalk-preview.git "$env:USERPROFILE\.gemini\config\plugins\dingtalk-preview"
```

macOS / Linux：

```bash
git clone https://github.com/CharmingShokaku/dingtalk-preview.git ~/.gemini/config/plugins/dingtalk-preview
```

### 日常开发与更新

直接在该插件目录内修改代码，或在需要同步远程更新时进入目录执行 `git pull` 即可。

安装完成后，可在 Antigravity 的 **Plugins / Customizations** 页面确认 `dingtalk-preview` 已启用。

## 使用方法

### 开箱即用（推荐）

启用插件后，后台预览服务会随 Antigravity 自动常驻运行（状态与最近记录保存在 `~/.dingtalk-preview/state.json`）：

- 在 Antigravity 内置浏览器中直接打开 **`http://127.0.0.1:5788`**，会自动跳转到工作台并恢复上次使用的预览目标。
- 支持通过 `?target=` 一步直达指定原型，例如：`http://127.0.0.1:5788/?target=localhost:5173`。
- **插件内置规则**：在任何会话里让助手打开或预览本地原型，都会自动提供带钉钉外壳的工作台链接（无需每次重新说明）。如果在文件树里直接点击 `.html` 文件打开，内置浏览器不会自动套用外壳；此时可以对助手说「钉钉预览这个」，或直接把文件路径 / `49709` 本地预览地址粘贴到工作台顶部地址框。

### 在 Antigravity 对话中使用

也可以直接对助手描述你想预览的目标，例如：

- `用钉钉多端预览打开 localhost:5173`
- `在钉钉手机微应用容器里预览 C:\path\to\prototype.html`
- `检查这个页面在钉钉侧边栏里的显示效果`

助手会更新当前服务目标并给出一步直达链接，在 Antigravity 内置浏览器打开即可使用。

### 后备方式（手动 CLI 启动）

当 sidecar 服务不可用或需要独立启动时，可手动运行 CLI：

```bash
# 恢复上次目标或使用内置示例原型启动
node server/cli.mjs

# 预览本地开发服务
node server/cli.mjs http://localhost:5173
node server/cli.mjs localhost:5173

# 预览本地 HTML 目录或单文件
node server/cli.mjs ./dist
node server/cli.mjs ./index.html --port 5788
```

如果 `5788` 上已有运行中的 `dingtalk-preview` 服务，再次执行 CLI 会自动复用该实例并更新当前预览目标后退出。

## 当前限制

- 暂不支持手机真机扫码预览（仅监听 `127.0.0.1`）。
- 暂不模拟真实手机 User-Agent 与原生 Touch 物理事件。
- 暂不模拟钉钉 JSAPI（`dd.*`）运行环境。
