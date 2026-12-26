'use strict';

/**
 * Shared content & metadata for the official Flumi Plus website
 * served at both gurt://flumiplus.com and https://flumiplus.com.
 */

const path = require('path');

const SITE_DOMAIN = 'flumiplus.com';
const SITE_HOSTS = ['flumiplus.com', 'www.flumiplus.com'];
const SITE_VERSION = '1.0.1';

const REPO_URL = 'https://github.com/windolinuma-dev/flumi-plus';
const RELEASE_URL = `${REPO_URL}/releases/tag/v${SITE_VERSION}`;
const RELEASE_DL_BASE = `${REPO_URL}/releases/download/v${SITE_VERSION}`;
const ACTIONS_RUN_URL = `${REPO_URL}/actions`;

function isSiteHost(host) {
  const h = String(host || '').trim().toLowerCase().replace(/\.$/, '').split(':')[0];
  return SITE_HOSTS.includes(h) || h.endsWith('.' + SITE_DOMAIN);
}

const RELEASE_ASSETS = [
  {
    id: 'win-nsis', os: 'windows', osLabel: 'Windows', arch: 'x64', recommended: true,
    name: 'NSIS 安装版（推荐）', file: `Flumi-Plus-${SITE_VERSION}-win-x64.exe`,
    size: '86.09 MiB', format: 'exe',
    desc: '标准安装向导，可自定义安装目录，自动创建桌面与开始菜单快捷方式。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-win-x64.exe`
  },
  {
    id: 'win-portable', os: 'windows', osLabel: 'Windows', arch: 'x64',
    name: '便携版 Portable', file: `Flumi-Plus-${SITE_VERSION}-win-x64-portable.exe`,
    size: '85.88 MiB', format: 'exe',
    desc: '免安装单文件，双击即运行，不写注册表，适合放在 U 盘随身携带。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-win-x64-portable.exe`
  },
  {
    id: 'mac-arm-dmg', os: 'mac', osLabel: 'macOS', arch: 'arm64', recommended: true,
    name: 'Apple 芯片 DMG（M 系列）', file: `Flumi-Plus-${SITE_VERSION}-mac-arm64.dmg`,
    size: '106.72 MiB', format: 'dmg',
    desc: '适用于 M1 / M2 / M3 / M4 等 Apple Silicon 芯片 Mac，拖入“应用程序”即可。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-mac-arm64.dmg`
  },
  {
    id: 'mac-arm-zip', os: 'mac', osLabel: 'macOS', arch: 'arm64',
    name: 'Apple 芯片 ZIP', file: `Flumi-Plus-${SITE_VERSION}-mac-arm64.zip`,
    size: '103.15 MiB', format: 'zip',
    desc: 'Apple Silicon 免镜像压缩包，解压后得到 Flumi Plus.app。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-mac-arm64.zip`
  },
  {
    id: 'mac-x64-dmg', os: 'mac', osLabel: 'macOS', arch: 'x64',
    name: 'Intel DMG（x64）', file: `Flumi-Plus-${SITE_VERSION}-mac-x64.dmg`,
    size: '111.53 MiB', format: 'dmg',
    desc: '适用于 Intel 处理器 Mac 的磁盘镜像。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-mac-x64.dmg`
  },
  {
    id: 'mac-x64-zip', os: 'mac', osLabel: 'macOS', arch: 'x64',
    name: 'Intel ZIP（x64）', file: `Flumi-Plus-${SITE_VERSION}-mac-x64.zip`,
    size: '107.98 MiB', format: 'zip',
    desc: 'Intel Mac 适用的 ZIP 压缩包。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-mac-x64.zip`
  },
  {
    id: 'linux-appimage', os: 'linux', osLabel: 'Linux', arch: 'x64', recommended: true,
    name: 'AppImage（通用免安装）', file: `Flumi-Plus-${SITE_VERSION}-linux-x86_64.AppImage`,
    size: '113.83 MiB', format: 'AppImage',
    desc: 'chmod +x 后直接运行，不依赖发行版包管理器。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-linux-x86_64.AppImage`
  },
  {
    id: 'linux-deb', os: 'linux', osLabel: 'Linux', arch: 'x64',
    name: 'Debian / Ubuntu (.deb)', file: `Flumi-Plus-${SITE_VERSION}-linux-amd64.deb`,
    size: '78.84 MiB', format: 'deb',
    desc: '适用于 Debian、Ubuntu 及其衍生发行版，自动处理系统依赖。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-linux-amd64.deb`
  },
  {
    id: 'linux-tar', os: 'linux', osLabel: 'Linux', arch: 'x64',
    name: 'tar.gz 压缩包', file: `Flumi-Plus-${SITE_VERSION}-linux-x64.tar.gz`,
    size: '107.91 MiB', format: 'tar.gz',
    desc: '已保留 Unix 0755 / chrome-sandbox 4755 权限的便携归档。',
    url: `${RELEASE_DL_BASE}/Flumi-Plus-${SITE_VERSION}-linux-x64.tar.gz`
  }
];

const FEATURES = [
  {
    key: 'chrome', tag: 'Chrome UI', color: '#3b82f6',
    title: '原汁原味的 Chrome 外壳',
    desc: '圆角 Omnibox 地址栏、多标签与固定标签、拖拽排序、书签栏与书签管理器、三点菜单、右键菜单、下载气泡、页面内查找（Ctrl+F）与打印。'
  },
  {
    key: 'gurt', tag: 'GURT 协议栈', color: '#06b6d4',
    title: '完整的 GURT:// 协议实现',
    desc: '纯 Node.js 实现 TCP → HANDSHAKE → 101 → TLS 1.3 (ALPN GURT/1.0) 三段式建连，支持长连接池、重定向、POST 上传、流式二进制资源。'
  },
  {
    key: 'lua', tag: 'Lua 5.3 + 原子 CSS', color: '#8b5cf6',
    title: '内置 Fengari Lua 与原子 CSS',
    desc: 'GURT 页面内直接运行 Lua 脚本与 gurt.* DOM API、协程 fetch、Canvas 2D、Tween 动画、Regex 与 Crumbs 持久化存储。'
  },
  {
    key: 'dns', tag: 'GURT DNS', color: '#10b981',
    title: '加密 DNS 与本地域名映射',
    desc: '通过 GURT 加密通道 POST /resolve-full 查询域名，内置本地 GURT DNS 服务器，支持自定义 A / CNAME / 通配符记录与多级回退。'
  },
  {
    key: 'devtools', tag: 'DevTools', color: '#f59e0b',
    title: '为 GURT 打造的开发者工具',
    desc: 'Flumi DevTools 提供 Lua REPL、Console 日志、Network 协议抓包与耗时分析、Security TLS 证书面板，也支持原生 Chromium DevTools。'
  },
  {
    key: 'cross', tag: '三平台 + 隐私', color: '#ec4899',
    title: '三合一跨平台与无痕模式',
    desc: '同一套代码覆盖 Windows、macOS（Intel / Apple Silicon）、Linux。支持独立内存分区无痕窗口、HTTP CONNECT / SOCKS5 代理与自定义根 CA。'
  }
];

const SCREENSHOTS = [
  { file: 'newtab-dark.png', title: 'Chrome 深色新标签页', desc: '经典圆角标签栏、居中 Omnibox、快捷方式与深色壁纸主题。' },
  { file: 'lua-lab.png', title: 'GURT Lua 实验室', desc: 'gurt://lua.web — DOM 操作、协程 fetch、Canvas 与 Crumbs 演示。' },
  { file: 'devtools-network.png', title: 'Network 协议抓包', desc: '查看 GURT 请求的报文头、响应状态码、TLS 信息与时序耗时。' },
  { file: 'devtools-security.png', title: 'DevTools Security 面板', desc: 'TLS 1.3、ALPN GURT/1.0、加密套件与证书信任链一目了然。' },
  { file: 'ringle-home.png', title: 'Ringle GURT 搜索', desc: 'gurt://search.web — 内置搜索引擎与本地实时页面索引。' },
  { file: 'dns-console.png', title: 'GURT DNS 控制台', desc: 'flumi://dns — 上游 DNS 探测、本地记录映射与缓存管理。' },
  { file: 'devtools-console.png', title: 'Lua REPL 控制台', desc: '在 DevTools 中直接向当前 GURT 页面发送 Lua 表达式。' },
  { file: 'settings.png', title: '网络与 DNS 设置', desc: '代理模式、证书信任、UA 模式、本地服务器端口均可配置。' },
  { file: 'newtab-light.png', title: 'Chrome 浅色经典外观', desc: '熟悉的浅灰标签栏与纯白新标签页，支持系统主题自动切换。' }
];

function staticDir(...parts) {
  return path.resolve(__dirname, 'static', ...parts);
}

function assetsDir(...parts) {
  return path.resolve(__dirname, '..', '..', '..', 'assets', ...parts);
}

module.exports = {
  SITE_DOMAIN, SITE_HOSTS, SITE_VERSION,
  REPO_URL, RELEASE_URL, RELEASE_DL_BASE, ACTIONS_RUN_URL,
  isSiteHost, RELEASE_ASSETS, FEATURES, SCREENSHOTS,
  staticDir, assetsDir
};
