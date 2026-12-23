# 本地 Netease_url 服务安装指南

适用于 Trackbox v0.1.19。Trackbox 的网易云链接导入、歌词抓取、在线播放与下载功能，需要你自行安装并运行独立的第三方开源服务 [Suxiaoqinx/Netease_url](https://github.com/Suxiaoqinx/Netease_url)。

> **先说明**：Netease_url 不是 Trackbox 的内置组件，也不随 Trackbox 仓库分发。在 Trackbox 设置中填了 `http://127.0.0.1:5001` 并不等于装好了服务；你需要先在自己的电脑上安装、配置并启动它。

## 准备

- macOS，能联网，已安装 `git` 和 Python 3.7 及以上版本。
- 一个你自己的网易云音乐账号。
- 上游使用文档位于仓库内的 `README.md` 与 `使用文档.md`，如有差异以其为准。
- 无损及更高音质需要相应的会员权益；普通账号或 Cookie 无效时，高音质或受版权保护的内容可能拿不到可用地址。
- **隐私提醒**：Cookie 相当于登录凭证，只应保存在你自己电脑的 Netease_url 目录里，不要发给别人，也不要提交到 Git。Trackbox 不读取、不保存这个 Cookie。

## 安装并启动（macOS 终端）

```bash
# 1. 获取上游项目
git clone https://github.com/Suxiaoqinx/Netease_url.git
cd Netease_url

# 2. 创建独立 Python 环境并安装依赖
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
```

### 配置自己的 Cookie

1. 在浏览器中登录[网易云音乐网页版](https://music.163.com/)。
2. 打开开发者工具（F12）→ Network，刷新并选择你自己的音乐请求，复制请求头里的 Cookie。
3. 将它写入克隆目录下的 `cookie.txt`；如果文件里已有内容，用你自己的 Cookie 替换。

Cookie 会过期，账号重新登录后可能需要重新复制。

### 将端口设为 5001，并只监听本机

Trackbox 默认连接 `http://127.0.0.1:5001`。编写本指南时（2026-12-22，上游 `main` 提交 `9a2df50`）上游默认绑定 `0.0.0.0:5000`，而 macOS 的 AirPlay 接收器经常占用 5000 端口。

在刚克隆的 `main.py` 中找到 `class APIConfig`，确认这两行：

```python
host: str = '127.0.0.1'   # 只在本机监听，不暴露到局域网
port: int = 5001          # 与 Trackbox 默认地址对齐
```

如果上游后续版本改变了配置方式，请以 [上游仓库](https://github.com/Suxiaoqinx/Netease_url) 的说明为准；另一种做法是保留上游端口，并在 Trackbox 中使用「自定义地址」，见下一节。

### 启动并检查

```bash
python3 main.py
```

保持这个终端窗口运行，然后另开一个终端检查：

```bash
curl http://127.0.0.1:5001/health
```

看到 `"success":true` 与 `"service":"running"` 即表示服务已启动。如果 `cookie_count` 为 0 或 `cookie_status` 为 `invalid`，基础元数据可能仍可读取，但高音质或会员内容下载可能失败，请回到上文检查 Cookie。

最后在 Trackbox 中打开「导入歌曲 → 网易云链接」，状态应显示为本机服务已连接；也可以到「设置 → 网易云音乐 API 数据源 → 本地服务」点击测试连接。如果只需要普通音质，可在导入或下载时选择标准音质；更高音质取决于你的 Netease_url Cookie 与网易云账号权益。

## 使用其它端口

Trackbox 不限定只能连 5001：

- 例如 Netease_url 运行在 `5003`：打开 Trackbox 右上角齿轮 → 网易云音乐 API 数据源 → 选择「自定义地址」→ 填写 `http://127.0.0.1:5003` → 保存 → 测试连接。
- 或在 Trackbox 中保持「本地服务」默认项，并把上游 `main.py` 的端口改为 5001。
- 地址必须以 `http://` 或 `https://` 开头。只填写你自己的本机地址或受信任的自建地址，不要把私人服务地址或 Cookie 发到公开场合。

## 关于 Docker

上游 README 也提供 Docker Compose 部署方式。无论使用哪种方式，都需要先准备自己的 Cookie，并让 Trackbox 的地址指向你实际映射出来的宿主机端口（例如把上游容器的 5000 映射为 `127.0.0.1:5001:5000`）。本仓库没有对 Docker 路径做过验证，具体以上游文档为准。

## 常见问题

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| Trackbox 显示未连接 | 服务未启动，或启动它的终端已退出 | 进入 Netease_url 目录，激活 `.venv`，重新运行 `python3 main.py`，再在 Trackbox 中重新检测 |
| 启动报 `Address already in use` | 5000 端口被 macOS AirPlay 接收器或其它程序占用 | 将上游 `main.py` 的端口改为 5001，或换一个端口并在 Trackbox 中使用自定义地址 |
| 健康检查返回 `success:true`，但 `cookie_status` 为 `invalid` | 没有填写 Cookie、Cookie 已过期或账号无相应权限 | 重新登录网易云网页版，复制新的 Cookie 到 `cookie.txt` 后重启服务 |
| 歌单能解析，但高音质下载失败 | 账号没有对应会员权益，或歌曲受版权 / 会员限制 | 先用标准音质验证；确认 Cookie、会员资格与歌曲本身是否可用 |
| 想把服务跑在别的端口 | 默认 5001 被占用或使用 Docker | 按「使用其它端口」修改 Trackbox 的自定义地址，或在 `main.py` 中改端口 |
| 启动时找不到 `netease` 命令 | 它只是别人自定义的启动别名，不是上游安装步骤 | 直接用 `python3 main.py` 启动即可 |
