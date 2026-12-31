<p align="center">
  <img src="public/trackbox-logo.png" width="104" alt="Trackbox 曲匣图标">
</p>

<h1 align="center">Trackbox · 曲匣</h1>

<p align="center"><strong>给每段画面，找到对的声音。</strong></p>

<p align="center">面向视频剪辑师的 macOS 本地 BGM 曲库 · 源码版本 v1.0.0</p>

![Trackbox · 曲匣主界面：曲库索引、曲目列表与曲目档案](docs/images/trackbox-workbench-warm.jpg)

> 上图为当前暖纸配色的界面演示：曲名、艺人与专辑来自用户提供的演示清单；封面与艺人头像取自公开网易云曲目资料，简短「入心歌词」摘录也仅用于展示字段与排版，相关权利归原权利人。场景、结构、自定义标签、备注、高潮时间与使用记录均为演示用编辑数据，**不代表真实曲库或实际使用记录**。截图在浏览器中渲染，演示数据与音频不在仓库内。

## 演示视频

[![在 GitHub 在线观看 Trackbox 曲匣演示视频](demo/Trackbox-demo-poster.jpg)](https://github.com/wancongLab/trackbox/issues/1)

[在线观看演示视频](https://github.com/wancongLab/trackbox/issues/1) · [下载网络播放版 MP4](demo/Trackbox-demo-1080p.mp4)（1920×1080 / 30 fps，100.011 秒，9,933,177 字节 / 约 9.47 MiB）。在线观看由 [公开演示 #1](https://github.com/wancongLab/trackbox/issues/1) 的 GitHub 原生视频附件提供网页播放器，不需要先下载。GitHub 的仓库文件页不会内联播放 MP4，因此封面和「在线观看」都指向该播放页；`demo/` 中保留的是最新 V5 定稿原片的网络播放版（H.264 High + AAC 立体声转码，保留原始分辨率、帧率、时长与完整片尾）。

影片片尾署名为作者 `wancongLab`、[作者主页](https://github.com/wancongLab)与仓库地址。影片演示了按场景整理曲目、搜索筛选、入心歌词与批量管理；片中出现的曲目、封面、音频与歌词引用仅用于项目功能展示，相关权利归原权利人。演示视频与封面不参与应用构建。

## 这是什么

剪辑时缺的往往不是音乐，而是「上次那首适合清晨空镜的曲子放在哪」。Trackbox 把准备用于剪辑的 BGM 整理成一个能按镜头找歌的本地小曲库：每首歌由你决定归入什么场景、适合放在哪段结构，并留下备注、入心歌词和使用记录。

它是一个跑在本机的 macOS 桌面应用（Tauri 2），曲库保存在你自己的电脑上，不依赖云端账号。

## 测试构建下载（2026-12-31 更新，未公证，仅 Apple Silicon）

> **这不是 Developer ID 签名或 Apple 公证过的正式安装包。** 当前提供的是 ad-hoc 临时签名的 macOS **arm64** 测试包，不包含 Intel 版本，内含现代分层图标资源。macOS 可能拦截首次启动；它只适合愿意在核对文件后自行处理 Gatekeeper 的测试者。面向普通用户正式分发仍需 Developer ID 签名、公证与相应的架构构建。

- 发布说明：[v1.0.0-adhoc-test.2 · 未公证测试包（2026-12-31 更新）](https://github.com/wancongLab/trackbox/releases/tag/v1.0.0-adhoc-test.2)
- 下载：[Trackbox_1.0.0_arm64_adhoc_UNNOTARIZED_TEST_ONLY.dmg](https://github.com/wancongLab/trackbox/releases/download/v1.0.0-adhoc-test.2/Trackbox_1.0.0_arm64_adhoc_UNNOTARIZED_TEST_ONLY.dmg)（5,148,398 字节 / 约 4.91 MiB）与 [SHA-256 校验文件](https://github.com/wancongLab/trackbox/releases/download/v1.0.0-adhoc-test.2/Trackbox_1.0.0_arm64_adhoc_UNNOTARIZED_TEST_ONLY.dmg.sha256)
- SHA-256：`784caaa2cc2d0f7a32a58bd763a01bff86badf52cc0f8e73d1eee63eeb4f5338`

下载后先校验，再决定是否安装：

```bash
cd ~/Downloads
shasum -a 256 -c Trackbox_1.0.0_arm64_adhoc_UNNOTARIZED_TEST_ONLY.dmg.sha256
```

校验通过后，双击 DMG 将 Trackbox 拖入「应用程序」。若首次启动被拦截，可到「系统设置 → 隐私与安全性 → 安全性」点击「仍要打开」并按提示确认；仅在你已核对哈希且信任来源时，才参考 DMG 内附的测试说明处理这一个应用（`xattr -dr com.apple.quarantine /Applications/Trackbox.app`），不要全局关闭 Gatekeeper。

该测试包来自本仓库 v1.0.0 的当前源码（2026-12-31 更新），在 Apple Silicon Mac 上完成了编译、打包、签名与 DMG 挂载检查；**尚未完成真机交互回归、Intel 构建或广泛兼容性验证**。包内不含任何曲库数据、Cookie 或 Netease_url 服务。本次更新同步了暖纸配色、支持曲匣入口、关于页作者与致谢信息、VIP 标签对齐和编辑弹窗删除入口等界面改动。图标渲染已在构建机的 macOS `NSWorkspace` 中核对为原生暖红圆角图标，未再套用旧式白色玻璃底托。版本号 1.0.0 是当前对外版本号，不代表已正式发行或已完成上述验证；应用内「关于」显示的版本由构建时从 `package.json` 注入。源码运行与自行构建见下文。

## 功能总览

- **按镜头场景整理**：用「旅行」「夜景」「美食」等场景给曲目归类，左侧「场景库」即筛选项，可自行增删场景。
- **推荐使用结构**：标记「开头 / 中间 / 结尾 / 高潮段」等推荐使用位置，结构标签可自定义，方便按镜头段落找歌。
- **筛选、排序与搜索**：按场景、推荐使用、语言、时长和使用频率组合筛选；可按名称、艺人、时长、使用频次或高潮时间排序；搜索覆盖歌名、艺人、歌词与备注。
- **曲目档案**：记录时长、语言、纯音乐标记、自定义标签、高潮时间与备注，并单独留存「入心歌词」——最打动你、最贴合画面的那几句，列表里直接可见。
- **使用记录**：为每首歌登记用于哪个视频、对应片段区间、使用时间、发布平台与备注，累计使用次数，并区分未使用、被使用过与高频（3 次及以上）。
- **网易云链接导入与播放**：粘贴网易云歌曲或歌单链接，经由你本机运行的 Netease_url 服务解析歌曲、歌词、封面与音频，支持在线播放、下载到本地、拉取歌词与绑定本地音频文件。
- **CSV 批量导入**：用 [`song-import-template.csv`](song-import-template.csv) 的列格式一次整理多首曲目，再通过「导入歌曲 → CSV 上传」录入。
- **批量管理**：进入批量模式后可一次为多首歌添加或移除场景与结构标签、设置语言、设置高潮时间、批量下载、导出 CSV / JSON / Excel（.xlsx），以及批量删除（不可撤销）。
- **关于与支持**：关于页集中展示当前版本、作者与致谢信息；「支持曲匣」提供自愿支持用的支付宝 / 微信收款二维码，不参与核心功能，不需要登录或付费。

## 真实数据位置与隐私

macOS 上的曲库数据保存在：

```text
~/Library/Application Support/app.trackbox.bgm/songs.json
```

`songs.json` 包含你录入的歌曲信息、场景与结构标签、备注、入心歌词、歌词、使用记录，以及本地音频的绑定路径。

- 数据只保存在这台电脑上；Trackbox 本身不含账号系统、云同步或统计上报。
- 仓库与源码中不包含任何真实曲库、歌词、备注、Cookie 或密钥。请不要把 `songs.json`、导出的曲库文件或 Cookie 提交到 Git 或发送给他人。
- Trackbox **不读取、不保存**你的网易云 Cookie；Cookie 只配置在你自行安装的第三方 Netease_url 服务目录中（见下文）。
- 网易云相关的联网请求只在你使用导入、歌词、播放或下载等功能时，经你配置的 Netease_url 服务发出。

## 环境与运行

| 依赖 | 说明 |
| --- | --- |
| macOS | 当前面向 macOS；编译原生依赖需要 Xcode Command Line Tools |
| Node.js | 验证环境 v26.14.0（Vite 5 / React 18） |
| pnpm | 推荐 9.x，已验证 9.15.0，与 `pnpm-lock.yaml` 匹配 |
| Rust | stable 工具链与 Cargo（Tauri 2 后端） |
| Netease_url（可选） | 仅网易云链接导入、歌词、在线播放与下载时需要；独立第三方服务，需自行安装 |

```bash
# 1. 安装锁定依赖（在仓库根目录执行）
pnpm install --frozen-lockfile

# 2. 启动桌面开发模式（Vite + Tauri）
pnpm tauri dev

# 3. 校验图标资源并构建前端（tsc -b && vite build，产物在 dist/）
pnpm build
```

- 如果较新版本的 pnpm 在安装阶段提示 `ERR_PNPM_IGNORED_BUILDS`（esbuild 构建脚本被忽略），请改用与锁文件匹配的 pnpm 9：`npx --yes pnpm@9.15.0 install --frozen-lockfile`。
- 当前唯一的公开二进制是上方的**未公证 ad-hoc 测试 DMG**，它作为 GitHub Pre-release 附件发布，不进入源码树，也不是正式分发版本。自行打包 macOS `.app` 可运行 `pnpm tauri build --bundles app`，产物位于 `src-tauri/target/release/bundle/macos/Trackbox.app`；正式对外分发前需完成 Developer ID 签名与公证。
- 更多入口说明、浏览器开发回退与排障见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)。

## 外部依赖：本地 Netease_url 服务

网易云链接导入与播放依赖独立开源项目 [Suxiaoqinx/Netease_url](https://github.com/Suxiaoqinx/Netease_url)。它不是 Trackbox 的内置组件，不随本仓库分发，遵循其自身许可；只在 Trackbox 设置里填写地址并不会安装该服务。

- Trackbox 默认连接 `http://127.0.0.1:5001`，可在「设置 → 网易云音乐 API 数据源」中选择本地服务或填写自定义地址。
- 需要你自行克隆、安装并启动 Netease_url，并用**自己的网易云账号**在它的目录中配置 Cookie（`cookie.txt`）。Cookie 相当于登录凭证，请勿分享或提交。
- 无损 / 高音质以及受版权或会员限制的曲目能否播放与下载，取决于你自己的网易云账号权益、可用性和所配置的 Cookie；Trackbox 不对第三方服务的可用性作保证。
- 不启动 Netease_url 时，已有曲库的整理、筛选、备注、使用记录与批量管理仍可在本地使用；网易云链接解析、歌词抓取与在线播放 / 下载则依赖该服务。

完整的 macOS 安装步骤、端口设置与常见问题见 [`docs/NETEASE_URL.md`](docs/NETEASE_URL.md)。

## 架构与目录

```text
.
├── src/                  React 18 + TypeScript 前端
│   ├── components/       布局（TopBar / LeftPanel / CenterPanel / RightPanel）、弹窗与通用 UI
│   ├── lib/              数据读写、网易云客户端、播放与 API 地址配置
│   ├── store/songs.ts    Zustand 曲库状态、筛选与排序
│   ├── types/            歌曲、场景、使用记录等类型
│   └── styles/           全局样式
├── src-tauri/            Tauri 2 + Rust 后端
│   ├── src/              应用入口、命令与本地 Netease_url 适配
│   ├── capabilities/     Tauri 权限声明
│   ├── icons/            macOS / Windows 应用图标
│   ├── Cargo.toml
│   ├── Cargo.lock        随仓库提交，锁定 Rust 依赖
│   └── tauri.conf.json
├── public/               品牌 Logo、作者头像、支持二维码等构建用静态资源
├── scripts/              暖纸磁带图标生成脚本、现代图标资源校验
├── docs/                 开发说明、外部服务安装指南、界面预览图
├── song-import-template.csv
├── package.json
├── pnpm-lock.yaml        随仓库提交，锁定前端依赖
├── pnpm-workspace.yaml
├── index.html / vite.config.ts / tailwind.config.js / tsconfig*.json
└── README.md
```

前端通过 Tauri `invoke` 调用 Rust 命令；Rust 将曲库读写为应用数据目录下的单个 `songs.json`，并负责本地文件、音频元数据、下载、xlsx 导出与 Netease_url 请求转发。`pnpm-lock.yaml` 与 `src-tauri/Cargo.lock` 均随仓库提交，用于复现依赖版本。

## 作者与许可证

- 作者：**wancongLab** · [https://github.com/wancongLab](https://github.com/wancongLab)
- 仓库：[https://github.com/wancongLab/trackbox](https://github.com/wancongLab/trackbox)
- 许可证：**当前未附许可证**。仓库源码公开可读，但未通过 LICENSE 文件授予复制、修改或再分发权利；第三方依赖与外部服务（包括 Netease_url）遵循各自的许可。
