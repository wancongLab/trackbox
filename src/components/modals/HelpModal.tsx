interface Props {
  onClose: () => void;
}

export function HelpModal({ onClose }: Props) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={onClose}
    >
      <div
        className="modal-pop w-[720px] max-h-[85vh] overflow-y-auto rounded-2xl shadow-2xl"
        style={{ background: "var(--bg-primary)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b"
          style={{
            background: "var(--bg-primary)",
            borderColor: "rgba(120,120,128,0.16)",
          }}
        >
          <h2 className="text-[18px] font-semibold">Trackbox · 曲匣</h2><div className="text-[11px] opacity-50 -mt-1">Tracks by scene. Scenes by you.</div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full opacity-60 hover:opacity-100"
            style={{ background: "var(--bg-subtle)" }}
          >
            ×
          </button>
        </div>

        <div className="px-6 py-5 space-y-6">
          {/* 顶部：快捷键卡片 */}
          <section>
            <div className="flex items-baseline justify-between mb-3">
              <h3 className="text-[14px] font-semibold">⌨ 快捷键</h3>
              <span className="text-[11px] opacity-50">按 <Kbd>?</Kbd> 随时打开本面板</span>
            </div>
            <div
              className="rounded-xl p-4"
              style={{
                background: "var(--bg-subtle)",
                border: "1px solid rgba(120,120,128,0.12)",
              }}
            >
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12px]">
                <Shortcut k="J / K / ↑ / ↓" v="列表上下选歌" />
                <Shortcut k="Enter" v="切到光标行并播放" />
                <Shortcut k="Space / P" v="播放 / 暂停" />
                <Shortcut k="← / →" v="倒退 / 快进 5 秒" />
                <Shortcut k="Cmd + ↑ / ↓" v="音量 ±10%" />
                <Shortcut k="M" v="静音切换" />
                <Shortcut k="R" v="重新拉歌词" />
                <Shortcut k="V" v="简明 / 详细视图切换" />
                <Shortcut k="1 - 9" v="当前选中歌加第 N 个场景" />
                <Shortcut k=";" v="标记当前播放位置为高潮秒数" />
                <Shortcut k="Esc" v="关闭面板 / 取消选中" />
                <Shortcut k="?" v="打开本操作说明" />
                <Shortcut k="⌘K" v="聚焦搜索框" />
                <Shortcut k="⌘N" v="快速记一首歌" />
                <Shortcut k="⌘O" v="打开导入对话框" />
                <Shortcut k="⌘E" v="编辑当前选中歌曲" />
                <Shortcut k="⌘A" v="全选可见；⌘⇧A 全选+批量" />
              </div>
            </div>
          </section>

          <Section title="导入歌曲">
            <SubLabel>从网易云导入</SubLabel>
            <p className="text-[13px] mb-2">
              点「导入」按钮（或顶部菜单「导入」），粘贴歌单 / 单曲 / 专辑链接，预览后勾选需要保存的歌曲点「导入」。
            </p>
            <SubLabel>从剪贴板自动识别</SubLabel>
            <p className="text-[13px] mb-2">
              复制网易云链接（歌单 / 单曲 / 专辑 / 艺人 / 电台均可），在软件任意位置按 <Kbd>⌘V</Kbd>，软件自动识别并弹 toast「检测到网易云链接，是否导入？」，点「导入」一键预填。
            </p>
            <SubLabel>从 CSV 兜底</SubLabel>
            <ol className="list-decimal pl-5 space-y-1 text-[13px]">
              <li>点导入 → 切到「CSV 上传」Tab</li>
              <li>点「下载 CSV 模板」</li>
              <li>在 Numbers / Excel 中按列填写</li>
              <li>保存后点「选择 CSV 文件」上传</li>
            </ol>
          </Section>

          <Section title="录入与组织">
            <SubLabel>快速记一首</SubLabel>
            <p className="text-[13px] mb-2">
              点「+ 快速记」按钮：填歌名、艺人、时长、选场景，回车保存。保存后可继续录下一首。
            </p>
            <SubLabel>拖入本地音频文件</SubLabel>
            <p className="text-[13px] mb-2">
              把 Finder / 资源管理器里的 mp3 / m4a / flac / wav / ogg / aac 文件拖到中间曲目列表。
              软件自动读 ID3 标签（title / artist / album / 封面 / 时长），弹出快速记对话框已预填，确认即保存。
              如果拖入右侧详情面板，则视为绑定到当前选中歌曲。左侧曲库栏不接收文件，也不会触发绑定。
            </p>
            <SubLabel>听歌中打标签</SubLabel>
            <p className="text-[13px] mb-2">
              选中一首歌后，按数字键 1-9 立即给它加上对应的预设场景（按场景库的顺序）。再按一次取消该场景。
            </p>
            <SubLabel>标记高潮</SubLabel>
            <p className="text-[13px] mb-2">
              选中一首歌并播放到想要标记的位置，按 <Kbd>;</Kbd> 把当前播放秒数记为高潮时间。详情面板的「高潮」字段自动更新。
            </p>
            <SubLabel>简明 / 详细视图</SubLabel>
            <p className="text-[13px]">
              按 <Kbd>V</Kbd> 切换列表行的简明 / 详细模式。简明模式只显示 歌名 / 时长 / VIP，单屏可看更多歌曲。
            </p>
          </Section>

          <Section title="绑定本地音乐文件">
            <SubLabel>手动绑定</SubLabel>
            <p className="text-[13px] mb-2">
              在右侧详情面板点「绑定本地文件」按钮选音频文件。绑定后会用本地文件做播放源。
            </p>
            <SubLabel>拖放绑定</SubLabel>
            <p className="text-[13px]">
              把音频文件拖到「右侧详情面板」区域，即绑定到当前选中的歌曲（拖到中间列表区域则视为新增记录，会自动读 ID3 标签预填）。左侧曲库栏不接收文件。
            </p>
          </Section>

          <Section title="记录视频使用">
            <p className="text-[13px]">
              在右侧详情面板的「使用统计」区域点「+ 记录新使用」，填视频名即可。
              后续这首歌会显示「已被用过 N 次」。左侧面板的「使用频率」筛选器可按使用次数过滤。
            </p>
          </Section>

          <Section title="数据存在哪">
            <p className="text-[13px]">
              所有歌曲、场景、设置都存在 macOS 标准目录：
            </p>
            <code
              className="block font-mono text-[11px] opacity-80 p-2 rounded mt-2"
              style={{ background: "rgba(120,120,128,0.16)" }}
            >
              ~/Library/Application Support/app.trackbox.bgm/songs.json
            </code>
            <p className="text-[12px] opacity-70 mt-2">
              备份 = 复制这个文件到别处。恢复 = 把备份拷回这个位置即可。
            </p>
            <p className="text-[12px] opacity-70 mt-2">
              ⚠️ 不要清 ~/Library/WebKit/app.trackbox.bgm，那是 webview 缓存（不含业务数据）。
            </p>
          </Section>

          <Section title="网易云 API 配置（本地服务）">
            <p className="text-[13px] leading-relaxed mb-2">
              Trackbox <strong>默认</strong>连接本机的{" "}
              <code className="font-mono text-[11px] bg-black/10 px-1 rounded">
                http://127.0.0.1:5001
              </code>
              连接 <strong>Netease_url</strong> 服务。它是独立的开源项目，需要单独安装和启动；Trackbox 不读取、不保存你的网易云 Cookie。
            </p>
            <p className="text-[12px] opacity-80 mb-1">
              <strong>首次使用：安装 Netease_url</strong>
              <br />
              GitHub 仓库：
              <code className="font-mono text-[10px] bg-black/10 px-1 rounded break-all">
                https://github.com/Suxiaoqinx/Netease_url
              </code>
              <br />
              它是独立的开源项目，需要单独安装和启动；只填地址不能使用。软件本身不附带该服务，也不会读取或保存你的网易云 Cookie。
            </p>
            <ol className="list-decimal pl-5 space-y-1 text-[12px] mb-2 opacity-90">
              <li>
                按仓库 README 下载项目并安装 Python 依赖（推荐使用独立虚拟环境）。
              </li>
              <li>
                按说明把自己的网易云 Cookie 写入项目目录的 <code className="font-mono text-[10px]">cookie.txt</code>。无损等高音质需要黑胶会员；Cookie 只保存在你的电脑上。
              </li>
              <li>
                推荐将项目 <code className="font-mono text-[10px]">main.py</code> 的 <code className="font-mono text-[10px]">APIConfig</code> 设为 <code className="font-mono text-[10px]">host='127.0.0.1'</code>、<code className="font-mono text-[10px]">port=5001</code>，然后在项目目录运行 <code className="font-mono text-[10px]">python main.py</code>。访问 <code className="font-mono text-[10px]">http://127.0.0.1:5001/health</code> 返回 <code className="font-mono text-[10px]">success:true</code> 后，回到这里点「重新检测连接」。
              </li>
            </ol>
            <p className="text-[13px] leading-relaxed font-medium mt-3 mb-1">
              换了端口？
            </p>
            <p className="text-[12px] opacity-80 mb-1">
              点右上角齿轮 →「<strong>数据源</strong>」→ 选「自定义地址」→ 输入实际的{" "}
              <code className="font-mono text-[10px] bg-black/10 px-1 rounded">
                http://127.0.0.1:端口
              </code>{" "}
              → 保存 → 测试连接。
            </p>
            <p className="text-[12px] opacity-70 mt-2">
              上游默认端口是 5000；macOS 的 5000 常被 AirPlay 接收器占用，所以我们推荐上面的 5001 配置。若你已经用其它端口启动，按上面的方法在设置里填写自定义地址即可。
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-[14px] font-semibold mb-2.5 flex items-center gap-2">
        <span
          className="inline-block w-1 h-4 rounded-sm"
          style={{ background: "#FF3B30" }}
        />
        {title}
      </h3>
      <div className="opacity-90 pl-3">{children}</div>
    </section>
  );
}

function SubLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[12px] font-semibold opacity-70 mt-3 mb-1.5 uppercase tracking-wide">
      {children}
    </div>
  );
}

function Shortcut({ k, v }: { k: string; v: string }) {
  const parts = k.split(" ");
  return (
    <div className="flex items-center gap-2 leading-tight">
      <span className="flex-shrink-0 min-w-[100px] flex flex-wrap items-center justify-end gap-0.5">
        {parts.map((part, i) => (
          <span key={i} className="flex items-center">
            <Kbd>{part}</Kbd>
            {i < parts.length - 1 && <span className="opacity-40 text-[10px] mx-0.5">/</span>}
          </span>
        ))}
      </span>
      <span className="opacity-80">{v}</span>
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      className="inline-block px-1.5 py-0.5 rounded text-[11px] font-mono"
      style={{
        background: "rgba(120,120,128,0.18)",
        color: "inherit",
        boxShadow: "0 1px 0 rgba(0,0,0,0.08)",
      }}
    >
      {children}
    </kbd>
  );
}
