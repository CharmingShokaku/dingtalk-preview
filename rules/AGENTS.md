# 钉钉多端预览（默认打开方式）

凡是需要让用户在 Antigravity 内置浏览器查看**本地 HTML 原型**（`.html` 文件或目录）或**本地开发服务**（`localhost` / `127.0.0.1:<port>`，含 `127.0.0.1:49709/local-html/...` 这类本地 HTML 预览地址）时，默认给出钉钉工作台链接，**不要**直接给原始 `file://` 或原始本地地址：

- 目标优先使用本地文件或目录的**绝对路径**；若只有 `49709/local-html` 地址而未知对应文件路径，直接把该 URL 作为目标。
- 给出链接前先检查 `Invoke-WebRequest -Uri "http://127.0.0.1:5788/__dtp/api/state" -UseBasicParsing`；若服务未运行，按 `dingtalk-preview` skill 的后备方式用 CLI 启动。
- 统一提供链接：`http://127.0.0.1:5788/?target=<encodeURIComponent(目标)>`。
- 解读 `Inspect element to comment` 评论及修改源码后的复检提醒，参照 `dingtalk-preview` skill（`dtp-` 为外壳，只改原型源码）。
- 例外：用户明确表示「不要钉钉外壳」「看原始页面」，或访问与钉钉原型无关的外部网站时，按常规方式处理。
