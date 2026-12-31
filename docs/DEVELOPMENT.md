# Trackbox 开发说明

面向想从源码运行、调试或打包 Trackbox 的开发者。产品特性、数据位置与隐私说明见根目录 [README.md](../README.md)。

当前源码版本为 **v1.0.0**（`package.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock` 的 trackbox 条目、`src-tauri/tauri.conf.json` 一致）。「关于」窗口显示的版本由 Vite 在构建时从 `package.json` 注入 `__APP_VERSION__`，不再手写常量。

## 技术栈

- 桌面壳：Tauri 2 + Rust（`src-tauri/`），应用标识 `app.trackbox.bgm`
- 界面：React 18 + TypeScript + Vite 5 + Zustand + Tailwind CSS 3
- 音频播放与滚动歌词：wavesurfer.js、react-lrc
- 本地持久化：应用数据目录中的单个 JSON 文件 `songs.json`（非数据库）
- 原生侧依赖：`reqwest`（经本地服务访问网络）、`id3` / `lofty`（音频元数据）、`rust_xlsxwriter`（xlsx 导出）

## 环境

| 依赖 | 说明 |
| --- | --- |
| macOS | 当前打包配置面向 macOS；需 Xcode Command Line Tools 编译原生依赖 |
| Node.js | 已验证 v26.14.0；Vite 5 需要现代 Node 版本 |
| pnpm | 推荐 9.x，已验证 9.15.0；与 `pnpm-lock.yaml`（lockfileVersion 9.0）匹配 |
| Rust | stable 工具链 + Cargo（建议通过 rustup 安装） |
| Python 3（可选） | 仅重新生成品牌图标时需要 `Pillow` 与 `numpy` |

**验证边界**：在 Apple Silicon Mac（macOS 27.2.1 / 26B131）+ Node v26.14.0 + pnpm 9.15.0 + Rust 1.98.1 下，已执行冻结锁文件安装、前端构建、`pnpm tauri build --bundles app` 原生编译打包（Rust release 1 分 41 秒，整体 1 分 46 秒，产出 `Trackbox.app` 8.21 MiB）、完整 bundle 的 ad-hoc 签名与 `codesign --verify --deep --strict`，以及 DMG 的 `hdiutil verify` 和只读挂载回读。本轮未在 Intel 或干净的其他 Mac 上验证，也未做完整真机交互回归；前端浏览器预览不能替代原生功能验证。

## 目录与入口

```text
.
├── src/
│   ├── main.tsx                  React 挂载入口
│   ├── App.tsx                   应用骨架、快捷键、全局状态接线
│   ├── components/
│   │   ├── Splash.tsx            启动过渡
│   │   ├── layout/               TopBar、LeftPanel、CenterPanel、RightPanel
│   │   ├── modals/               导入、编辑、设置、帮助、关于、确认等弹窗
│   │   └── ui/                   批量工具栏、全局提示、区间滑块
│   ├── lib/                      db.ts、netease.ts、playback.ts、apiConfig.ts 等
│   ├── store/songs.ts            Zustand 曲库状态、筛选与排序
│   ├── types/index.ts            Song / ScenePreset / UsageRecord 等类型
│   └── styles/                   全局与细节样式
├── src-tauri/
│   ├── src/main.rs               二进制入口
│   ├── src/lib.rs                Tauri 命令注册、曲库读写、文件与导出
│   ├── src/netease_local.rs      Netease_url 地址判定与本地服务请求（含单元测试）
│   ├── capabilities/default.json Tauri 2 权限声明
│   ├── icons/                    应用图标（icns / ico / png、AppIcon.icon 与 Assets.car）
│   ├── Cargo.toml / Cargo.lock
│   ├── build.rs
│   └── tauri.conf.json
├── public/                       品牌 Logo、作者头像、支持二维码等静态资源
├── scripts/generate_brand_icon.py 可复现的暖纸磁带图标脚本（可选）
├── scripts/verify_icon_assets.mjs 校验现代图标资源与 bundle 配置
├── docs/                         本说明、本地服务指南、界面预览图
├── song-import-template.csv      CSV 导入列格式示例
├── package.json / pnpm-lock.yaml / pnpm-workspace.yaml
├── index.html / vite.config.ts
└── tailwind.config.js / postcss.config.js / tsconfig*.json
```

（`tailwind.config.js`、`postcss.config.js` 与 `tsconfig*.json` 均位于仓库根目录。）

## 常用命令

以下命令均在仓库根目录执行。若本机全局 pnpm 不是 9.x，可用 `npx --yes pnpm@9.15.0 ...` 代替 `pnpm ...`。

```bash
# 安装锁定依赖
pnpm install --frozen-lockfile

# 桌面开发模式（Tauri 会先启动 Vite）
pnpm tauri dev

# 仅启动 Vite 浏览器开发服务器（无 Tauri 能力，见下方回退说明）
pnpm dev

# 图标资源校验 + 类型检查 + 前端生产构建 → dist/
pnpm build

# 预览 dist/（纯静态，不含原生能力）
pnpm preview

# 仅在本机打包 macOS .app（不生成 DMG）
pnpm tauri build --bundles app

# 可选：检查 / 测试 Rust 后端
cargo check --manifest-path src-tauri/Cargo.toml --release --locked
cargo test  --manifest-path src-tauri/Cargo.toml --locked
```

`pnpm tauri build --bundles app` 的 macOS 产物在 `src-tauri/target/release/bundle/macos/Trackbox.app`，该命令本身不生成 DMG。源码树不提交任何构建产物或预编译安装包；目前唯一对外提供的二进制是明确标注未公证的 ad-hoc 测试 DMG，作为 GitHub Pre-release 附件发布（见根目录 README）。

## 未公证测试包（当前测试渠道）

当前没有 Developer ID 证书，因此公开测试包只使用 ad-hoc 签名，并在下载页、README 和包内说明中标注「未公证，仅供测试」。正式分发前仍需申请 Developer ID、签名并完成 Apple 公证。测试包的实际构建步骤（仓库根目录，Apple Silicon）：

```bash
# 1. 编译 Rust 与打包 .app；把构建机主目录在二进制调试路径中重映射为合成前缀，发布前仍应扫描产物
RUSTFLAGS="--remap-path-prefix=$HOME=/build" pnpm tauri build --bundles app

# 2. 为完整 bundle 写 ad-hoc 签名并验证；链接器只写 linker-signed 不足以封装分发
codesign --force --deep --sign - --timestamp=none src-tauri/target/release/bundle/macos/Trackbox.app
codesign --verify --deep --strict --verbose=2 src-tauri/target/release/bundle/macos/Trackbox.app

# 3. 用 hdiutil verify 校验成品，并只读挂载检查应用签名、版本和文件哈希
hdiutil verify Trackbox_1.0.0_arm64_adhoc_UNNOTARIZED_TEST_ONLY.dmg
shasum -a 256 -c Trackbox_1.0.0_arm64_adhoc_UNNOTARIZED_TEST_ONLY.dmg.sha256
```

DMG 使用 `hdiutil create -format UDZO -fs HFS+` 从 staging 目录生成，内含 `Trackbox.app`、指向 `/Applications` 的符号链接与 `使用说明-未公证测试版.txt`，staging 不放入 Git。`spctl` 会拒绝且 `stapler` 无票据，这是未公证的预期结果；不要将它们描述为已验证通过。DMG 与 `.sha256` 仅上传为该标签的 GitHub Pre-release 附件，不提交进仓库，也不替代正式的 Developer ID 签名版本。

## 数据流与浏览器回退

- 曲库状态由 `src/store/songs.ts` 的 Zustand store 持有；加载时调用 `src/lib/db.ts` 的 `loadData()`，经 `invoke("load_data")` 读取 Rust 侧数据，改动后由 `saveData()` 经 `invoke("save_data", { data })` 写回。
- Rust 侧的 `data_path` 将曲库定位为 `app_data_dir()/songs.json`；在 macOS 上即 `~/Library/Application Support/app.trackbox.bgm/songs.json`。
- `songs.json` 保存歌曲（含备注、入心歌词、歌词、来源、本地文件绑定与使用记录）、场景预设、语言列表、结构场景和视图偏好。真实曲库文件含个人数据，绝不提交到仓库。
- 在纯浏览器 `pnpm dev` 或 `pnpm preview` 下，`invoke` 不可用，`db.ts` 会退回到 `localStorage` 的 `bgmtag:data` 键，便于只调界面；文件绑定、xlsx 导出、网易云请求等原生能力在此模式下不可用。README 的预览图（`docs/images/trackbox-workbench-warm.jpg`）即以此方式配合独立、不入库的演示种子渲染：曲目清单由用户提供，标签、备注、高潮时间与使用记录为演示用编辑数据，不代表真实用户数据或原生运行状态；封面、艺人头像与歌词摘录仅为截图展示了公开曲目资料，由单独的预览桩返回，不是原生运行或真实曲库证明。

## Netease_url 地址解析

后端的 API 地址按以下优先级确定：

1. 运行时设置：在界面「设置 → 网易云音乐 API 数据源」选择「自定义地址」后由 `invoke("set_api_base", { url })` 设置；
2. 环境变量 `TRACKBOX_NETEASE_API`（兼容旧名 `BGMTAG_NETEASE_API`）；
3. 默认值 `http://127.0.0.1:5001`，指向用户自行运行的本机 Netease_url 服务。

前端对网易云的请求经由 `invoke("netease_get")` 交给 Rust 转发到上述地址。本机服务健康检查使用 `/health`，播放地址经 `/api/getSongUrl` 获取。服务安装、Cookie 配置与端口调整见 [`NETEASE_URL.md`](NETEASE_URL.md)；Trackbox 不读取也不保存该服务的 Cookie。

## 锁文件与构建注意

- `pnpm-lock.yaml` 与 `src-tauri/Cargo.lock` **都应该提交**。Tauri 模板常默认忽略 `Cargo.lock`，但本仓库为了保证桌面应用可复现构建而显式跟踪它，请勿把它加回 `.gitignore`。
- 使用 pnpm 10/12 时，esbuild 的 postinstall 可能因未获批准而被忽略，出现 `ERR_PNPM_IGNORED_BUILDS` 并中止安装。已验证的做法是改用 pnpm 9.15.0：

  ```bash
  npx --yes pnpm@9.15.0 install --frozen-lockfile
  ```

- 只发布 `.app`、不需要 DMG 时使用 `pnpm tauri build --bundles app`。若移动过项目目录或大幅修改 `Cargo.toml` 后遇到 Tauri 增量构建异常，可删除未跟踪的 `src-tauri/target/` 后重试（首次编译 Rust 依赖耗时较长）。
- 以下内容必须保持未跟踪：`node_modules/`、`dist/`、`src-tauri/target/`、`*.tsbuildinfo`、`src-tauri/gen/schemas/`、`.DS_Store`、日志，以及真实曲库 `songs.json`、`cookie.txt`、`.env*` 与任何私钥或令牌。
- 无网络或无法下载依赖时，安装 / 构建会失败；这属于环境未就绪，不是源码已通过构建的证明。

## 图标与品牌资源

`public/trackbox-logo.png` 与 `public/trackbox-logo@2x.png` 是界面与文档使用的 Logo；`src-tauri/icons/` 是随应用打包的图标。它们均已提交，正常运行或构建不依赖生成脚本。

`src-tauri/icons/` 同时包含两套图标资源：

- `32x32.png`、`128x128.png`、`128x128@2x.png`、`icon-1024.png`、`icon.icns`、`icon.ico` 等传统栅格 / ICNS 资源，供旧系统或其它平台使用。
- macOS 26 及更新系统使用的分层图标：源文件在 `src-tauri/icons/AppIcon.icon/`（`icon.json` + `Assets/cassette.png`），预编译结果为 `src-tauri/icons/Assets.car`。`tauri.conf.json` 的 `bundle.icon` 已显式列出 `icons/Assets.car`，Tauri 2.12 打包时会原样复制到 `Trackbox.app/Contents/Resources/Assets.car` 并写入 `CFBundleIconName=AppIcon`，不需要打包机运行 `actool`。

本次 `Assets.car` 由 Apple Icon Composer 格式的分层源离线编译（AssetKit 开源实现，commit `2570b902c4bed2e9f637f49531917d45fa296b88`，0 warnings），在 macOS 27.2.1 的 `NSWorkspace` 渲染中验证为原生暖红圆角图标，系统不再把旧式透明 ICNS 缩进白色玻璃底托。若修改图标，请用 Xcode 26+ 的 `actool` 或兼容工具从 `AppIcon.icon` 重新生成并同步更新 `Assets.car`；仅替换 `icon.icns` 不足以更新 macOS 26+ 的外观。

如需重新生成 1024×1024 的传统暖纸磁带主图（可选；它用于派生传统栅格资源，不生成现代分层图标）：

```bash
python3 -m pip install pillow numpy
python3 scripts/generate_brand_icon.py --master /tmp/trackbox-icon-1024.png
```

脚本使用 macOS 自带的 `DIN Alternate Bold` 字体，因此目前只在 macOS 上可复现；输出 1024 主图后，其它尺寸的传统应用图标需另行派生并更新 `src-tauri/icons/`。请勿覆盖已发布的品牌版本，除非有意更新图标。

## 外部依赖与许可

- 第三方依赖（npm 包、Rust crate）遵循各自许可证。
- Netease_url 是独立的第三方项目，遵循其自身许可；本仓库不包含其代码，也不提供托管服务。
- 本仓库当前**未附许可证**（无 `LICENSE` 文件），因此未声明开源许可证。请勿在未获作者明确许可的情况下以开源项目名义再分发或修改。
