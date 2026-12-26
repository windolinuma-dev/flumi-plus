'use strict';

/**
 * Flumi Plus 官方网站双协议独立服务器（GURT + HTTPS）。
 *
 * 本机默认使用内置 flumiplus.com 开发证书（由 FlumiPlus Local Dev CA 签发，SAN 含 flumiplus.com / *.flumiplus.com）：
 *   npm run site
 *   node tools/flumiplus-site-server.js --gurt-port 4878 --https-port 18443
 *
 * 公网部署（Let's Encrypt 等正式 CA 证书）：
 *   sudo node tools/flumiplus-site-server.js \
 *     --bind 0.0.0.0 --gurt-port 4878 --https-port 443 \
 *     --cert /etc/letsencrypt/live/flumiplus.com/fullchain.pem \
 *     --key /etc/letsencrypt/live/flumiplus.com/privkey.pem
 *
 * 也可 require 本文件调用 startDualSiteServer(options) 进行编程式启动或单元测试。
 */

const fs = require('fs');
const https = require('https');
const { GurtServer } = require('../src/main/gurt/server');
const {
  dispatchSiteRequest,
  createGurtSiteMiddleware,
  createNodeSiteListener,
  loadSiteCredentials
} = require('../src/main/site/handler');
const { SITE_DOMAIN, SITE_VERSION } = require('../src/main/site/data');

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

function printHelp() {
  console.log(`Flumi Plus 官方网站双协议服务器 (v${SITE_VERSION})

用法:
  node tools/flumiplus-site-server.js [选项]

选项:
  --bind <ip>          监听地址（默认 127.0.0.1；公网部署用 0.0.0.0）
  --gurt-port <port>   GURT 端口（默认 4878，被占用时自动尝试邻近端口）
  --https-port <port>  HTTPS 端口（默认 18443；公网部署传 443）
  --domain <domain>    主域名（默认 flumiplus.com）
  --cert <file>        TLS 证书 PEM 路径（GURT 与 HTTPS 默认共用）
  --key <file>         TLS 私钥 PEM 路径
  --gurt-cert <file>   单独指定 GURT 证书 PEM 路径（可选）
  --gurt-key <file>    单独指定 GURT 私钥 PEM 路径（可选）
  -h, --help           显示帮助

说明:
  - 本机默认使用项目内置证书（由 FlumiPlus Local Dev CA 签发，仅 Flumi Plus 浏览器信任）。
  - 公网访问请通过 --cert / --key 传入 Let's Encrypt 等公共 CA 签发的证书。
`);
}

function readPem(explicitPem, filePath, fallbackBuf) {
  if (explicitPem) return Buffer.isBuffer(explicitPem) ? explicitPem : Buffer.from(String(explicitPem));
  if (filePath) return fs.readFileSync(filePath);
  return fallbackBuf;
}

/**
 * Start GURT + HTTPS servers for the official website.
 * @param {object} options
 *   bind, gurtPort, httpsPort, domain, allowGurtFallback,
 *   cert/key (PEM string/Buffer) or certPath/keyPath,
 *   gurtCert/gurtKey or gurtCertPath/gurtKeyPath
 */
async function startDualSiteServer(options = {}) {
  const bind = options.bind || options.host || '127.0.0.1';
  const domain = String(options.domain || SITE_DOMAIN).toLowerCase();

  const localCreds = (!options.cert && !options.certPath && !options.key && !options.keyPath)
    ? loadSiteCredentials() : { key: null, cert: null };

  const cert = readPem(options.cert, options.certPath, localCreds.cert);
  const key = readPem(options.key, options.keyPath, localCreds.key);
  const gurtCert = readPem(options.gurtCert, options.gurtCertPath, cert);
  const gurtKey = readPem(options.gurtKey, options.gurtKeyPath, key);

  // 1. GURT server
  const gurtServer = new GurtServer({
    key: gurtKey,
    cert: gurtCert,
    allowFallbackPort: options.allowGurtFallback !== false
  });
  gurtServer.use(createGurtSiteMiddleware());
  // Standalone convenience: also serve the site when accessed via IP / custom host header
  gurtServer.use(async (req, res, next) => {
    if (res._sent) return next();
    const out = dispatchSiteRequest({
      method: req.method,
      path: req.path,
      query: req.query || {},
      headers: req.headers || {},
      body: req.body,
      host: req.host || domain,
      protocol: 'gurt',
      tls: { protocol: 'TLSv1.3', alpn: req.alpn || 'GURT/1.0', verified: true }
    });
    res.status(out.status).headers(out.headers).send(out.body);
  });

  const gurtPortPref = options.gurtPort !== undefined ? Number(options.gurtPort) : 4878;
  await gurtServer.listen(gurtPortPref, bind, { allowFallbackPort: gurtPortPref !== 0 && options.allowGurtFallback !== false });

  // 2. HTTPS server
  const httpsServer = https.createServer({
    key,
    cert,
    minVersion: 'TLSv1.3',
    maxVersion: 'TLSv1.3',
    ALPNProtocols: ['http/1.1']
  }, createNodeSiteListener({ protocol: 'https', forceProtocol: 'https' }));

  await new Promise((resolve, reject) => {
    const onErr = (err) => { reject(err); };
    httpsServer.once('error', onErr);
    httpsServer.listen(options.httpsPort !== undefined ? Number(options.httpsPort) : 18443, bind, () => {
      httpsServer.off('error', onErr);
      httpsServer.on('error', (e) => console.error('[flumiplus-site] HTTPS server error:', e.message));
      resolve();
    });
  });

  const gurtPort = gurtServer.port;
  const httpsPort = httpsServer.address().port;
  let closed = false;

  return {
    gurtServer,
    httpsServer,
    gurtPort,
    httpsPort,
    domain,
    async close() {
      if (closed) return;
      closed = true;
      try { if (httpsServer.closeAllConnections) httpsServer.closeAllConnections(); } catch (_) {}
      await Promise.all([
        new Promise((resolve) => { try { httpsServer.close(() => resolve()); } catch (_) { resolve(); } }),
        gurtServer.close()
      ]);
    }
  };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  startDualSiteServer({
    bind: args.bind || '127.0.0.1',
    gurtPort: args['gurt-port'] !== undefined ? Number(args['gurt-port']) : 4878,
    httpsPort: args['https-port'] !== undefined ? Number(args['https-port']) : 18443,
    domain: args.domain || SITE_DOMAIN,
    certPath: args.cert,
    keyPath: args.key,
    gurtCertPath: args['gurt-cert'],
    gurtKeyPath: args['gurt-key']
  }).then((inst) => {
    console.log('');
    console.log('  ╔══════════════════════════════════════════════════════════════╗');
    console.log('  ║          Flumi Plus 官方网站 · 双协议服务器已启动            ║');
    console.log('  ╚══════════════════════════════════════════════════════════════╝');
    console.log('');
    console.log(`  GURT  : gurt://${inst.domain}/   (监听 ${args.bind || '127.0.0.1'}:${inst.gurtPort}, TLS 1.3 / ALPN GURT/1.0)`);
    console.log(`  HTTPS : https://${inst.domain}/  (监听 ${args.bind || '127.0.0.1'}:${inst.httpsPort}, TLS 1.3)`);
    console.log('');
    if ((args.bind || '127.0.0.1') === '127.0.0.1') {
      console.log('  本机提示：');
      console.log(`  - 在 Flumi Plus 浏览器地址栏直接输入 gurt://${inst.domain} 或 https://${inst.domain} 即可打开（浏览器已内置站点服务，无需运行本脚本）。`);
      console.log('  - 若用 curl 测试本独立服务器，请指定端口，例如：');
      console.log(`      curl --cacert assets/dev-certs/dev-ca.crt https://${inst.domain}:${inst.httpsPort}/ --resolve ${inst.domain}:${inst.httpsPort}:127.0.0.1`);
      console.log('  - 公网部署请添加 --bind 0.0.0.0 --https-port 443 及 --cert/--key（Let\'s Encrypt 证书）。');
    } else {
      console.log('  公网提示：请确保 DNS A 记录指向本机公网 IP，并放行防火墙/安全组端口 ' + inst.gurtPort + '、' + inst.httpsPort + '。');
    }
    console.log('');

    let stopping = false;
    const shutdown = () => {
      if (stopping) return;
      stopping = true;
      console.log('正在关闭双协议服务器…');
      inst.close().then(() => process.exit(0)).catch(() => process.exit(0));
      setTimeout(() => process.exit(0), 3000).unref();
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }).catch((err) => {
    console.error('启动 Flumi Plus 网站服务器失败:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}

module.exports = { startDualSiteServer, parseArgs };
