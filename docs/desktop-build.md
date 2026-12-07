# 桌面版 0.9.2

## 安装与直接运行

文件位于 [v0.9.2 Release](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/tag/v0.9.2)；本地构建输出到 `dist/`：

| 系统 | 安装版 | 直接运行版 |
| --- | --- | --- |
| macOS Apple Silicon（M 系列） | `Guanlan-0.9.2-mac-arm64.dmg` | `Guanlan-0.9.2-mac-arm64.zip` |
| macOS Intel | `Guanlan-0.9.2-mac-x64.dmg` | `Guanlan-0.9.2-mac-x64.zip` |
| Windows x64 | `Guanlan-0.9.2-windows-x64-Setup.exe` | `Guanlan-0.9.2-windows-x64-Portable.exe` 或 `Guanlan-0.9.2-win-x64.zip` |

Mac 打开 DMG 后拖入 Applications；ZIP 解压后启动应用。Windows 安装版可以选择安装目录；免安装 EXE 双击启动，ZIP 须完整解压后启动 `Guanlan Research.exe`。程序已带 Chromium、Node 24.23.0 和 SQLite；使用者不需要安装 Node、npm 或 Python。联网获取行情不等于依赖用户的开发环境。

Mac 应用仅使用本地 ad-hoc 签名，已通过签名完整性检查，但未使用 Apple Developer 证书签名或公证。Windows 尚未代码签名。因此从网络下载后可能出现系统来源提示；本轮产物是可测试的个人分发版，不能宣称已完成商店发行或系统信誉认证。

## 本地资料与同步

| 系统 | 默认资料目录 |
| --- | --- |
| macOS | `~/Library/Application Support/Guanlan Research/` |
| Windows | `%APPDATA%\Guanlan Research\` |

“文件 → 打开资料目录”可定位。安装版、免安装版和 ZIP 版均将资料写入当前系统用户目录，不写入安装包；免安装版不会把账户信息随 EXE 一起带走。升级程序文件不清空资料，Windows 卸载也保留资料。

绘图、笔记、布局和行情缓存使用固定的 `guanlan://app/` 存储地址；内置服务采用动态空闲端口，端口改变不会新建另一份工作区。后端的 TV 会话、AI 配置、第三方数据源配置、告警和同步 SQLite 存放在上述目录的 `data/` 子目录。菜单提供本地服务重启。

在“工作台设置 → 个人同步”中连接个人服务器，填入服务地址和个人令牌，即可使用现有离线保存、联网补传及冲突处理。桌面版也可以选择“使用本机同步服务”。目前应用服务和行情采集仍在本机运行；远程同步不等于将全部计算切换到服务器。

现有网页版及原 OpenChart 的登录不会自动导入。桌面端首次启动没有 TV 账户，需要使用者自行登录；登录后会话保存在其本地资料目录，退出 TV 账户会删除保存的会话。原开发电脑上既有网页版的会话没有因打包而清除。

TV 二次验证使用应用内独立临时窗口，启动时自动显示并请求前置，不依赖系统 Chrome 路径。Codex / Antigravity 仍通过使用者自己安装和登录的正式 CLI 连接；也可在应用中填写兼容模型 API。分发包不附带任何人的 AI 或行情账户。

## 0.9.2 更新与验证

本版修复叠加指标定时重建和刷新失败后的恢复问题。三端四图各三条叠加线长测及 439 项回归通过；具体修复、发布验收及未复现现象见 [0.9.2 更新说明](release-0.9.2.md)。

## 0.9.1 更新与验证

本版包含 PR #2–#9、全局五项动画、浅色状态对比和设置标签空白修复，并同步在线 Web。Mac 两种架构、Windows 实际启动与重启验证通过；每次启动自动执行 18 次设置标签切换，确认没有空白面板，且保留已有测试笔记、绘图及 SQLite 资料。完整行为与连续交互验收见 [0.9.1 更新说明](release-0.9.1.md)。

## 0.9.0 更新与验证

验证及发布时间：2026-12-07（台北时间）。源码、七种桌面分发格式和 SHA-256 校验和发布于 [v0.9.0 Release](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/tag/v0.9.0)；本次发布不改变个人服务器部署。

本版基于已修复的最新 Web，包括十四项周期分组列表、跨周期绘图和指标、第三方 API 品种搜索、AI 新闻原文及图上标记、自选分组与同步、收藏工具栏、快捷告警和详情图标防闪烁。打包的 48 个 Web 文件逐字节匹配当前源码。

本次桌面修复：

1. 窗口绘制完成后调用最大化并显示；不自动进入系统全屏。保留正常窗口尺寸，仍可手动还原或切换全屏。
2. 首次加载前只清理 `guanlan://app` 的 `serviceworkers` 和 `cachestorage`。不会删除 IndexedDB、localStorage、Cookie、TV 会话、AI 配置、笔记或绘图。使用 Electron 的 [指定存储类型清理 API](https://www.electronjs.org/docs/latest/api/session#sesclearstoragedataoptions)。
3. 桌面后端入口先检查 `process.parentPort` 的方法是否存在，再安装 Electron 验证窗口通信；独立 Node 模式沿用 Web 验证流程，不会在启动前抛出异常。

实际测试另外发现 Chromium Cache API 拒绝 `guanlan://` 缓存键，导致页面缓存安装失败。现将桌面缓存键映射到保留域名 `https://guanlan.invalid`，仅作为 Cache Storage 索引；请求仍经过本地 `guanlan://app` 服务，不访问该域名。普通 HTTP(S) 网页缓存逻辑保持原样。

| 检查 | 结果 |
| --- | --- |
| 自动测试、语法检查 | 402 项通过，包含独立后端启动及桌面/网页缓存读取回归。 |
| macOS Apple Silicon | 最终 arm64 App 两次真实启动；四图、Binance 真实 K 线、SQLite 写入/恢复、普通窗口最大化通过。 |
| macOS Intel | 最终 x64 App 在 Apple Silicon 上经 Rosetta 两次启动，同项检查通过；没有物理 Intel Mac 验收。 |
| Windows 11 x64 | 独立 Windows 机器构建并运行最终 App，两次启动检查；实际执行免安装 EXE、安装版安装/启动/卸载。 |
| 缓存和资料保留 | 在三个平台架构的隔离测试资料目录中植入旧 Service Worker、故意损坏的旧首页缓存、localStorage 及 IndexedDB 笔记/绘图记录；重启加载新界面、清除旧缓存，原记录与 SQLite 均保留。 |
| Mac 实际界面 | 窗口与屏幕工作区吻合、十四项周期、111 项工具注册、界面新建笔记并重启恢复、Service Worker 控制下刷新、BTC 图标节点与收起/展开保持稳定；无页面异常。 |
| Windows 实际界面 | 1024×768 远程图形会话中验证十四项周期、111 项工具注册、真实 BTC/黄金图表、笔记保存及 Service Worker 控制下刷新恢复；图标节点稳定，无页面脚本异常。GPU 警告仍记录在下方测试边界中。 |
| 后端独立运行 | `desktop/backend.mjs` 源码和打包后的 `backend.mjs` 均在普通 Node 下启动，HTTP 健康检查通过。 |
| 分发完整性 | 两种 DMG、两种 Mac ZIP、Windows ZIP/安装 EXE/免安装 EXE 共七个包，核心 app.asar 哈希一致；Mac 两个 App 均通过签名完整性检查。 |
| 分发隐私 | 干净启动没有 TV 账户；七个包内白名单及本机已知账户/密钥检查无匹配，不含个人数据目录。原本机登录没有被清除。 |

本地验收记录在被 Git 忽略的 `data/deployment/` 与 `release/audit-090/`；账户记录、测试资料和截图不随仓库或应用发布。文件校验和见 `dist/SHA256SUMS-0.9.0.txt`。

本轮未再次调用模型执行付费/订阅 AI 研究，未要求真人重复 TV 二次验证，也未逐一人工操作全部 111 种工具；相关 Web 自动回归及既有验收记录保留。未重新高频请求 Eastmoney。Windows SSH 图形会话出现 GPU 进程退出警告，不能将启动自检视为全部显卡与长期运行性能保证。手机、平板及 Android 不在本轮范围。

## 从源码构建

开发机安装 Node 和依赖后运行：

```sh
npm ci
npm run check
npm test
npm run desktop:mac
# 在 Windows 构建机运行：
npm run desktop:win
```

构建先生成界面并将白名单程序文件放入 `release/app`，随后执行隐私审查；不把整个工作目录、`data/`、开发者 HOME、测试资料或浏览器用户目录交给打包工具。审查失败会终止构建。Electron 运行依赖随产物提供，构建机的 Node/npm 不属于使用者必装项。

最终产物可再次检查：

```sh
node scripts/audit-distribution.mjs 'dist/mac-arm64/Guanlan Research.app/Contents/Resources/app.asar'
```

该命令会检查包内目录及本机已知私密值，仅报告匹配类别，不输出秘密。新增打包文件时需要维护白名单，不能改为复制整个源码目录。
