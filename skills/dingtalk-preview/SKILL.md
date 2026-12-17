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

## 2. 启动后台预览服务

CLI 脚本位于本 `SKILL.md` 所在目录往上两级的 `server/cli.mjs`：

- 本文件相对插件根目录路径：`skills/dingtalk-preview/SKILL.md`
- 解析绝对路径：取本文件所在目录的 `../..` 下的 `server/cli.mjs`（例如已安装插件通常在 `~/.gemini/config/plugins/dingtalk-preview/server/cli.mjs`）。

使用 `run_command` 启动服务（务必设置 `IsDaemon=true`、`WaitMsBeforeAsync=3000`）：

```powershell
node "<abs_plugin_dir>/server/cli.mjs" "<target>"
```

- 如果 `5788` 端口上已有运行中的 `dingtalk-preview` 服务，CLI 会自动把新 `target` 写入运行中实例并直接退出（exit 0），这是预期行为。
- 从命令输出中的 `DingTalk Preview: http://127.0.0.1:<port>/__dtp/` 读取实际端口（默认 `5788`）。

## 3. 交给用户打开

将工作台链接提供给用户，请用户在 **Antigravity 内置浏览器**中打开：

`http://127.0.0.1:<port>/__dtp/?device=mobile&mode=miniapp`

**不要自己用浏览器工具或脚本抓取、检查这个工作台页面。**

## 4. 解读 Inspect 评论与修改原型源码

当用户在内置浏览器中使用 **Inspect element to comment** 提出修改意见时：

- **区分外壳与原型**：带有 `dtp-` 前缀 class 的元素属于工作台与钉钉外壳，**不是**用户代码；`<iframe>` 内部的元素才是原型源码。
- **识别受影响端**：结合工作台 URL 中的 `device`（`mobile` / `pc`）和 `mode` 参数，或用户的描述判断具体容器。
- **仅改原型项目源码**：直接去修改用户的原型代码（不要改插件外壳），使用响应式 CSS / media query 区分不同尺寸，不要为单一端写死而破坏另一端。

### 钉钉容器参考尺寸（1:1 真实像素）

| 端 | 容器模式（`mode`） | 外壳尺寸 | 内容区（iframe 实际可用尺寸） |
| :--- | :--- | :--- | :--- |
| 手机 | `miniapp`（微应用） | `375×812` | `373×688`（扣除状态栏、钉钉导航栏与安全区） |
| 手机 | `immersive`（沉浸式） | `375×812` | `373×732`（扣除状态栏与底部安全区） |
| PC | `workbench`（工作台内嵌） | `1280×800` | `1214×758`（扣除左侧 64px 导航栏与顶部 40px 标签栏） |
| PC | `window`（独立窗口） | `1024×720` | `1022×678`（扣除顶部 40px 标题栏） |
| PC | `sidebar`（聊天侧边栏） | `380×720` | `378×674`（扣除顶部 44px 面板标题栏） |

## 5. 修改后提醒复检

完成源码修改后，提醒用户在工作台中切换手机端与 PC 端分别查看效果（本地静态文件改动会自动触发 SSE 刷新，开发服务会通过 WebSocket HMR 自动更新）。
