#!/usr/bin/env node
'use strict';

/**
 * Cross-platform launcher for the real GUI smoke test (FLUMI_SMOKE=1).
 *
 * Usage:
 *   node scripts/run-smoke.js                                  # dev Electron against project root
 *   node scripts/run-smoke.js --bin "release/win-unpacked/Flumi Plus.exe" --out test/screenshots-pkg
 *
 * Optional flags:
 *   --bin <path>       Packaged executable to test (default: local electron binary + '.')
 *   --out <dir>        Screenshot output directory (default: test/screenshots)
 *   --result <file>    JSON report path (default: test/smoke-result.json)
 *   --userdata <dir>   Isolated userData directory (default: fresh temp dir under test/)
 *   --keep-screenshots Do not clean PNG files in the output directory before running
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const root = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const out = { extra: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--keep-screenshots') out.keepScreenshots = true;
    else if (a === '--bin') out.bin = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--result') out.result = argv[++i];
    else if (a === '--userdata') out.userdata = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
    else out.extra.push(a);
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace('/**', '').replace(/^\s*\*\s?/gm, ''));
  process.exit(0);
}

const outDir = path.resolve(root, opts.out || 'test/screenshots');
const resultPath = path.resolve(root, opts.result || 'test/smoke-result.json');
const userdataDir = path.resolve(root, opts.userdata || path.join('test', '.tmp-userdata-smoke-' + process.pid));

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(userdataDir, { recursive: true });
fs.rmSync(resultPath, { force: true });

if (!opts.keepScreenshots) {
  for (const f of fs.readdirSync(outDir)) {
    if (f.endsWith('.png')) fs.rmSync(path.join(outDir, f), { force: true });
  }
}

let cmd;
let args;
if (opts.bin) {
  cmd = path.resolve(root, opts.bin);
  args = ['--no-sandbox', '--disable-gpu', ...opts.extra];
} else {
  cmd = require('electron'); // resolves to electron executable path string
  args = [root, '--no-sandbox', '--disable-gpu', ...opts.extra];
}

const env = Object.assign({}, process.env, {
  FLUMI_SMOKE: '1',
  FLUMI_USER_DATA_DIR: userdataDir,
  FLUMI_SMOKE_OUT: outDir,
  FLUMI_SMOKE_RESULT: resultPath
});

console.log('[smoke] launching:', cmd, args.join(' '));
const child = spawn(cmd, args, { env, stdio: 'inherit' });
child.on('error', (err) => {
  console.error('[smoke] failed to start application:', err);
  process.exit(1);
});
child.on('exit', (code) => {
  let report = null;
  try { report = JSON.parse(fs.readFileSync(resultPath, 'utf8')); } catch (_) {}
  if (report) {
    const passed = report.steps.filter(s => s.ok).length;
    console.log(`[smoke] packaged=${report.packaged} passed=${passed}/${report.steps.length} consoleErrors=${report.consoleErrors.length}`);
    for (const s of report.steps) {
      console.log(`  ${s.ok ? 'PASS' : 'FAIL'} ${s.name}${s.error ? ' — ' + s.error : ''}`);
    }
    console.log('[smoke] report:', resultPath);
  } else {
    console.error('[smoke] no JSON report generated at', resultPath);
  }
  const ok = code === 0 && report && report.ok && report.steps.every(s => s.ok);
  try { fs.rmSync(userdataDir, { recursive: true, force: true }); } catch (_) {}
  process.exit(ok ? 0 : (code || 1));
});
