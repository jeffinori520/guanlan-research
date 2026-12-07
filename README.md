# 观澜 Guanlan Research

面向个人的多市场看盘、技术分析、笔记和 AI 研究终端。支持 macOS、Windows 本地应用，以及部署到个人服务器的 Web 版。项目自身代码采用 [MIT 许可证](LICENSE)，第三方依赖保留各自许可证及署名，详见 [第三方声明](THIRD_PARTY_NOTICES.md)。

[下载 0.9.2](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/tag/v0.9.2) · [更新记录](CHANGELOG.md) · [0.9.2 修复与功能说明](docs/release-0.9.2.md) · [部署 Web 版](docs/web-deployment.md) · [桌面构建](docs/desktop-build.md) · [个人同步](docs/personal-sync.md)

## 功能

0.9.2 已同步到桌面分发包和在线 Web，包含此前已完成的功能，并修复叠加指标重复重建及单次失败阻断后续刷新问题，详见[更新说明](docs/release-0.9.2.md)。

- 单图、双图、四图并列看盘，独立品种和周期、十字光标同步。支持直接按名称、代码片段或近似拼写查询 TradingView、Binance、Yahoo、Eastmoney 的真实品种，按来源及类别筛选，不限于预置列表。
- 同图叠加任意受支持标的的收盘价折线，主图保留蜡烛、指标、绘图和价格轴；叠加线按可见起点的相对涨跌缩放到主图基准。
- 111 种绘图及分析工具，含圆弧、斐波那契、ABC 等形态、测量、内容卡片、价格告警和 AI 区间分析；支持锚点编辑、样式、对象树、磁吸、Shift 对齐、锁定、隐藏、撤销与重做。
- 面板开闭、拖动调整尺寸及布局保存；亮色、暗色、跟随系统和自定义颜色。设置 → 图表与列表可调整滚轮缩放步长（5%–25%）、缩放锚点，并切换市场分类的标签／下拉列表显示。缩放、平移惯性、价格坐标、价格变动和加载绘制五项动画与图表设置双向同步，对当前浏览器所有品种和图表生效，刷新后保留。
- Binance、TradingView、Yahoo Finance、Eastmoney 真实行情；失败显示错误，不生成模拟行情。每张图标注来源、时间与源声明的延迟。
- 周期使用分组下拉列表：`1m、3m、5m、15m、30m、1H、4H、1D、3D、1W、1M、3M、6M、12M`；小写 m 为分钟，大写 M 为月。来源不支持时提示并保留原图。
- K 线回放支持选起点、播放、暂停、单步和退出恢复；回放期间隔离实时刷新与历史补载，叠加及 AI 行情上下文截断到回放位置。
- 支持 Coinbase 公开现货数据；Alpaca IEX 及可选 Finnhub 报价需要自行配置密钥。TradingView 有效的盘前／盘后／隔夜报价单独展示，不与正常时段时间混用。行情可保存到本地 SQLite 和 CSV，见[刷新与落盘说明](docs/data-capture-and-refresh.md)。
- 同一品种和来源跨周期共享绘图与指标；支持绘图/指标收藏、自选分组与跨设备同步、价格轴快捷告警。
- 向左拖动接近历史边界时自动请求更早 K 线，也可手动补载；保留视野与绘图，合并去重并写入离线缓存。
- TradingView 官方账户登录及二次验证，本地加密保存会话、重启恢复并核验、退出清除。桌面版使用独立验证窗口；配置 Chromium 的个人 Web 服务器可在网页内操作二次验证页面。
- 自定义第三方 REST 数据源、搜索 API、参数和字段映射，在界面保存并用真实请求验证；远程搜索结果可直接加入主图或叠加，无需逐一预置品种。
- AI 研究支持正式 Codex / Antigravity CLI，以及 OpenAI Responses / Chat Completions 兼容 API；结果可保存为笔记。
- 在图上点击两个时间点发起 AI 区间分析，提交选区内已加载的真实行情、来源和统计，并检索相关新闻、阅读原文、核对发布时间。通过证据校验的消息显示为图上标记，可查看来源并保存到笔记；无证据的消息不会入图。
- 绘图、图片和笔记使用 IndexedDB 离线保存，联网补传；按对象版本处理冲突，支持另存副本。
- 个人 Web 账户登录、HttpOnly 会话、退出撤销、服务重启恢复；登录后自动连接服务器同步。

应用布局参考 EzyView，绘图工具对照 DMCharts，账户与 AI 接入参考修复版 OpenChart 后独立实现。图表引擎使用 Vela 0.11.0，并保留可见署名。没有包含这些产品的账户、安装包或未确认许可的私有应用源码。

当前版本已完成[缺陷与六份补丁逐项复核](docs/local-web-review-2026-12-06.md)：跨周期共享绘图及指标、刷新保留视口、收藏工具栏、自选分组与同步、月／年线、实时报价推送、快捷告警与 PWA 离线缓存；并已增加[第三方 API 远程品种搜索](docs/custom-data-sources.md#远程品种搜索)与[AI 区间新闻标记](docs/range-news-analysis.md)。0.9.2 桌面包与在线 Web 均包含上述最新 Web 功能及十四项周期列表、图标防闪烁修复。缺陷修复前后行为、六份补丁的合并范围和在线实测结果见 [0.9.2 详细更新说明](docs/release-0.9.2.md)。

0.9.2 桌面版启动自动最大化，升级时清理旧页面缓存并保留个人资料；后端支持独立启动。源码及 macOS、Windows 分发文件见 [v0.9.2 Release](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/tag/v0.9.2)。操作步骤见 [看盘与区间研究](docs/web-analysis-update.md)，验证范围见 [桌面版说明](docs/desktop-build.md)。

| 系统 | 安装版 | 直接运行版 |
| --- | --- | --- |
| Mac M 系列 | [DMG](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/download/v0.9.2/Guanlan-0.9.2-mac-arm64.dmg) | [ZIP](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/download/v0.9.2/Guanlan-0.9.2-mac-arm64.zip) |
| Intel Mac | [DMG](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/download/v0.9.2/Guanlan-0.9.2-mac-x64.dmg) | [ZIP](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/download/v0.9.2/Guanlan-0.9.2-mac-x64.zip) |
| Windows x64 | [安装 EXE](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/download/v0.9.2/Guanlan-0.9.2-windows-x64-Setup.exe) | [免安装 EXE](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/download/v0.9.2/Guanlan-0.9.2-windows-x64-Portable.exe) / [ZIP](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/download/v0.9.2/Guanlan-0.9.2-win-x64.zip) |

应用自带运行环境。退出旧版后替换应用，沿用现有绘图、笔记、设置和登录资料。分发包不含开发者的 TradingView 会话、AI 密钥或个人数据；[校验和](https://github.com/Felix-Theodore-Zeng/guanlan-research/releases/download/v0.9.2/SHA256SUMS-0.9.2.txt)随 Release 提供。

## 本地启动

桌面应用内置运行环境，无需另装 Node/npm。源码运行需要 Node.js 24 或更新版本：

```sh
npm ci
npm run build
npm start
```

打开 `http://127.0.0.1:4173/`。Mac 也可使用 `启动研究终端.command`。直接打开生成的单文件 HTML 不会启动后端，不能代替完整运行方式。

## 个人服务器

Web 版采用单个个人账户，不提供公共注册、多租户或计费功能。配置 HTTPS 反向代理后，设置账户：

```sh
# 交互输入，密码不会进入命令历史；终端须支持 read -s。
read -s -p 'Web password: ' GUANLAN_SETUP_PASSWORD
printf '%s' "$GUANLAN_SETUP_PASSWORD" | npm run web:account -- --username=owner
unset GUANLAN_SETUP_PASSWORD
GUANLAN_WEB_ORIGIN=https://research.example.com npm start
```

完整的非 root 运行、systemd、Nginx、配置路径和升级说明见 [Web 部署](docs/web-deployment.md)。未设置 `GUANLAN_WEB_ORIGIN` 时仍为仅监听本机的桌面/源码模式；公网部署必须启用 Web 认证。

服务器只保存自己的账户和资料。网页 AI CLI 运行在服务器上，不能直接控制访问者电脑里的软件；也可配置模型 API。桌面版本可以使用本机 CLI。TradingView 身份与研究终端网页登录是两个独立账户；新安装均不附带预置 TV 登录。

## 验证与边界

```sh
npm run check
npm test
npm run build
```

0.9.2 的 439 项自动测试、语法检查与构建通过。Mac arm64、经 Rosetta 运行的 x64，以及真实 Windows 11 的启动／重启、旧缓存清理、资料保留和设置标签切换已验证。在线 Web 实测原登录保留、新登录、TV 会话恢复、真实行情、绘图保存及双浏览器同步、离线笔记补传。四图各叠加三品种的 15 分钟三端长测通过；尚未复现系统彩虹光标或整窗卡死。详细交互测试和未覆盖范围见[0.9.2 验收](docs/release-0.9.2.md)。

- 当前以看盘与研究为主，尚未接入交易下单。
- 支持 TradingView / Binance 报价推送；真实 K 线按来源轮询更新。可在数据源设置中调整刷新间隔（5–300 秒，Yahoo 至少 60 秒）；此前发布的 0.8.0 仍使用原轮询策略。来源可能延迟或限制历史深度，报价推送不等于逐笔成交。历史每批请求 500 根、每图最多 50,000 根；免费源的分钟历史和账户权限限制仍然适用。
- TradingView 登录不自动增加交易所行情权限；已验证 Basic 免费账户，未验证付费交易所订阅。网页内二次验证通道已测试，完整账户验证码流程仍需使用者本人完成。
- 叠加线未做跨币种汇率换算；主图价格轴不表示叠加品种的原始价格，不同品种的交易时段和历史覆盖可能不同。
- AI 需要使用者自己的 CLI 登录或 API 配置。超过 800 根的研究选区会聚合后提交，并标明粒度；已支持区间新闻检索、原文分析与图上标记；尚未实现定时 AI 研究。
- 成交量分布基于 OHLCV 估算，不能当作逐笔分价成交。细周期历史不足时 TPO 会拒绝计算。
- 内容卡片暂不进入图表引擎的 Canvas 图片导出。
- 告警依赖服务常驻；当前没有外部消息推送。
- Android APK、完整折叠屏/iPad 真机验收尚未完成。
- Mac 分发包尚未公证，Windows 尚未代码签名。

更多说明：[行情来源](docs/market-data-verification.md)、[TradingView](docs/tradingview-account.md)、[AI](docs/ai-integration.md)、[第三方数据接口](docs/custom-data-sources.md)、[技术分析工具](docs/vela-analysis-tools.md)。
