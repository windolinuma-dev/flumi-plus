# Flumi Plus — GURT:// 浏览器（Chrome UI 三平台版）

Flumi Plus 是一款基于 **Electron 37 (Chromium 138)** 的桌面浏览器，专为 **`gurt://`** 协议网络打造，外壳 UI 高度还原 **Google Chrome**（标签栏、圆角 Omnibox 地址栏、书签栏、三点菜单、右键菜单、查找栏、打印、下载气泡、深色/浅色/Flumi 深海蓝主题、新标签页壁纸与快捷方式）。

同一套源码支持 **Windows、macOS（Intel / Apple Silicon）、Linux** 三平台构建，并内置了完整的 **GURT 协议栈、GURT DNS 解析器/本地服务器、GURT 原子 CSS 编译器、Fengari (Lua 5.3) 运行时、本地演示站点与独立站点服务器**。

---

## 立即下载（Windows / macOS / Linux 官方构建）

仓库地址：**https://github.com/windolinuma-dev/flumi-plus**（Public 公开仓库，无需登录即可下载）

最新 Release 页面：**https://github.com/windolinuma-dev/flumi-plus/releases/latest**（`v1.0.1` 固定链接：https://github.com/windolinuma-dev/flumi-plus/releases/tag/v1.0.1 ）

`v1.0.1` 起云端安装包已内置 `gurt://flumiplus.com` 与 `https://flumiplus.com` 双协议官方网站。所有安装包均由 **GitHub Actions 在 Windows / macOS / Linux 原生 Runner 上构建**，构建前须先通过三平台 20/20 单元测试，并附带 Windows 真实 GUI 冒烟测试（9/9 通过）。（早期 `v1.0.0` 安装包不含官网功能。）

| 平台 | 安装包 / 压缩包（点击直接下载） | 大小 | 说明 |
| --- | --- | --- | --- |
| **Windows x64** | [Flumi-Plus-1.0.1-win-x64.exe](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-win-x64.exe) | 86.09 MiB | NSIS 安装程序（推荐，可选安装目录、自动建快捷方式） |
| **Windows x64** | [Flumi-Plus-1.0.1-win-x64-portable.exe](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-win-x64-portable.exe) | 85.88 MiB | 便携版，双击即运行，不写注册表 |
| **macOS Apple Silicon (M1/M2/M3/M4)** | [Flumi-Plus-1.0.1-mac-arm64.dmg](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-mac-arm64.dmg) | 106.72 MiB | DMG 镜像（拖入 Applications） |
| **macOS Apple Silicon (M1/M2/M3/M4)** | [Flumi-Plus-1.0.1-mac-arm64.zip](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-mac-arm64.zip) | 103.15 MiB | ZIP 压缩包 |
| **macOS Intel** | [Flumi-Plus-1.0.1-mac-x64.dmg](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-mac-x64.dmg) | 111.53 MiB | DMG 镜像（Intel 芯片 Mac） |
| **macOS Intel** | [Flumi-Plus-1.0.1-mac-x64.zip](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-mac-x64.zip) | 107.98 MiB | ZIP 压缩包 |
| **Linux x64** | [Flumi-Plus-1.0.1-linux-x86_64.AppImage](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-linux-x86_64.AppImage) | 113.83 MiB | AppImage（`chmod +x` 后直接运行） |
| **Linux Debian / Ubuntu** | [Flumi-Plus-1.0.1-linux-amd64.deb](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-linux-amd64.deb) | 78.84 MiB | Debian 包（`sudo dpkg -i` 或 `apt install ./...`） |
| **Linux x64** | [Flumi-Plus-1.0.1-linux-x64.tar.gz](https://github.com/windolinuma-dev/flumi-plus/releases/download/v1.0.1/Flumi-Plus-1.0.1-linux-x64.tar.gz) | 107.91 MiB | 免安装 tar.gz（保留 Unix 可执行权限） |

> **macOS 首次打开提示**：安装包未做 Apple 开发者签名/公证，首次请 **右键 → 打开**，或执行：
> `xattr -dr com.apple.quarantine "/Applications/Flumi Plus.app"`

---

## 官方网站（`gurt://flumiplus.com` 与 `https://flumiplus.com`）

Flumi Plus 官方站点已内置到浏览器中，**同一个网站同时支持 GURT 加密协议与标准 HTTPS 两种入口**：

- 在 Flumi Plus 地址栏直接输入 **`gurt://flumiplus.com`** 或 **`https://flumiplus.com`** 即可打开（同时支持 `www.flumiplus.com` 与 `*.flumiplus.com` 子域名、`/download`、`/docs`、`/status` 等路径）。
- **地址栏干净无端口**（不会显示 `:18443` 等端口号）、左侧显示锁形图标（点击查看 TLS 1.3 与证书详情）。
- **无需管理员权限、无需修改系统 hosts、无需占用 443 端口**；书签栏“Flumi Plus”文件夹、新标签页快捷方式与内置搜索种子均已加入官网入口。

### 两种协议，两种原生体验

| | `gurt://flumiplus.com`（GURT 版） | `https://flumiplus.com`（HTTPS 版） |
| --- | --- | --- |
| 页面编写 | GURT HTML + 原子 CSS（`style`/`class` 工具类） | 现代 HTML + CSS 变量 + 原生 JavaScript |
| 脚本运行时 | **Fengari Lua 5.3**（`<script>` 由沙箱 Lua VM 执行） | 浏览器原生 JavaScript（`site.js`） |
| 交互亮点 | 三段式握手模拟器、协程 `fetch('/api/time')`、Lua `Crumbs` 计数器持久化、Lua 版下载列表 | 自动识别系统推荐安装包、选项卡切换、截图灯箱、`fetch` 延迟实测、复制命令按钮 |
| 协议互跳 | 右上角胶囊按钮一键跳转到 `https://flumiplus.com` 对应页面 | 右上角胶囊按钮一键跳转到 `gurt://flumiplus.com` 对应页面 |

两个协议共用同一套后端路由与 API（`/api/time`、`/api/status`、`/api/echo`、`/api/download-info`、`/api/search` 等）与静态资源（Logo、界面截图、CSS/JS），在网站内点击导航或下载页链接即可测试双协议页面内跳转。

| GURT 版首页（原子 CSS） | GURT 版 Lua 交互（协程 fetch / Crumbs） |
| --- | --- |
| ![GURT 官网首页](docs/screenshots/site-gurt-home.png) | ![GURT 官网 Lua 交互](docs/screenshots/site-gurt-lua.png) |

| HTTPS 版首页（TLS 1.3 锁图标） | HTTPS 安全气泡与证书详情 |
| --- | --- |
| ![HTTPS 官网首页](docs/screenshots/site-https-home.png) | ![HTTPS 证书详情](docs/screenshots/site-https-security.png) |

### 实现原理（真实加密，非伪造地址栏）

1. **GURT 入口**：内置 GURT DNS 解析记录将 `flumiplus.com` 与 `*.flumiplus.com` 指向 `127.0.0.1`，并映射到本地 GURT 服务器实际监听端口（默认 4878，若被 Windows 保留端口段占用则自动回退，客户端透明连接实际端口）。本地 GURT 服务器通过 **SNI 回调**识别 `flumiplus.com`，返回 SAN 包含 `flumiplus.com, *.flumiplus.com` 的专用证书（由内置 `FlumiPlus Local Dev CA` 签发），原有 `lua.web`、`search.web` 等虚拟主机与证书不受影响。
2. **HTTPS 入口**：`LocalSiteService`（`src/main/site/service.js`）在本机回环地址启动真实 **TLS 1.3 HTTPS 服务器**（证书同上）。主进程通过 `session.protocol.handle('https', ...)` **只拦截 `flumiplus.com` 及其子域名**的请求，使用 Node `https.request` 连接该回环服务器，开启 `rejectUnauthorized: true`、传入 Dev CA 根证书并设置 `servername` 进行**严格的证书链与 SAN 域名校验**，把响应交回 Chromium 渲染；安全气泡展示的是这次真实握手的 TLS 版本、Cipher、证书指纹与有效期。
3. **其余网站完全透传**：除 `flumiplus.com` 以外的所有 `https://` 请求均原样转交 Electron 原生 `net.fetch`（`bypassCustomProtocolHandlers: true`）走 Chromium 网络栈，证书校验行为与普通 Chrome 完全一致。

### 不打开浏览器，独立运行网站服务器

项目附带独立 CLI（`tools/flumiplus-site-server.js`，已加入 `npm run site`），可在纯 Node.js 环境同时启动 GURT 与 HTTPS 两个服务：

```bash
# 默认监听 127.0.0.1：GURT 4878（被占用自动顺延）+ HTTPS 18443，使用内置开发证书
npm run site

# 指定监听地址与端口
node tools/flumiplus-site-server.js --bind 127.0.0.1 --gurt-port 4878 --https-port 18443
```

用 `curl` 验证独立 HTTPS 服务（显式指定 CA 与端口解析）：

```bash
curl --cacert assets/dev-certs/dev-ca.crt \
  "https://flumiplus.com:18443/api/time" \
  --resolve flumiplus.com:18443:127.0.0.1
```

> 注意：浏览器内置访问 `https://flumiplus.com` 不依赖此脚本，也不需要显式端口；此脚本用于外部托管、联调与公网部署。

### 部署到公网，让 Chrome / Safari / 所有设备都能访问

**当前公网域名现状（诚实说明）**：截至本次构建（2026-12-26），公网域名 **`flumiplus.com` 尚未被注册**（Verisign RDAP 查询返回 404，无 DNS 记录）。因此在 Flumi Plus 内两个地址开箱即用，但要让全世界任意浏览器通过公网打开 `https://flumiplus.com`，需要先自行注册域名并准备一台公网服务器：

1. **注册域名**：在 Cloudflare / Namecheap / 阿里云 / 腾讯云等域名商购买注册 `flumiplus.com`。
2. **配置 DNS 与防火墙**：在域名 DNS 管理中添加两条 `A` 记录——主机记录 `@` 和 `www`，值都填你的云服务器公网 IP。在云服务器安全组与系统防火墙中放行 TCP `80`（申请证书用）、`443`（HTTPS）与 `4878`（GURT）。
3. **准备运行环境与证书**：在服务器（以 Ubuntu/Debian 为例）安装 **Node.js 22+**，拉取本项目代码并执行 `npm ci --omit=dev`（官网独立服务器核心仅依赖 Node 内置模块与项目内 GURT 模块；完整 `npm ci` 亦可）。然后使用 Certbot 申请免费 Let's Encrypt 证书：
   ```bash
   sudo apt update && sudo apt install -y certbot
   sudo certbot certonly --standalone -d flumiplus.com -d www.flumiplus.com
   ```
4. **启动双协议公网服务**（`--bind 0.0.0.0` 对公网开放，`--https-port 443` 让标准浏览器免端口访问，传入正式 CA 证书后 GURT 与 HTTPS 共用该证书）：
   ```bash
   sudo node tools/flumiplus-site-server.js \
     --bind 0.0.0.0 --gurt-port 4878 --https-port 443 \
     --cert /etc/letsencrypt/live/flumiplus.com/fullchain.pem \
     --key /etc/letsencrypt/live/flumiplus.com/privkey.pem
   ```
   如需后台常驻，可将该命令配置为 `systemd` 服务，并用 `certbot renew` + 重启钩子自动续期。
5. **GURT 公网域名解析说明**：GURT 协议不使用传统 UDP DNS，而是查询 GURT 加密 DNS（公共服务器默认为 `135.125.163.131:4878`）。
   - 要让外网用户直接输入 `gurt://flumiplus.com` 找到你的服务器，需要向 **GURT 公共 DNS 运营方提交域名收录**，或在 Flumi Plus 设置的 GURT DNS 中填写你自己的 GURT DNS 服务。
   - 临时/小范围使用时，每位用户可在 Flumi Plus 的 **`flumi://dns`** 页面添加一条自定义 A 记录：`flumiplus.com → 你的服务器公网 IP`。
   - 由于客户端始终按目标主机名 `flumiplus.com` 做 SNI 与证书 SAN 校验，使用 Let's Encrypt 正式证书即可通过严格证书验证；若客户端开启了“自定义 CA”，也兼容原有信任逻辑。

---

## 界面预览

| Chrome 外壳 · 深色新标签页 | Chrome 外壳 · 浅色经典新标签页 |
| --- | --- |
| ![深色新标签页](docs/screenshots/newtab-dark.png) | ![浅色新标签页](docs/screenshots/newtab-light.png) |

| GURT Lua 实验室 (`gurt://lua.web`) | Ringle 搜索 (`gurt://search.web`) |
| --- | --- |
| ![Lua 实验室](docs/screenshots/lua-lab.png) | ![Ringle 搜索](docs/screenshots/ringle-home.png) |

| Flumi DevTools（Lua REPL / Console） | DevTools Network（协议与耗时详情） |
| --- | --- |
| ![DevTools Console](docs/screenshots/devtools-console.png) | ![DevTools Network](docs/screenshots/devtools-network.png) |

| DevTools Security（TLS 1.3 / ALPN GURT/1.0） | GURT 原子 CSS 文档与实时示例 |
| --- | --- |
| ![DevTools Security](docs/screenshots/devtools-security.png) | ![原子 CSS](docs/screenshots/css-docs.png) |

| 自定义非默认端口直连 (`gurt://127.0.0.1:端口/...`) | Chrome 风格 GURT 连接错误页 |
| --- | --- |
| ![自定义端口](docs/screenshots/custom-port.png) | ![错误页](docs/screenshots/error-page.png) |

| DNS 控制台 (`flumi://dns`) | 深色 GURT 网络设置 (`flumi://settings`) |
| --- | --- |
| ![DNS 控制台](docs/screenshots/dns-console.png) | ![设置](docs/screenshots/settings.png) |

更多截图（如历史记录 `history.png` 等）位于 `docs/screenshots/`。

---

## 核心功能

### 1. Chrome 外壳与浏览器体验
- **标签页管理**：多标签、固定标签（Pin）、拖拽调整顺序、关闭后恢复（`Ctrl+Shift+T`）、右键菜单（复制网址、在新窗口/新标签打开、固定、关闭其他标签等）、标签悬停预览样式与加载进度。
- **Omnibox 地址栏**：智能识别 `gurt://`、裸域名（`.web` 自动补 `gurt://`）、IPv4/IPv6/`localhost`（自动补 `gurt://`）、普通域名（常见 HTTPS 后缀补 `https://`）、关键词搜索；下拉联想历史记录、书签与内置页面；地址栏左侧显示 TLS 锁形图标（点击弹出安全气泡，展示 TLS 版本、ALPN、Cipher、证书详情与放行状态）或内部页图标。
- **书签系统**：一键加书签气泡（`Ctrl+D`）、书签栏（可隐藏）、书签文件夹、书签管理器（`flumi://bookmarks`）、书签栏右键编辑。
- **历史 / 下载 / 无痕**：`flumi://history`（搜索、单条删除、清除浏览数据）、`flumi://downloads`（进度、暂停/取消、打开文件、打开所在文件夹）、`Ctrl+Shift+N` 独立无痕窗口（内存级 Crumbs 与独立 Partition，不写入普通历史）。
- **内置页面**：`flumi://newtab`（支持壁纸换肤、自定义快捷方式、深浅色主题）、`flumi://settings`、`flumi://history`、`flumi://bookmarks`、`flumi://downloads`、`flumi://dns`、`flumi://version`，兼容 `chrome://`、`edge://`、`about:` 前缀自动映射到对应内部页；`view-source:gurt://...` 查看转译前后源码。
- **页面内工具**：`Ctrl+F` 页面查找栏（高亮计数、上下跳转）、`Ctrl+P` 打印/另存 PDF、缩放（`Ctrl +/-/0`）、右键检查/翻译提示/图片另存。

### 2. 自研 GURT 协议栈（纯 Node.js 实现，无外部二进制依赖）
- 严格遵循 GURT 三段式建连：**TCP 连接 → 明文 `HANDSHAKE` 请求 → `101 SWITCHING_PROTOCOLS` → TLS 1.3 升级（强制 `ALPN: GURT/1.0`）→ GURT 报文收发**。
- 支持 HTTP/1.1 风格的 GURT 报文解析、keep-alive 长连接池、`301/302/307/308` 重定向、`Content-Length` 与大 Body 分片、上传 POST/表单提交、二进制资源（图片、字体、音视频）流式返回。
- 支持 **HTTP CONNECT** 与 **SOCKS5（含域名 ATYP=3 和用户名密码认证）** 代理隧道；`proxyMode` 支持 `system`（跟随系统代理）/ `direct`（全部直连）/ `custom`（自定义代理地址）。
- **本地回环与内置域名自动绕过代理**：`localhost`、`127.0.0.0/8`、IPv6 loopback、所有 IP 直连地址以及本地服务器托管的内置域名始终直连，不会误发给本地代理客户端。
- 证书信任：内置官方 GURT CA（`assets/gurted-ca.crt`）、`arson-ca.crt` 以及仅限本地回环开发使用的 Dev CA（`assets/dev-certs/dev-ca.crt`）；支持在设置页导入/移除自定义根 CA、对单个自签名主机临时放行（按 hostname 记忆，重启不残留滥用面）。

#### GURT 建连时序

```text
 Browser (Electron)                                   GURT Server (TCP, default :4878)
       |  1. TCP connect (:4878)  ----------------------------------> |
       |  2. HANDSHAKE / GURT/1.0\r\nhost: lua.web\r\ncontent-length: 0 --> |
       |  3. < 101 SWITCHING_PROTOCOLS (plaintext)                   |
       |  4. TLS 1.3 ClientHello (ALPN = "GURT/1.0", SNI = lua.web) -> |
       |  5. TLS 1.3 Handshake + Certificate (SNI / ALPN verified)  |
       |  6. <--- TLS 1.3 加密通道建立 (Cipher: TLS_AES_128_GCM_SHA256)  |
       |  7. GET /index.html GURT/1.0 (lowercase headers, CRLF) ----> |
       |  8. GURT 200 OK + Content-Type: text/html + GURT HTML       |
       v                                                           v
  protocol.handle('gurt') -> GURT HTML 转译 (原子 CSS) -> Chromium 渲染 + Fengari Lua 执行
```

### 3. GURT HTML 与原子 CSS 转译引擎（`src/main/transpiler.js` + `src/main/css-utils.js`）
- 把 GURT 页面中的 **Utility 原子工具类**（Tailwind 风格：`bg-blue-500`、`p-4`、`rounded-full`、`hover:bg-purple-600`、`md:flex`、`w-[320px]`、`bg-[#ff6600]` 等）编译为真实 CSS 规则并注入页面，同时保留普通自定义类名。
- `style="..."` 与 `class="..."` 均支持：
  - 纯原子 token（如 `style="p-4 bg-blue-500 hover:bg-blue-600 rounded-lg"`）
  - 原生 CSS 声明（如 `style="margin: 0 auto; max-width: 760px"`）
  - **原子 token 与原生 CSS 声明混写**（自动识别 `:` 后的值类型、括号内分号与伪类/断点前缀，原生部分写回 `style`，工具类部分编译为 CSS 并合并到 `class`，支持 Lua 动态 `classList` / 修改 `style` 后 MutationObserver 增量重编译）。
- `<script>` 自动转为 `<script type="gurt-lua">` 交给沙箱中的 Lua 运行时执行（不会直接以 JavaScript 执行，安全隔离 GURT 页面脚本模型）。

### 4. GURT Lua 运行时（Fengari · Lua 5.3）
- 内嵌 **Fengari (Lua 5.3 VM)** 在隔离的渲染上下文中运行页面 Lua 脚本与外部 `.lua` 脚本（`<script src="/external.lua">`）。
- 支持 **Lua 协程（coroutine）** 的同步写法异步网络请求：`local res = fetch('/api/time')` 挂起协程，网络返回后恢复执行，不阻塞页面。
- 提供完整的 `gurt.*` API、DOM 包装对象、`classList`、事件绑定 `el:on('click', fn)`、`gurt.create`、`gurt.crumbs`（跨刷新持久化的键值存储，兼容 Crumbs JSON 语义与 TTL 过期）、`gurt.location`（`href`、`.goto`、`.reload`、`.query.get/has/getAll`）、`gurt.download`、`gurt.width/height`、剪贴板、`Time`、`JSON`、`Regex`、`WebSocket`、`trace.log` 等。
- **Flumi DevTools（`F12`）**：内置专属 GURT 调试面板（Console / Network / Security 三页签）：
  - **Console**：查看 `trace.log` 与 Lua 错误，直接在 **Lua REPL** 中执行任意 Lua 表达式或语句（同步与异步协程返回都会精确回显返回值个数，如 `return 6 * 7` 输出 `42`，无多余 `nil`）。
  - **Network**：记录 GURT 请求方法、状态码、类型、协议（`GURT/1.0.0`）、大小、耗时，右侧显示 General 详情与 GURT TLS 安全信息。
  - **Security**：展示当前源 TLS 1.3、ALPN `GURT/1.0`、加密套件、握手耗时、远端 IP:端口、证书颁发者/有效期/指纹等。
  - 也可一键打开 **Chromium 原生 DevTools**（`Shift+F12` 或 `Ctrl+Shift+I`）调试 DOM、网络、存储。

### 5. 内置本地 GURT 服务器与本地 GURT DNS
- 应用启动时自动拉起本地 GURT 服务器（使用本地回环专用证书，SAN 覆盖 `localhost`、`127.0.0.1`、`*.web` 等）与本地 GURT DNS 服务器，**完全离线也能开箱体验 GURT 网络**。
- 内置 8 个本地域名（均默认映射到 `127.0.0.1` 并由本地 GURT 服务器按 Host 虚拟主机分发）：

| 内置域名 | 内容 |
| --- | --- |
| `gurt://search.web`（或 `ringle.web`） | **Ringle** GURT 搜索引擎（实时索引浏览过的 GURT 页面，支持 `?q=` 关键词搜索） |
| `gurt://lua.web`（或 `demo.web`） | **Lua 实验室**：计数器 + Crumbs 持久化、协程 `fetch` GET/POST/404、动态 DOM、表单/单选/classList、Tween 动画、Canvas 等 |
| `gurt://gurted.web` | **GURT 官方风格开发指南**：协议说明、HTML 支持、CSS 原子类速查（含实时示例）、Lua API 参考、DNS 状态 |
| `gurt://api.web` | JSON / 时间 / Echo 等测试 API 接口 |
| `gurt://dns.web` | GURT DNS 状态查询页 |
| `gurt://test.web` | 测试用本地虚拟主机 |

> 所有内置域名均可正常自定义访问，也可以通过 `flumi://dns` 添加自己的本地 A/CNAME 记录指向任何 GURT 服务器 IP。

---

## 快速开始

### 环境要求
- Node.js **20+**（推荐 Node 22，与 CI 一致）
- npm（安装时会下载 Electron 37.3.1）

如果在中国大陆网络环境下安装 Electron 下载较慢或 GitHub 超时，可使用 npmmirror 镜像：

```bash
# Git Bash (Windows) / bash (macOS & Linux)
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install
```

### 运行与测试

```bash
npm start           # 启动 Flumi Plus 浏览器
npm run dev         # 带详细控制台日志启动
npm test            # 后端与协议/转译/Lua/存储/官网双协议与TLS安全单元测试（Node，无 GUI，当前 20/20 通过）
npm run site        # 不打开浏览器，独立启动官网双协议服务器（GURT + HTTPS）
npm run smoke       # 真实 Chrome 外壳 + webview 端到端 GUI 冒烟测试（9 大步，含官网双协议，自动截图与 JSON 报告）
```

`npm run smoke` 也可以直接针对**打包后的可执行文件**运行（验证 asar 内模块、解包 preload 与内置证书完整性）：

```bash
# Windows 示例
node scripts/run-smoke.js --bin "release/win-unpacked/Flumi Plus.exe" --out test/screenshots-packaged --result test/smoke-packaged-result.json
```

脚本参数说明见 `node scripts/run-smoke.js --help`。冒烟测试会在独立的临时 `userData` 目录运行（`FLUMI_SMOKE=1`），不会污染你的日常书签与设置。

---

## 常用快捷键

> 下表中的 `Ctrl` 在 macOS 上同样兼容 `Command (⌘)`（主进程使用 `input.control || input.meta` 判断）。

| 快捷键 | 功能 |
| --- | --- |
| `F12` | 打开 / 关闭 **Flumi DevTools**（Lua REPL、Console、Network、Security） |
| `Shift + F12` 或 `Ctrl + Shift + I` | 打开 **Chromium 原生 DevTools** |
| `F11` | 切换全屏 |
| `Ctrl + T` | 新建标签页 |
| `Ctrl + W` | 关闭当前标签页 |
| `Ctrl + Shift + T` | 重新打开最近关闭的标签页 |
| `Ctrl + N` / `Ctrl + Shift + N` | 新建窗口 / 新建无痕窗口 |
| `Ctrl + L` | 聚焦地址栏并全选 |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | 切换到下一个 / 上一个标签页 |
| `Ctrl + 1` ~ `Ctrl + 9` | 切换到第 1~9 个标签页 |
| `F5` / `Ctrl + R` | 刷新（加载中再次按下为停止加载） |
| `Ctrl + F5` / `Ctrl + Shift + R` | 忽略缓存强制刷新 |
| `Alt + ←` / `Alt + →` | 后退 / 前进 |
| `Alt + Home` | 回到新标签页 |
| `Ctrl + D` | 收藏当前页面（书签气泡） |
| `Ctrl + Shift + B` | 显示 / 隐藏书签栏 |
| `Ctrl + F` | 打开页内查找栏 |
| `Ctrl + H` | 打开历史记录（`flumi://history`） |
| `Ctrl + J` | 打开下载内容（`flumi://downloads`） |
| `Ctrl + U` | 查看网页源代码（转译前后对照） |
| `Ctrl + P` | 打印 |
| `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` | 放大 / 缩小 / 恢复 100% 缩放 |

右键标签页、书签、页面空白处均有对应的中文上下文菜单。

---

## 开发自己的 GURT 网站

### 1. 页面编写示例（`index.html`）

GURT 页面使用标准 HTML 标签编写，原子类放在 `style` 或 `class` 中，Lua 脚本直接写普通 `<script>`（也可外链 `<script src="/app.lua">`），转译器会自动转换并保证顺序执行：

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>我的 GURT 站点</title>
</head>
<body style="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-8">
  <div class="bg-white rounded-2xl shadow-lg p-6 max-w-md w-full">
    <h1 style="font-size:28px;font-weight:700;color:#1d4ed8;margin:0">Hello GURT!</h1>
    <p id="msg" class="text-slate-600 mt-3">由 Fengari Lua 驱动</p>
    <button id="hello-btn" style="mt-4 bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg">点我 +1</button>
    <span id="n" class="ml-3 text-xl font-bold">0</span>
  </div>

  <script>
    local count = 0
    local label = gurt.select('#n')
    local msg = gurt.select('#msg')

    gurt.select('#hello-btn'):on('click', function()
      count = count + 1
      label.text = tostring(count)
      trace.log('clicked, count = ' .. count)
    end)

    -- 协程同步写法：不会阻塞界面
    local res = fetch('https://your-gurt-api/api/time')
    if res and res:ok() then
      msg.text = '服务器时间：' .. tostring(res:json().iso)
    end
  </script>
</body>
</html>
```

常用 Lua API 速览（完整列表可在浏览器内访问 `gurt://gurted.web/lua`）：
- DOM：`gurt.select(sel)`、`gurt.selectAll(sel)`、`gurt.create(tag, opts)`；元素支持 `.text`、`.html`、`.value`、`.style`、`.classList.add/remove/toggle`、`:on(event, fn)` 等。
- 网络：全局 `fetch(url, { method = 'POST', headers = { ... }, body = '...' })`（协程内同步返回，支持 `res.status`、`res:ok()`、`res:text()`、`res:json()`）、`WebSocket`。
- 存储：`gurt.crumbs.set({ name = 'k', value = 'v' })`、`gurt.crumbs.get('k')`、`gurt.crumbs.delete('k')`、`gurt.crumbs.getAll()`（支持按域名隔离与过期时间）。
- 导航：`gurt.location.href`、`gurt.location.goto(url)`、`gurt.location.reload()`、`gurt.location.query.get('q')`。
- 调试与下载：`trace.log(...)` 输出到 Flumi DevTools Console；`gurt.download(url, filename)` 触发下载；`gurt.location.href` 指向 `https://` 或 `http://` 时可通过外部链接处理交给系统浏览器。

### 2. 用独立 GURT 服务器托管站点（无需打开 GUI）

```bash
npm run server -- --dir ./my-site --port 4878 --host 0.0.0.0 --domain my.web
```

参数（均可选）：
- `--dir <path>`：静态目录（默认 `./site` 或当前目录）
- `--port <num>`：GURT TCP 监听端口（默认 `4878`，端口被占用或被系统保留时自动尝试相邻/偏移端口）
- `--host <ip>`：绑定地址（默认 `0.0.0.0`）
- `--domain <domain>`：在本地 DNS 中注册的域名（默认 `local.web`）
- `--dns-port <num>`：附带的本地 GURT DNS 端口（默认 `14878`，传 `--dns-port 0` 关闭附带 DNS）
- `--cert` / `--key`：自定义 TLS 证书/私钥 PEM 路径（默认使用内置本地开发证书）

启动后日志会打印**实际监听端口与域名**。在 Flumi Plus 中访问 `gurt://my.web`（若使用非默认端口可访问 `gurt://127.0.0.1:实际端口/`，Flumi 原生支持保留非默认端口），或在 `flumi://dns` 添加一条 `my.web -> 服务器IP` 的 A 记录即可。

---

## 重要实现细节与当前网络现状（务必阅读）

### 1. 关于 Windows 端口保留导致的 `EACCES` 与自动端口回退
在部分 Windows 10/11 机器上，Hyper-V / WinNAT / WSL 会保留连续的 100 端口段（可用 `netsh interface ipv4 show excludedportrange protocol=tcp` 查看，例如 `4816–4915` 和 `4916–5015`）。落在这些区间里的端口（包含默认端口 `4878`）执行 `listen` 时返回的是 **`EACCES`（权限拒绝）而不是 `EADDRINUSE`（地址占用）**。

Flumi Plus 的 `GurtServer` / `GurtDnsServer` 已对此做了内建容错：
- 监听首选端口遇到 `EADDRINUSE` / `EACCES` / `EADDRNOTAVAIL` 时，按候选偏移序列自动重试，最后回退到操作系统分配的随机空闲端口（`listen(0)`）。
- 本地服务器与本地 DNS 的实际端口记录在 `server.port` / `state.localDnsPort` 中，并显示在 `flumi://dns`、`flumi://settings` 与新标签页左下角 DNS 状态胶囊中。
- 本地服务器回退到非 4878 端口时，主进程 `localConnectPortOverride` 会对**内置本地域名**透明使用实际端口连接，而无需在地址栏里手动带端口号；**用户在 URL 中显式写出的非默认端口（如 `gurt://example.web:9999/`）始终优先直连该端口**。

### 2. 关于官方公共 GURT DNS `135.125.163.131:4878` 的实测状态
- 在 **2026-12-25 至 2026-12-26** 的测试环境中，官方公共 GURT DNS（`135.125.163.131:4878`）持续无响应（`ERR_CONNECTION_TIMED_OUT`）。
- 因此 Flumi Plus 默认采用 **`dnsMode: 'local'`（内置本地解析器 + 本地 GURT 服务器）**，内置演示域名（`lua.web`、`search.web`、`gurted.web` 等）开箱即连、无需任何外部网络。
- 当公共 GURT DNS 恢复可用时，可在 **`flumi://dns`** 或 **`flumi://settings` → GURT 网络** 一键切换到“官方公共 GURT DNS”或自定义 DNS 服务器；本地解析器模式下也会把非本地覆盖域名通过加密 GURT DNS 协议向上游转发（DNS 面板里的“上游暂时无响应”提示就是上游探测的真实状态，不影响内置站点使用）。
- 代理默认模式为 `proxyMode: 'system'`（跟随系统代理）。如果本机代理软件未开启而你想让外网 `.web` 请求直连，可在设置中把代理模式改为 `direct`；本地 IP、`localhost` 和本地内置域名在任何代理模式下都会自动绕过代理直连。

### 3. 为什么 `gurt` 协议在 Chromium 中注册为 `standard: false`（非默认端口支持）
实测 Chromium 对 `standard: true` 的非 special 自定义协议存在 URL 规范化限制：**任何显式端口都会在 `GURL` / `location.port` / `protocol.handle` 请求中被吞掉**（例如 `gurt://127.0.0.1:39999/` 会变成 `gurt://127.0.0.1/`），连页面内 `new URL('gurt://127.0.0.1:39999/')` 都会丢端口。

为了让 `gurt://host:port/` 按 GURT 规范真正可用，我们将 `gurt` 注册为 `standard: false`（保留 `secure: true`、`supportFetchAPI: true`、`stream: true`、`corsEnabled: true`）。实测效果：
- `location.href` / `location.host` / `location.port`、`request.url`、地址栏完整保留自定义端口；
- `location.pathname`、相对路径 `<img src="logo.svg">`、`<a href="next.html">` 点击跳转、`fetch('/api')` 相对路径与 CORS 全部正常工作；
- 页面 `origin` 为不透明源（`"null"`），因此不使用原生 `localStorage`（Flumi 的 `gurt.crumbs` 使用主进程按域名隔离的存储，不受不透明源影响；`flumi://` 内部页仍为 `standard: true`，其 `localStorage` 与主题缓存正常工作）。

---

## 三平台构建与打包

构建工具为 **electron-builder 26**（配置位于 `package.json` 的 `build` 字段，产物命名规则 `Flumi-Plus-${version}-${os}-${arch}.${ext}`）。

### 产物格式对照

| 平台 | 本地命令 | 产物格式 |
| --- | --- | --- |
| Windows x64 | `npm run dist:win` | NSIS 安装包 `Flumi-Plus-1.0.0-win-x64.exe`、免安装便携版 `Flumi-Plus-1.0.0-win-x64-portable.exe`、解包目录 `release/win-unpacked/` |
| macOS x64 + arm64 | `npm run dist:mac`（**必须在 macOS 上执行**） | `dmg` 与 `zip`（`package.json` 已预配 x64 与 arm64 双架构） |
| Linux x64 | `npm run dist:linux`（**建议在 Linux 上执行**） | `AppImage`、`deb`、`tar.gz` 与 `release/linux-unpacked/` |

### 本仓库已在 Windows 本机实际生成并验证的产物
- `release/Flumi-Plus-1.0.0-win-x64.exe` — Windows x64 NSIS 图形安装程序（支持自定义安装目录、桌面/开始菜单快捷方式，**已含双协议官网**）
- `release/Flumi-Plus-1.0.0-win-x64-portable.exe` — Windows x64 单文件免安装便携版（双击即用，**已含双协议官网**）
- `release/site-build/win-unpacked/Flumi Plus.exe` — 含官网的 Windows 免安装目录版（**已实测通过 9/9 完整 GUI 冒烟测试，0 控制台错误**；因旧 `release/win-unpacked/` 被正在运行的浏览器窗口占用未覆盖，另存于此目录，关闭旧窗口后也可重新执行 `npm run dist:win` 刷新）
- `release/SHA256SUMS.txt` — 已同步更新为最新 Windows 安装包与便携版的 SHA-256 校验值
- `release/Flumi-Plus-1.0.0-linux-x64.tar.gz` 与 `release/linux-unpacked/` — 早期本地构建的 Linux x64 压缩包与解包目录（**尚未包含官网功能**；最新代码在 Linux 上执行 `npm run dist:linux` 或推送 tag 由 CI 构建即可获得含官网的包）

**Linux 跨平台打包说明（诚实说明）**：
- AppImage 的 `mksquashfs` 与 `deb` 的 `fpm` 打包工具在 **Windows 本机无法执行**（分别是 Linux ELF 二进制与 Ruby 依赖），所以在 Windows 上直接打 `AppImage` 或 `deb` 会失败；这是 electron-builder 的原生平台限制。
- 上面的 `Flumi-Plus-1.0.0-linux-x64.tar.gz` 已通过 `scripts/repack-linux-tar.py` 写入正确的 Unix 权限（`flumi-plus` 与 `chrome_crashpad_handler` 为 `0755`，`chrome-sandbox` 为 `4755`，`.so` 为 `0755`，其余为 `0644`）。在 Linux x64 上解压后直接运行：
  ```bash
  tar -xzf Flumi-Plus-1.0.0-linux-x64.tar.gz
  cd Flumi-Plus-1.0.0-linux-x64
  ./flumi-plus
  ```
  （如桌面环境沙箱限制严格，可加 `--no-sandbox`；依赖库同普通 Electron 应用：`libgtk-3-0 libnss3 libasound2` 等。）
- 在 **Linux 本机或 CI 的 `ubuntu-latest`** 上执行 `npm run dist:linux` 即可原生产出 `.AppImage`、`.deb`、`.tar.gz` 三种格式（electron-builder 在 Linux 上会自动准备 `fpm` 与 AppImage 工具链）。

**macOS 打包说明（诚实说明）**：
- `electron-builder` 硬性限制 **macOS 包只能在 macOS 上构建**（报错 `Build for macOS is supported only on macOS`）。因为 `.app` 包内包含大量 Unix 符号链接（`Versions/Current` 等），且修改后的 `.app` 必须在 macOS 上重签 `codesign` 封条、制作 `.dmg` 还需要 macOS 专有的 `hdiutil`。在 Windows 上手工拼装 zip 极易产生启动即崩溃或 Gatekeeper 报“应用已损坏”的包，因此本项目**不在 Windows 上伪造 macOS 包**。
- 在任意 Mac 上执行以下命令即可一次生成 **x64 + arm64** 的 `.dmg` 安装镜像和 `.zip` 压缩包（输出到 `release/`）：
  ```bash
  npm install
  npm run dist:mac
  ```
- 默认 `CSC_IDENTITY_AUTO_DISCOVERY=false`（未购买/未配置 Apple Developer 证书时不做正式签名）。**未签名包首次在 macOS 上打开的方法**：
  1. 将 `Flumi Plus.app` 拖入 `Applications`；
  2. 在 Finder 中**右键点击 → 打开**，并在弹窗中再次点“打开”；
  3. 若仍提示无法打开或“已损坏”，在终端执行：
     ```bash
     xattr -dr com.apple.quarantine "/Applications/Flumi Plus.app"
     ```
  若后续你有 Apple Developer 账号，只需在环境中配置 `CSC_LINK` / `CSC_KEY_PASSWORD`（以及公证凭据 `APPLE_ID` 等），并将 `package.json` 中的 `mac.hardenedRuntime` 设为 `true` 即可正式签名公证分发。

### 使用 GitHub Actions 一键产出三平台原生安装包（推荐）
仓库已内置 `.github/workflows/build.yml`：
- **触发条件**：
  - 推送形如 `v1.0.0` 的 tag（`git tag v1.0.0 && git push origin v1.0.0`）：自动在 Windows、macOS、Linux 三台原生 runner 上并行构建并发布到 **GitHub Release**（自动附 Release Notes）。
  - 推送到 `main` / `master`、发起 Pull Request、或在 GitHub 网页 **Actions → Build & Release → Run workflow** 手动触发：构建完成后可在该次运行页面的 **Artifacts** 下载全部平台安装包。
- **流水线内容**：
  1. `unit-test`：Windows / macOS / Ubuntu 三平台分别执行 `npm ci` 与 `npm test`。
  2. `gui-smoke`：Windows runner 上运行 `npm run smoke` 真实 GUI 冒烟测试并上传截图与 JSON 报告（不阻塞打包）。
  3. `build`：`windows-latest` 构建 NSIS + Portable；`macos-latest` 构建 x64/arm64 的 DMG + ZIP（`CSC_IDENTITY_AUTO_DISCOVERY=false`）；`ubuntu-latest` 构建 AppImage + deb + tar.gz。
  4. `release`：仅在 `v*` tag 时运行，汇总全部产物发布到 GitHub Release。

### 下载 GitHub 打包依赖时的网络加速（可选）
如果你的网络访问 GitHub Releases 很慢，在本地打包前可设置 npmmirror 二进制镜像（不影响最终用户）：

```bash
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
export ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
export CSC_IDENTITY_AUTO_DISCOVERY=false
```

### GitHub 认证安全提醒
- **GitHub 已不支持使用账号密码进行 `git push` 或 API 认证**（返回密码认证已废弃提示），请使用 **Personal Access Token (PAT)**、GitHub Desktop，或系统凭据管理器（Windows Git Credential Manager 会在首次 `git push` 时弹出浏览器网页登录窗口，账号密码只需在 GitHub 官网输入，不会经过本项目脚本或命令行）。
- 请不要把密码或 Token 写入仓库文件、CI yaml、`.git/config` 或提交信息里。若密码曾经以明文形式泄露过，请先在 GitHub 网页 Settings → Password 中更换密码，并开启两步验证（2FA）。

---

## 项目目录结构

```text
Flumi Plus+/
├── package.json                  # Electron 与 electron-builder 配置、脚本
├── build/                        # 应用图标 (icon.ico / icon.png)
├── assets/                       # 内置 Logo、官方 GURT CA、本地 Dev CA 与本地开发证书
│   └── dev-certs/                # 仅本地回环使用的开发证书（dev-ca.key 已排除打包）
├── src/
│   ├── main/                     # 主进程
│   │   ├── main.js               # 窗口/会话、protocol.handle、代理与绕过规则、IPC、快捷键
│   │   ├── store.js              # 设置/书签/历史/下载/DNS 记录/Crumbs 持久化与内置域名
│   │   ├── transpiler.js         # GURT HTML -> Chromium HTML 转译器
│   │   ├── css-utils.js          # 原子类编译器（含内联 style 原生 CSS/token 混用解析）
│   │   ├── internal-pages.js     # 新标签页、设置、DNS 控制台、历史、书签、下载、GURT 错误页
│   │   ├── dev-site.js           # 内置 GURT 演示域名站点内容与官网 SNI 挂载
│   │   ├── smoke.js              # 真实 GUI 端到端冒烟测试驱动与截图（9 大步）
│   │   ├── site/                 # Flumi Plus 官方网站（gurt:// 与 https:// 双协议共用）
│   │   │   ├── data.js           # 站点文案、下载信息、API 数据
│   │   │   ├── gurt-site.js      # GURT HTML + 原子 CSS + Fengari Lua 页面
│   │   │   ├── https-site.js     # 标准 HTTPS HTML 页面
│   │   │   ├── handler.js        # 双协议共用路由、API、静态资源与证书加载
│   │   │   ├── service.js        # LocalSiteService（回环 TLS 1.3 + 严格证书/SAN 校验）
│   │   │   └── static/           # 官网 CSS/JS、Logo 与截图静态资源
│   │   └── gurt/                 # GURT 协议核心（纯 Node，可独立测试）
│   │       ├── client.js         # HANDSHAKE 101 -> TLS 1.3 (ALPN GURT/1.0)、连接池、代理隧道
│   │       ├── server.js         # GURT 服务器（含 Windows EACCES/EADDRINUSE 端口回退）
│   │       ├── dns.js            # 加密 GURT DNS 解析器（缓存、A/CNAME、上游转发）
│   │       ├── dns-server.js     # 本地 GURT DNS 服务器
│   │       └── certs.js          # CA 证书信任库与自定义 CA 导入
│   ├── preload/
│   │   ├── shell-preload.js      # Chrome 外壳 UI 的安全 chromeApi 桥
│   │   ├── gurt-preload.js       # webview 桥：flumiApi / Fengari Lua VM / 原子类热重编译 / 表单链接拦截
│   │   ├── lua-prelude.lua       # gurt.* / fetch / crumbs / DOM / 协程调度等 Lua 运行时库
│   │   └── lua-json.lua          # Lua JSON 编解码
│   └── renderer/                 # Chrome 风格外壳（HTML + CSS + 原生 JS，无前端框架构建步骤）
│       ├── index.html
│       ├── chrome.css
│       └── chrome.js
├── tools/
│   ├── standalone-server.js       # 独立静态 GURT 服务器 CLI（npm run server）
│   └── flumiplus-site-server.js   # 官网双协议独立服务器 CLI（npm run site，支持公网 Let's Encrypt 证书）
├── scripts/
│   ├── run-smoke.js              # 跨平台一键 GUI 冒烟运行器（npm run smoke）
│   └── repack-linux-tar.py       # Windows 上重打带正确 Unix 权限的 Linux tar.gz
├── test/
│   ├── run-tests.js              # 后端单元测试入口（npm test，20 项）
│   ├── site.test.js              # 官网证书、GURT/HTTPS 双协议、TLS 1.3 安全与独立服务器测试
│   └── lua-runtime.test.js       # Lua 运行时/Fengari 桥测试辅助
├── docs/screenshots/             # README 引用的精选界面截图
└── .github/workflows/build.yml   # 三平台 CI 构建 + GUI 冒烟 + Tag 自动发布 Release
```

## License

本项目源码采用 **AGPL-3.0** 许可证（与 `package.json` 声明一致）。内置的 GURT 根证书、`fengari`（MIT）与 `node-html-parser`（MIT）及 Electron/Chromium 组件遵循各自原有许可证。
