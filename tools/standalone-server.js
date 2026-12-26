'use strict';

/**
 * Standalone GURT static site + optional local GURT DNS server.
 *
 * Usage:
 *   npm run server -- --dir ./my-site --port 4878 --host 0.0.0.0 --domain my.web
 *   node tools/standalone-server.js --dir ./dist --port 4878 --dns-port 14878 --domain local.web
 *
 * Options:
 *   --dir <path>        Static directory to serve (default: ./site or cwd)
 *   --port <number>     GURT listen port (default: 4878, auto-increments if busy)
 *   --host <ip>         Bind address (default: 0.0.0.0)
 *   --domain <domain>   Virtual host domain used in DNS record (default: local.web)
 *   --dns-port <number> Local GURT DNS port (default: 14878; pass 0 to disable DNS)
 *   --cert <file>       Custom TLS certificate PEM path
 *   --key <file>        Custom TLS private key PEM path
 */

const fs = require('fs');
const path = require('path');
const { GurtServer } = require('../src/main/gurt/server');
const { GurtDnsServer } = require('../src/main/gurt/dns-server');
const { CertificateStore } = require('../src/main/gurt/certs');

const MIME_EXTRA = {
  '.lua': 'text/plain; charset=utf-8',
  '.gurt': 'text/html; charset=utf-8',
  '.gcss': 'text/css; charset=utf-8'
};

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) out[a.slice(2, eq)] = a.slice(eq + 1);
      else {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) { out[a.slice(2)] = next; i++; }
        else out[a.slice(2)] = true;
      }
    }
  }
  return out;
}

const SAMPLE_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Flumi Plus GURT Site</title>
  <icon src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='28' fill='%231a73e8'/%3E%3C/svg%3E">
</head>
<body style="min-h-screen flex flex-col items-center justify-center gap-6 bg-[#f8fafc] p-8">
  <div style="flex flex-col items-center gap-3 p-8 bg-white rounded-2xl shadow-lg max-w-xl w-full">
    <h1 style="text-3xl font-bold text-[#1a73e8] m-0">Hello, GURT!</h1>
    <p style="text-gray-600 text-center m-0">这是 Flumi Plus 独立 GURT 服务器提供的示例页面。</p>
    <separator style="w-full my-2"></separator>
    <div style="flex flex-row items-center gap-3">
      <button id="hello-btn" style="px-4 py-2 bg-[#1a73e8] text-white rounded-lg cursor-pointer">点我运行 Lua</button>
      <span id="hello-out" style="text-gray-700 font-medium">Lua 就绪</span>
    </div>
  </div>
  <script>
    gurt.select('#hello-btn'):on('click', function()
      local cur = tonumber(gurt.select('#hello-out').text:match('%d+') or '0') + 1
      gurt.select('#hello-out').text = 'Hello #' .. tostring(cur)
    )
  </script>
</body>
</html>`;

async function startStandaloneServer(options = {}) {
  const projectRoot = path.resolve(__dirname, '..');
  const certStore = options.certificateStore || new CertificateStore({
    appDataDir: options.appDataDir || path.join(projectRoot, '.standalone-data'),
    includeLocalDevCA: true
  });

  const dir = path.resolve(options.dir || process.cwd());
  let key = options.key;
  let cert = options.cert;
  if (key && fs.existsSync(key)) key = fs.readFileSync(key);
  else key = undefined;
  if (cert && fs.existsSync(cert)) cert = fs.readFileSync(cert);
  else cert = undefined;
  if (!key || !cert) {
    const creds = certStore.loadDevServerCredentials();
    key = key || creds.key;
    cert = cert || creds.cert;
  }

  const server = new GurtServer({ key, cert, allowFallbackPort: true });
  server.get('/__gurt_status', (_req, res) => res.json({
    ok: true, server: 'Flumi Plus Standalone GURT Server', dir, time: Date.now()
  }));

  const hasIndex = fs.existsSync(path.join(dir, 'index.html')) || fs.existsSync(path.join(dir, 'index.gurt'));
  if (fs.existsSync(dir) && fs.statSync(dir).isDirectory() && hasIndex) {
    if (fs.existsSync(path.join(dir, 'index.gurt')) && !fs.existsSync(path.join(dir, 'index.html'))) {
      server.get('/', (_req, res) => {
        res.header('content-type', 'text/html; charset=utf-8');
        res.send(fs.readFileSync(path.join(dir, 'index.gurt')));
      });
    }
    server.staticDir('/', dir);
    // Support extensionless /subpage -> /subpage.html
    server.use((req, res, next) => {
      const clean = (req.path || '/').replace(/\/+$/, '');
      if (clean && !path.extname(clean)) {
        const candidate = path.join(dir, clean.slice(1) + '.html');
        if (candidate.startsWith(dir) && fs.existsSync(candidate)) {
          res.header('content-type', 'text/html; charset=utf-8');
          return res.send(fs.readFileSync(candidate));
        }
      }
      return next();
    });
  } else {
    server.get('/', (_req, res) => res.header('content-type', 'text/html; charset=utf-8').send(SAMPLE_HTML));
  }
  // Catch-all routes (registered in `routes` after specific routes; `use` middlewares always run first)
  server.route('*', '*', (req, res, next) => {
    if ((req.method === 'GET' || req.method === 'HEAD') && !String(req.headers.accept || '').includes('application/json')) {
      const indexFile = path.join(dir, 'index.html');
      if (fs.existsSync(indexFile) && !(req.path || '').startsWith('/api/') && !path.extname(req.path || '')) {
        res.header('content-type', 'text/html; charset=utf-8');
        return res.send(fs.readFileSync(indexFile));
      }
    }
    return next();
  });
  server.route('*', '*', (_req, res) => {
    res.status(404).header('content-type', 'text/html; charset=utf-8').html(
      `<html><body style="p-10 font-sans"><h2 style="text-2xl font-bold">404 — GURT 路径不存在</h2><p style="mt-2 text-gray-600">目录: ${dir.replace(/</g, '&lt;')}</p><p><a href="/">返回首页</a></p></body></html>`
    );
  });

  const host = options.host || '0.0.0.0';
  const listenPort = options.port !== undefined && options.port !== null ? Number(options.port) : 4878;
  const listenRes = await server.listen(listenPort, host, { allowFallbackPort: options.allowFallbackPort !== false });
  void MIME_EXTRA;

  const domain = String(options.domain || 'local.web').toLowerCase();
  const dnsPort = options.dnsPort !== undefined ? Number(options.dnsPort) : 14878;
  let dnsServer = null;
  if (dnsPort > 0) {
    dnsServer = new GurtDnsServer({
      certificateStore: certStore,
      upstreamDnsServer: options.upstreamDnsServer || '135.125.163.131:4878',
      getLocalRecords: () => Object.assign({}, options.records || {}, {
        [domain]: '127.0.0.1',
        ['*.local']: '127.0.0.1'
      })
    });
    try { await dnsServer.listen(dnsPort, '127.0.0.1'); }
    catch (e) { dnsServer = null; if (options.strictDns) throw e; }
  }

  return {
    server,
    dnsServer,
    port: listenRes.port,
    host: listenRes.host,
    dir,
    domain,
    dnsPort: dnsServer ? dnsServer.port : 0,
    async close() {
      if (dnsServer) await dnsServer.close();
      await server.close();
    }
  };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node tools/standalone-server.js [--dir <dir>] [--port 4878] [--host 0.0.0.0] [--domain local.web] [--dns-port 14878] [--cert x.pem --key x.key]');
    process.exit(0);
  }
  startStandaloneServer({
    dir: args.dir,
    port: args.port !== undefined ? Number(args.port) : 4878,
    host: args.host,
    domain: args.domain,
    dnsPort: args['dns-port'] !== undefined ? Number(args['dns-port']) : undefined,
    cert: args.cert,
    key: args.key
  }).then((inst) => {
    console.log('');
    console.log('  Flumi Plus — 独立 GURT 服务器已启动');
    console.log('  ───────────────────────────────────────────────────────');
    console.log(`  本地直连:   gurt://127.0.0.1:${inst.port}`);
    console.log(`  本机回环:   gurt://localhost:${inst.port !== 4878 ? inst.port : ''}`);
    console.log(`  网站目录:   ${inst.dir}`);
    if (inst.dnsPort) {
      console.log(`  本地 DNS:   127.0.0.1:${inst.dnsPort}  (${inst.domain} -> 127.0.0.1)`);
      console.log(`  浏览器访问: gurt://${inst.domain}${inst.port !== 4878 ? ':' + inst.port : ''}（在 flumi://settings 添加本地 DNS 记录或自定义 DNS 服务器指向 127.0.0.1:${inst.dnsPort}）`);
    }
    console.log('');
    console.log('  按 Ctrl+C 停止服务');
    const shutdown = async () => { try { await inst.close(); } finally { process.exit(0); } };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }).catch((err) => {
    console.error('启动失败:', err);
    process.exit(1);
  });
}

module.exports = { startStandaloneServer, parseArgs };
