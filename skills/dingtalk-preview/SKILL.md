---
name: dingtalk-preview
description: 在钉钉多端容器（手机微应用、手机沉浸式、PC 工作台内嵌、PC 独立窗口、PC 聊天侧边栏）中预览本地前端原型或开发服务。当用户提到「钉钉预览」「多端预览」「手机端/PC 端预览」「在钉钉微应用/工作台/侧边栏容器里查看原型」「dingtalk preview」时触发。
---

# 钉钉多端预览（dingtalk-preview）

用于在 Antigravity 内置浏览器中按 1:1 真实尺寸预览本地原型或开发服务，保留同源 **Inspect element to comment** 精准定位，并在切换端与刷新时保留当前路由与滚动比例。

## 1. 确定预览目标（target）

从用户输入中提取以下任一目标；若未指定目标，则不传参数直接运行以打开内置示例：

- 本地开发服务 URL（如 `http://localhost:5173`、`localhost:3000`、`127.0.0.1:8080`）
- 本地 HTML 文件夹或 `.html` 文件的绝对路径

## 2. 检查或更新后台预览服务

首先检查常驻预览服务是否已经在运行（默认端口 `5788`）：

```powershell
Invoke-WebRequest -Uri "http://127.0.0.1:5788/__dtp/api/state" -UseBasicParsing
```

- **已在运行**：若指定了新 `target`，通过 `POST /__dtp/api/target` 更新目标：

  ```powershell
  $body = @{ target = "<target>" } | ConvertTo-Json -Compress
  Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:5788/__dtp/api/target" -ContentType "application/json" -Body $body
  ```

- **未在运行**：取本 `SKILL.md` 所在目录往上两级的 `server/cli.mjs`（即插件根目录 `skills/dingtalk-preview/SKILL.md` 对应的 `../../server/cli.mjs`，通常在 `~/.gemini/config/plugins/dingtalk-preview/server/cli.mjs`），用 `run_command`（`IsDaemon=true`、`WaitMsBeforeAsync=3000`）启动后备服务：

  ```powershell
  node "<abs_plugin_dir>/server/cli.mjs" "<target>"
  ```

  从命令输出中的 `DingTalk Preview: http://127.0.0.1:<port>/__dtp/` 读取实际端口（默认 `5788`）。

## 3. 交给用户打开

将一步直达链接提供给用户，请用户在 **Antigravity 内置浏览器**中打开（`<encoded_target>` 为 `target` 经 URL 编码后的值；未指定 `target` 时直接给 `http://127.0.0.1:<port>/`）：

`http://127.0.0.1:<port>/?target=<encoded_target>`

**不要自己用浏览器工具或脚本抓取、检查这个工作台页面。**

## 4. 解读 Inspect 评论与修改原型源码

当用户在内置浏览器中使用 **Inspect element to comment** 提出修改意见时：

- **区分外壳与原型**：带有 `dtp-` 前缀 class 的元素属于工作台与钉钉外壳，**不是**用户代码；`<iframe>` 内部的元素才是原型源码。
- **识别受影响端与分辨率**：结合工作台 URL 中的 `device`（`mobile` / `pc`）、`mode`、`w`、`h` 参数（如 `w=1440&h=900`），或用户的描述判断具体容器与当前画布尺寸。若 URL 中带有 `fit=1`，表示工作台当前处于「适应窗口」缩放预览模式，此时 Inspect 选中框可能存在轻微偏移；需要精确点选时请提醒用户切回 `100%`。
- **仅改原型项目源码**：直接去修改用户的原型代码（不要改插件外壳），使用响应式 CSS / media query 区分不同尺寸，不要为单一端写死而破坏另一端。

### 钉钉容器预设与内容区尺寸计算

工作台默认按 **1:1 真实像素**渲染（可选 `280–3840` 范围内的自定义宽高 `w×h`）：

| 端 | 容器模式（`mode`） | 常用预设（默认加粗） | 内容区计算（iframe 实际可用尺寸） |
| :--- | :--- | :--- | :--- |
| 手机 | `miniapp`（微应用） | **375×812**、390×844、393×852、430×932、360×800、412×915 | `(w - 2) × (h - 124)`（扣除边框、状态栏、钉钉导航栏与安全区） |
| 手机 | `immersive`（沉浸式） | **375×812**、390×844、393×852、430×932、360×800、412×915 | `(w - 2) × (h - 80)`（扣除边框、状态栏与底部安全区） |
| PC | `workbench`（工作台内嵌） | 1280×720、1366×768、**1440×900**、1536×826、1920×1032 | `(w - 144) × (h - 40)`（扣除左侧 143px 导航栏、顶部 39px 标题栏及 1px 内容区边框） |
| PC | `window`（独立窗口） | **1024×720**、1200×800、1440×900 | `(w - 2) × (h - 42)`（扣除边框与顶部 40px 标题栏） |
| PC | `sidebar`（聊天侧边栏） | **380×720**、420×860、380×900 | `(w - 2) × (h - 46)`（扣除边框与顶部 44px 面板标题栏） |

## 5. 修改后提醒复检

完成源码修改后，提醒用户在工作台中切换手机端与 PC 端分别查看效果（本地静态文件改动会自动触发 SSE 刷新，开发服务会通过 WebSocket HMR 自动更新）。
