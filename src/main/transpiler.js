'use strict';

const { parse } = require('node-html-parser');
const { smartSplit, isUtilityClass, transformStylesheet, buildUtilityClassCss, parseInlineGurtStyle } = require('./css-utils');
const { resolveGurtUrl } = require('./gurt/client');

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}

/**
 * Pre-close GURT-specific non-HTML-void tags that are written without closing tags
 * (e.g. `<icon src="...">`, `<separator>`, `<font name="..." src="..." />`).
 */
function normalizeGurtMarkupSource(html) {
  let s = String(html || '');
  // <icon ...> not self-closed -> make self-closing (never has children in GURT)
  s = s.replace(/<icon\b([^>]*?)(?<!\/)\s*>/gi, (m, attrs) => `<icon${attrs} />`);
  // <separator ...> not self-closed -> make self-closing
  s = s.replace(/<separator\b([^>]*?)(?<!\/)\s*>/gi, (m, attrs) => `<separator${attrs} />`);
  // <font name="..." src="..." ...> definition -> self-closing (avoid breaking HTML4 font tags without src)
  s = s.replace(/<font\b([^>]*?\bsrc\s*=\s*[^>]*)>/gi, (m, attrs) => {
    if (/\/>$/.test(m)) return m;
    return `<font${attrs.replace(/\s*\/\s*$/, '')} />`;
  });
  return s;
}

function getGurtBaseCss() {
  return `
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  color: #111827;
  background-color: #ffffff;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", "PingFang SC", "Microsoft YaHei", Arial, sans-serif;
  font-size: 16px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
h1 { font-size: 48px; font-weight: 700; line-height: 1.15; margin: 0 0 0.45em; }
h2 { font-size: 36px; font-weight: 700; line-height: 1.2; margin: 0 0 0.45em; }
h3 { font-size: 30px; font-weight: 700; line-height: 1.25; margin: 0 0 0.45em; }
h4 { font-size: 24px; font-weight: 700; line-height: 1.3; margin: 0 0 0.45em; }
h5 { font-size: 20px; font-weight: 700; line-height: 1.35; margin: 0 0 0.4em; }
h6 { font-size: 16px; font-weight: 700; line-height: 1.4; margin: 0 0 0.4em; }
p { margin: 0 0 12px; }
a { color: #1a0dab; text-decoration: underline; cursor: pointer; }
a:hover { color: #1e40af; }
button, input[type="submit"], input[type="button"], input[type="reset"] {
  background-color: #1b1b1b;
  color: #ffffff;
  border: none;
  border-radius: 6px;
  padding: 6px 12px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.1s ease;
}
button:hover, input[type="submit"]:hover { background-color: #2a2a2a; }
button:active, input[type="submit"]:active { background-color: #101010; }
button[disabled], input[disabled], select[disabled], textarea[disabled] { opacity: 0.5; cursor: not-allowed; }
input:not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="range"]):not([type="color"]), select, textarea {
  font-family: inherit;
  font-size: 14px;
  line-height: 1.4;
  color: #111827;
  background-color: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 6px 10px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
input:focus, select:focus, textarea:focus { outline: none; border-color: #3b82f6; box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.2); }
input[type="checkbox"], input[type="radio"] { accent-color: #2563eb; cursor: pointer; }
textarea { min-height: 72px; resize: vertical; }
ul, ol { margin: 0 0 12px; padding-left: 28px; }
ol[type="zero-lead"] { list-style: none; counter-reset: gurt-ol; }
ol[type="zero-lead"] > li::before { counter-increment: gurt-ol; content: counter(gurt-ol, decimal-leading-zero) ". "; font-variant-numeric: tabular-nums; }
ol[type="lower-alpha"] { list-style-type: lower-alpha; }
ol[type="upper-alpha"] { list-style-type: upper-alpha; }
ol[type="lower-roman"] { list-style-type: lower-roman; }
ol[type="upper-roman"] { list-style-type: upper-roman; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.88em; background-color: #f1f5f9; color: #0f172a; padding: 2px 5px; border-radius: 4px; }
pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background-color: #0f172a; color: #e2e8f0; padding: 14px 16px; border-radius: 8px; overflow-x: auto; font-size: 13px; line-height: 1.55; margin: 0 0 14px; }
pre code { background: transparent; color: inherit; padding: 0; font-size: inherit; }
mark { background-color: #fef08a; color: inherit; padding: 0 2px; border-radius: 2px; }
img { max-width: 100%; height: auto; }
svg { max-width: 100%; }
table { border-collapse: collapse; margin: 0 0 14px; }
th, td { border: 1px solid #e2e8f0; padding: 8px 12px; text-align: left; }
th { background-color: #f8fafc; font-weight: 600; }
blockquote { border-left: 4px solid #cbd5e1; margin: 0 0 14px; padding: 4px 16px; color: #475569; }
.gurt-sep-h { display: block; border: 0; border-top: 1px solid #d1d5db; margin: 12px 0; width: 100%; height: 0; background: none; }
.gurt-sep-v { display: inline-block; border: 0; border-left: 1px solid #d1d5db; width: 0; min-height: 1.2em; align-self: stretch; margin: 0 8px; vertical-align: middle; background: none; }
script[type="gurt-lua"] { display: none !important; }
`;
}

const BOOL_ATTRS = ['checked', 'disabled', 'readonly', 'multiple', 'required', 'selected', 'autofocus', 'hidden', 'controls', 'loop', 'autoplay', 'muted'];

function normalizeBooleanAttrs(el) {
  for (const attr of BOOL_ATTRS) {
    const val = el.getAttribute(attr);
    if (val === undefined || val === null) continue;
    const low = String(val).trim().toLowerCase();
    if (low === 'false' || low === '0' || low === 'off' || low === 'no') el.removeAttribute(attr);
    else el.setAttribute(attr, '');
  }
}

/**
 * Transpile a GURT HTML document into standard Chromium HTML.
 * - style="..." token lists become class tokens (utilities + custom classes).
 * - Utility classes are emitted into a generated stylesheet so CSS cascade, pseudo classes,
 *   classList and dynamic Lua DOM creation all behave natively.
 * - <script> becomes <script type="gurt-lua"> for our preload Fengari runtime.
 */
async function transpileGurtHtml(htmlString, pageUrl, fetchTextFn, options = {}) {
  const cleanSrc = normalizeGurtMarkupSource(htmlString);
  const root = parse(cleanSrc, { lowerCaseTagName: true, parseNoneClosedTags: true, comment: false });

  const customFonts = [];
  const fontFaces = [];
  const stylesheetBlocks = [];
  const styleLinks = [];
  const headExtras = [];
  let title = '';
  let iconUrl = '';
  let themeColor = '';

  // Title
  const titleEl = root.querySelector('title');
  if (titleEl) { title = titleEl.text; titleEl.remove(); }

  // Icons: <icon src="..."> or <link rel="icon" href="...">
  for (const ic of root.querySelectorAll('icon')) {
    const src = ic.getAttribute('src') || ic.getAttribute('href');
    if (src) iconUrl = resolveGurtUrl(pageUrl, src);
    ic.remove();
  }
  for (const lk of root.querySelectorAll('link')) {
    const rel = (lk.getAttribute('rel') || '').toLowerCase();
    if (rel.includes('icon')) {
      iconUrl = iconUrl || resolveGurtUrl(pageUrl, lk.getAttribute('href') || '');
      lk.remove();
    } else if (rel === 'stylesheet') {
      const href = lk.getAttribute('href');
      if (href) styleLinks.push(resolveGurtUrl(pageUrl, href));
      lk.remove();
    }
  }

  // Fonts: <font name="..." src="..." weight="...">
  for (const f of root.querySelectorAll('font')) {
    const name = f.getAttribute('name');
    const src = f.getAttribute('src');
    if (name && src) {
      const fam = String(name).trim();
      customFonts.push(fam.toLowerCase());
      const fmtSrc = resolveGurtUrl(pageUrl, src);
      const weight = f.getAttribute('weight') || '400';
      const ext = (src.split('?')[0].split('#')[0].split('.').pop() || '').toLowerCase();
      const formatHint = ext === 'woff2' ? " format('woff2')" : ext === 'woff' ? " format('woff')" : ext === 'ttf' ? " format('truetype')" : ext === 'otf' ? " format('opentype')" : '';
      fontFaces.push(`@font-face { font-family: ${JSON.stringify(fam)}; src: url(${JSON.stringify(fmtSrc)})${formatHint}; font-weight: ${weight}; font-display: swap; }`);
    }
    f.remove();
  }

  // Meta tags
  for (const meta of root.querySelectorAll('meta')) {
    const name = (meta.getAttribute('name') || '').toLowerCase();
    const charset = meta.getAttribute('charset');
    if (name === 'theme-color') themeColor = meta.getAttribute('content') || '';
    if (name === 'viewport' || name === 'description') { headExtras.push(meta.outerHTML); meta.remove(); }
    else if (charset) { headExtras.push(meta.outerHTML); meta.remove(); }
    else meta.remove();
  }

  // Inline styles (GURT style syntax) and external <style src="...">
  const styleJobs = [];
  for (const st of root.querySelectorAll('style')) {
    const src = st.getAttribute('src');
    const inlineCss = st.rawText || st.innerHTML || '';
    st.remove();
    if (src) {
      const absUrl = resolveGurtUrl(pageUrl, src);
      styleJobs.push(
        Promise.resolve(typeof fetchTextFn === 'function' ? fetchTextFn(absUrl) : null)
          .then(txt => { if (txt) stylesheetBlocks.push(transformStylesheet(String(txt), customFonts)); })
          .catch(() => {})
      );
    } else if (inlineCss.trim()) {
      stylesheetBlocks.push(transformStylesheet(inlineCss, customFonts));
    }
  }
  for (const href of styleLinks) {
    styleJobs.push(
      Promise.resolve(typeof fetchTextFn === 'function' ? fetchTextFn(href) : null)
        .then(txt => { if (txt) stylesheetBlocks.push(transformStylesheet(String(txt), customFonts)); })
        .catch(() => {})
    );
  }

  // Scripts -> gurt-lua (extract before moving body so rawText stays untouched)
  const scriptsHtml = [];
  for (const sc of root.querySelectorAll('script')) {
    // Skip our own injected bootstrap markers if re-transpiling
    if (sc.getAttribute('data-flumi-internal')) { sc.remove(); continue; }
    const src = sc.getAttribute('src');
    const raw = sc.rawText !== undefined ? sc.rawText : sc.text;
    sc.remove();
    if (src) {
      scriptsHtml.push(`<script type="gurt-lua" data-src="${escapeAttr(resolveGurtUrl(pageUrl, src))}" data-flumi-lua="1"></script>`);
    } else {
      scriptsHtml.push(`<script type="gurt-lua" data-flumi-lua="1">${raw || ''}</script>`);
    }
  }

  // Extract body node(s)
  let htmlEl = root.querySelector('html');
  let bodyEl = root.querySelector('body');
  let bodyInner = '';
  if (bodyEl) {
    bodyInner = bodyEl.innerHTML;
    if (bodyEl.attributes && bodyEl.attributes.style) {
      // Apply body style tokens too
    }
  } else {
    // Fragment or parser dumped nodes under html/head: collect everything outside head
    bodyInner = root.innerHTML;
  }

  // Reparse body content alone to clean attributes without touching head/scripts (already removed)
  const bodyRoot = parse(bodyInner, { lowerCaseTagName: true, parseNoneClosedTags: true, comment: false });
  const allUtilityTokens = new Set();

  // Also collect body tag style tokens and native CSS separately
  if (bodyEl) {
    const bStyle = bodyEl.getAttribute('style') || '';
    const bClass = bodyEl.getAttribute('class') || '';
    const parsedBody = parseInlineGurtStyle(bStyle);
    const bAttrs = [];
    for (const [k, v] of Object.entries(bodyEl.attributes || {})) {
      if (k !== 'style' && k !== 'class') bAttrs.push(`${k}="${escapeAttr(v)}"`);
    }
    if (parsedBody.cssStyle) bAttrs.push(`style="${escapeAttr(parsedBody.cssStyle)}"`);
    bodyRoot.setAttribute('data-gurt-body-attrs', bAttrs.join(' '));
    bodyRoot._bodyTokens = smartSplit(`${bClass || ''} ${parsedBody.tokens.join(' ')}`);
  }

  const elements = bodyRoot.querySelectorAll('*');
  for (const el of elements) {
    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    if (tag === 'script' && el.getAttribute('type') !== 'gurt-lua') {
      // Any script inside body already extracted above; remove leftovers to avoid JS execution
      el.remove();
      continue;
    }

    const tokens = [];
    const cls = el.getAttribute('class');
    if (cls) tokens.push(...smartSplit(cls));

    const styleAttr = el.getAttribute('style');
    if (styleAttr !== undefined && styleAttr !== null && styleAttr !== '') {
      const parsedInline = parseInlineGurtStyle(styleAttr);
      if (parsedInline.tokens.length) {
        el.setAttribute('data-gurt-style', parsedInline.tokens.join(' '));
        tokens.push(...parsedInline.tokens);
      } else {
        el.removeAttribute('data-gurt-style');
      }
      if (parsedInline.cssStyle) el.setAttribute('style', parsedInline.cssStyle);
      else el.removeAttribute('style');
    }

    // Deduplicate while preserving order; classify utility vs custom class
    const seen = new Set();
    const finalClasses = [];
    for (const tok of tokens) {
      if (!tok || seen.has(tok)) continue;
      seen.add(tok);
      finalClasses.push(tok);
      if (isUtilityClass(tok)) allUtilityTokens.add(tok);
    }
    if (finalClasses.length) el.setAttribute('class', finalClasses.join(' '));
    else el.removeAttribute('class');

    normalizeBooleanAttrs(el);

    if (tag === 'input') {
      const grp = el.getAttribute('group');
      if (grp && !el.getAttribute('name')) el.setAttribute('name', grp);
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (type === 'radio' && el.getAttribute('group')) el.setAttribute('name', el.getAttribute('group'));
    }

    if (tag === 'separator') {
      const dir = (el.getAttribute('direction') || 'horizontal').toLowerCase();
      el.tagName = 'div';
      const prevCls = el.getAttribute('class') || '';
      el.setAttribute('class', (prevCls + ' ' + (dir === 'vertical' ? 'gurt-sep-v' : 'gurt-sep-h')).trim());
      el.setAttribute('role', 'separator');
    }

    if (tag === 'a') {
      const href = el.getAttribute('href');
      if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
        el.setAttribute('href', resolveGurtUrl(pageUrl, href));
      }
    }

    // Resolve media sources to absolute gurt:// URLs so they don't break under non-hierarchical quirks
    for (const attrName of ['src', 'poster']) {
      if (!['img', 'audio', 'video', 'source', 'iframe'].includes(tag) && !(tag === 'source')) continue;
      const v = el.getAttribute(attrName);
      if (v && !/^(data|blob):/i.test(v)) el.setAttribute(attrName, resolveGurtUrl(pageUrl, v));
    }
    if (tag === 'form') {
      const action = el.getAttribute('action');
      if (action) el.setAttribute('action', resolveGurtUrl(pageUrl, action));
    }
  }

  await Promise.all(styleJobs);

  // Collect utility classes inside <style> blocks as well so classList toggling works if referenced
  const utilityCss = buildUtilityClassCss(Array.from(allUtilityTokens), customFonts);
  const userCss = stylesheetBlocks.join('\n\n');
  const fontsCss = fontFaces.join('\n');

  const bAttrs = bodyRoot.getAttribute('data-gurt-body-attrs') || '';
  const bodyClasses = Array.from(new Set(bodyRoot._bodyTokens || [])).join(' ');
  for (const t of (bodyRoot._bodyTokens || [])) if (isUtilityClass(t)) allUtilityTokens.add(t);

  const rebuiltUtilityCss = buildUtilityClassCss(Array.from(allUtilityTokens), customFonts);

  const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${iconUrl ? `<link rel="icon" href="${escapeAttr(iconUrl)}">` : ''}
${themeColor ? `<meta name="theme-color" content="${escapeAttr(themeColor)}">` : ''}
${headExtras.join('\n')}
<style data-flumi-base="1">${getGurtBaseCss()}</style>
${fontsCss ? `<style data-flumi-fonts="1">${fontsCss}</style>` : ''}
${userCss ? `<style data-flumi-user="1">${userCss}</style>` : ''}
<style id="gurt-utility-sheet" data-flumi-util="1">${rebuiltUtilityCss || ''}</style>
</head>
<body${bodyClasses ? ` class="${escapeAttr(bodyClasses)}"` : ''}${bAttrs ? ' ' + bAttrs : ''}>
${bodyRoot.innerHTML}
${scriptsHtml.join('\n')}
</body>
</html>`;

  const textSnippet = (bodyRoot.structuredText || bodyRoot.text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);

  return { html: fullHtml, title, iconUrl, themeColor, textSnippet };
}

module.exports = { transpileGurtHtml, normalizeGurtMarkupSource, getGurtBaseCss, escapeHtml, escapeAttr };
