'use strict';

const fs = require('fs');
const path = require('path');
const tls = require('tls');

const TRUSTED_CA_FILES = ['gurted-ca.crt', 'arson-ca.crt'];

function readIfExists(p) {
  try { return fs.readFileSync(p); } catch { return null; }
}

/**
 * Resolves asset paths both in development and inside packaged asar archives.
 */
function getAssetDir(...parts) {
  // When packaged, __dirname is .../app.asar/src/main/gurt -> root is ../../..
  const appRoot = path.resolve(__dirname, '..', '..', '..');
  return path.join(appRoot, ...parts);
}

class CertificateStore {
  constructor(options = {}) {
    this.appDataDir = options.appDataDir || null;
    this.includeLocalDevCA = options.includeLocalDevCA !== false;
    this.userCaPems = new Map(); // id -> { name, pem, addedAt }
    this.userCaFile = this.appDataDir ? path.join(this.appDataDir, 'custom-cas.json') : null;
    this.loadUserCAs();
  }

  loadUserCAs() {
    if (!this.userCaFile) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.userCaFile, 'utf8'));
      for (const entry of data) {
        if (entry && entry.id && entry.pem) {
          this.userCaPems.set(entry.id, entry);
        }
      }
    } catch {}
  }

  saveUserCAs() {
    if (!this.userCaFile) return;
    try {
      fs.mkdirSync(path.dirname(this.userCaFile), { recursive: true });
      fs.writeFileSync(this.userCaFile, JSON.stringify(Array.from(this.userCaPems.values()), null, 2), 'utf8');
    } catch {}
  }

  addUserCA(name, pem) {
    if (!pem || !pem.includes('BEGIN CERTIFICATE')) {
      throw new Error('File does not contain a valid PEM certificate (-----BEGIN CERTIFICATE-----)');
    }
    // Validate with Node crypto X509Certificate
    const { X509Certificate } = require('crypto');
    const cert = new X509Certificate(pem);
    const id = cert.fingerprint256 || String(Date.now());
    const entry = { id, name: name || cert.subject.split('\n')[0] || id, pem, addedAt: Date.now(), subject: cert.subject, issuer: cert.issuer, validTo: cert.validTo };
    this.userCaPems.set(id, entry);
    this.saveUserCAs();
    return entry;
  }

  removeUserCA(id) {
    this.userCaPems.delete(id);
    this.saveUserCAs();
  }

  getUserCAList() {
    return Array.from(this.userCaPems.values()).map(e => ({
      id: e.id, name: e.name, subject: e.subject, issuer: e.issuer, validTo: e.validTo
    }));
  }

  getBuiltinCAs() {
    const list = [];
    for (const file of TRUSTED_CA_FILES) {
      const pem = readIfExists(getAssetDir('assets', file));
      if (pem) list.push({ id: file, name: file.replace(/\.crt$/, ''), pem: pem.toString('utf8'), builtin: true });
    }
    if (this.includeLocalDevCA) {
      const devPem = readIfExists(getAssetDir('assets', 'dev-certs', 'dev-ca.crt'));
      if (devPem) list.push({ id: 'flumi-dev-ca', name: 'FlumiPlus Local Dev CA (loopback only)', pem: devPem.toString('utf8'), builtin: true, localDev: true });
    }
    return list;
  }

  getCACertsArray() {
    const pems = [];
    // System root certificates (loaded by OpenSSL automatically when ca is not set, but since we pass ca we include them explicitly)
    for (const root of tls.rootCertificates) pems.push(root);
    for (const b of this.getBuiltinCAs()) pems.push(b.pem);
    for (const u of this.userCaPems.values()) pems.push(u.pem);
    return pems;
  }

  getCertInfoList() {
    const { X509Certificate } = require('crypto');
    const out = [];
    for (const b of this.getBuiltinCAs()) {
      try {
        const x = new X509Certificate(b.pem);
        out.push({ id: b.id, name: b.name, subject: x.subject, issuer: x.issuer, validFrom: x.validFrom, validTo: x.validTo, fingerprint: x.fingerprint256, builtin: true, localDev: !!b.localDev });
      } catch {}
    }
    return out;
  }

  loadDevServerCredentials() {
    const key = readIfExists(getAssetDir('assets', 'dev-certs', 'dev-server.key'));
    const cert = readIfExists(getAssetDir('assets', 'dev-certs', 'dev-server.crt'));
    if (!key || !cert) throw new Error('Built-in dev server TLS credentials not found');
    return { key, cert };
  }
}

module.exports = { CertificateStore };
