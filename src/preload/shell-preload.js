'use strict';

const { contextBridge, ipcRenderer, clipboard, webUtils } = require('electron');

const INVOKE_CHANNELS = new Set([
  'settings:get', 'settings:set', 'settings:update',
  'bookmarks:list', 'bookmarks:add', 'bookmarks:remove', 'bookmarks:update', 'bookmarks:toggle',
  'history:list', 'history:add', 'history:remove', 'history:clear',
  'downloads:list', 'downloads:clear', 'downloads:open', 'downloads:openPath', 'downloads:showInFolder', 'downloads:cancel',
  'dns:status', 'dns:records:get', 'dns:records:set', 'dns:records:add', 'dns:records:remove',
  'dns:resolveTest', 'dns:cache:clear', 'dns:cache:list', 'dns:upstream:test', 'dns:mode:set',
  'localserver:status', 'localserver:restart', 'localserver:toggle',
  'certs:list', 'certs:importDialog', 'certs:importPem', 'certs:remove', 'certs:bypass:list', 'certs:bypass:clear',
  'app:version', 'app:openExternal', 'app:openPath', 'shell:openExternal', 'shell:openPath', 'dialog:chooseDirectory',
  'search:index:clear',
  'win:minimize', 'win:maximize', 'win:close', 'win:isMaximized', 'win:new',
  'tab:securityInfo', 'lua:eval', 'devtools:openNative', 'network:log', 'network:clear'
]);

const SEND_CHANNELS = new Set([
  'shell:tab-event', 'shell:print'
]);

const ON_CHANNELS = new Set([
  'shortcut', 'downloads:event', 'settings:changed', 'context-menu', 'guest-context-menu',
  'network-event', 'smoke:command', 'window:maximize-changed'
]);

contextBridge.exposeInMainWorld('chromeApi', {
  platform: process.platform,
  versions: {
    electron: process.versions.electron || '',
    chrome: process.versions.chrome || '',
    node: process.versions.node || ''
  },
  invoke(channel, ...args) {
    if (!INVOKE_CHANNELS.has(channel)) return Promise.reject(new Error('IPC invoke not allowed: ' + channel));
    return ipcRenderer.invoke(channel, ...args);
  },
  send(channel, ...args) {
    if (!SEND_CHANNELS.has(channel)) return;
    ipcRenderer.send(channel, ...args);
  },
  on(channel, callback) {
    if (!ON_CHANNELS.has(channel) || typeof callback !== 'function') return () => {};
    const handler = (_event, ...args) => {
      try { callback(...args); } catch (e) { console.error('chromeApi listener error:', e); }
    };
    ipcRenderer.on(channel, handler);
    return () => { ipcRenderer.removeListener(channel, handler); };
  },
  clipboard: {
    writeText: (text) => { try { clipboard.writeText(String(text || '')); } catch {} },
    readText: () => { try { return clipboard.readText(); } catch { return ''; } }
  }
});
