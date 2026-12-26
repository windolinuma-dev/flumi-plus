'use strict';

/**
 * GURT Utility CSS -> real CSS translator.
 * Implements the official Flumi CSSParser / SizeUtils / ColorUtils semantics plus
 * sensible Web extensions (full Tailwind palette, fractions, grid repeat(), etc).
 * Pure JS with zero Electron dependencies.
 */

const PALETTE = {
  slate: { 50:'#f8fafc',100:'#f1f5f9',200:'#e2e8f0',300:'#cbd5e1',400:'#94a3b8',500:'#64748b',600:'#475569',700:'#334155',800:'#1e293b',900:'#0f172a',950:'#020617' },
  gray: { 50:'#f9fafb',100:'#f3f4f6',200:'#e5e7eb',300:'#d1d5db',400:'#9ca3af',500:'#6b7280',600:'#4b5563',700:'#374151',800:'#1f2937',900:'#111827',950:'#030712' },
  zinc: { 50:'#fafafa',100:'#f4f4f5',200:'#e4e4e7',300:'#d4d4d8',400:'#a1a1aa',500:'#71717a',600:'#52525b',700:'#3f3f46',800:'#27272a',900:'#18181b',950:'#09090b' },
  neutral: { 50:'#fafafa',100:'#f5f5f5',200:'#e5e5e5',300:'#d4d4d4',400:'#a3a3a3',500:'#737373',600:'#525252',700:'#404040',800:'#262626',900:'#171717',950:'#0a0a0a' },
  stone: { 50:'#fafaf9',100:'#f5f5f4',200:'#e7e5e4',300:'#d6d3d1',400:'#a8a29e',500:'#78716c',600:'#57534e',700:'#44403c',800:'#292524',900:'#1c1917',950:'#0c0a09' },
  red: { 50:'#fef2f2',100:'#fee2e2',200:'#fecaca',300:'#fca5a5',400:'#f87171',500:'#ef4444',600:'#dc2626',700:'#b91c1c',800:'#991b1b',900:'#7f1d1d',950:'#450a0a' },
  orange: { 50:'#fff7ed',100:'#ffedd5',200:'#fed7aa',300:'#fdba74',400:'#fb923c',500:'#f97316',600:'#ea580c',700:'#c2410c',800:'#9a3412',900:'#7c2d12',950:'#431407' },
  amber: { 50:'#fffbeb',100:'#fef3c7',200:'#fde68a',300:'#fcd34d',400:'#fbbf24',500:'#f59e0b',600:'#d97706',700:'#b45309',800:'#92400e',900:'#78350f',950:'#451a03' },
  yellow: { 50:'#fefce8',100:'#fef9c3',200:'#fef08a',300:'#fde047',400:'#facc15',500:'#eab308',600:'#ca8a04',700:'#a16207',800:'#854d0e',900:'#713f12',950:'#422006' },
  lime: { 50:'#f7fee7',100:'#ecfccb',200:'#d9f99d',300:'#bef264',400:'#a3e635',500:'#84cc16',600:'#65a30d',700:'#4d7c0f',800:'#3f6212',900:'#365314',950:'#1a2e05' },
  green: { 50:'#f0fdf4',100:'#dcfce7',200:'#bbf7d0',300:'#86efac',400:'#4ade80',500:'#22c55e',600:'#16a34a',700:'#15803d',800:'#166534',900:'#14532d',950:'#052e16' },
  emerald: { 50:'#ecfdf5',100:'#d1fae5',200:'#a7f3d0',300:'#6ee7b7',400:'#34d399',500:'#10b981',600:'#059669',700:'#047857',800:'#065f46',900:'#064e3b',950:'#022c22' },
  teal: { 50:'#f0fdfa',100:'#ccfbf1',200:'#99f6e4',300:'#5eead4',400:'#2dd4bf',500:'#14b8a6',600:'#0d9488',700:'#0f766e',800:'#115e59',900:'#134e4a',950:'#042f2e' },
  cyan: { 50:'#ecfeff',100:'#cffafe',200:'#a5f3fc',300:'#67e8f9',400:'#22d3ee',500:'#06b6d4',600:'#0891b2',700:'#0e7490',800:'#155e75',900:'#164e63',950:'#083344' },
  sky: { 50:'#f0f9ff',100:'#e0f2fe',200:'#bae6fd',300:'#7dd3fc',400:'#38bdf8',500:'#0ea5e9',600:'#0284c7',700:'#0369a1',800:'#075985',900:'#0c4a6e',950:'#082f49' },
  blue: { 50:'#eff6ff',100:'#dbeafe',200:'#bfdbfe',300:'#93c5fd',400:'#60a5fa',500:'#3b82f6',600:'#2563eb',700:'#1d4ed8',800:'#1e40af',900:'#1e3a8a',950:'#172554' },
  indigo: { 50:'#eef2ff',100:'#e0e7ff',200:'#c7d2fe',300:'#a5b4fc',400:'#818cf8',500:'#6366f1',600:'#4f46e5',700:'#4338ca',800:'#3730a3',900:'#312e81',950:'#1e1b4b' },
  violet: { 50:'#f5f3ff',100:'#ede9fe',200:'#ddd6fe',300:'#c4b5fd',400:'#a78bfa',500:'#8b5cf6',600:'#7c3aed',700:'#6d28d9',800:'#5b21b6',900:'#4c1d95',950:'#2e1065' },
  purple: { 50:'#faf5ff',100:'#f3e8ff',200:'#e9d5ff',300:'#d8b4fe',400:'#c084fc',500:'#a855f7',600:'#9333ea',700:'#7e22ce',800:'#6b21a8',900:'#581c87',950:'#3b0764' },
  fuchsia: { 50:'#fdf4ff',100:'#fae8ff',200:'#f5d0fe',300:'#f0abfc',400:'#e879f9',500:'#d946ef',600:'#c026d3',700:'#a21caf',800:'#86198f',900:'#701a75',950:'#4a044e' },
  pink: { 50:'#fdf2f8',100:'#fce7f3',200:'#fbcfe8',300:'#f9a8d4',400:'#f472b6',500:'#ec4899',600:'#db2777',700:'#be185d',800:'#9d174d',900:'#831843',950:'#500724' },
  rose: { 50:'#fff1f2',100:'#ffe4e6',200:'#fecdd3',300:'#fda4af',400:'#fb7185',500:'#f43f5e',600:'#e11d48',700:'#be123c',800:'#9f1239',900:'#881337',950:'#4c0519' }
};

const BASIC_COLORS = {
  white: '#ffffff', black: '#000000', transparent: 'transparent',
  current: 'currentColor', 'current-color': 'currentColor', inherit: 'inherit',
  red: '#ef4444', green: '#22c55e', blue: '#3b82f6', yellow: '#eab308', purple: '#a855f7',
  pink: '#ec4899', orange: '#f97316', cyan: '#06b6d4', teal: '#14b8a6', indigo: '#6366f1', gray: '#6b7280'
};

const FONT_SIZES = { 'text-xs': '12px', 'text-sm': '14px', 'text-base': '16px', 'text-lg': '18px', 'text-xl': '20px', 'text-2xl': '24px', 'text-3xl': '30px', 'text-4xl': '36px', 'text-5xl': '48px', 'text-6xl': '60px', 'text-7xl': '72px' };
const NAMED_SIZES = { '3xs': '256px', '2xs': '288px', xs: '320px', sm: '384px', md: '448px', lg: '512px', xl: '576px', '2xl': '672px', '3xl': '768px', '4xl': '896px', '5xl': '1024px', '6xl': '1152px', '7xl': '1280px', full: '100%' };
const FONT_WEIGHTS = { 'font-thin': '100', 'font-extralight': '200', 'font-light': '300', 'font-normal': '400', 'font-medium': '500', 'font-semibold': '600', 'font-bold': '700', 'font-extrabold': '800', 'font-black': '900' };
const PSEUDO_PREFIXES = ['hover', 'active', 'focus', 'focus-visible', 'focus-within', 'disabled', 'visited', 'checked', 'first', 'last'];

function stripPrefix(token) {
  let t = String(token || '').trim();
  const pseudos = [];
  while (true) {
    const idx = t.indexOf(':');
    if (idx <= 0) break;
    const pre = t.slice(0, idx);
    if (!PSEUDO_PREFIXES.includes(pre)) break;
    pseudos.push(pre);
    t = t.slice(idx + 1);
  }
  return { base: t, pseudos };
}

function escapeIdent(s) {
  let out = String(s).replace(/[^a-zA-Z0-9_-]/g, (ch) => '\\' + ch);
  if (/^[0-9]/.test(out)) out = '\\3' + out[0] + ' ' + out.slice(1);
  return out;
}

/**
 * Split a space-separated token string respecting brackets [], parens (), and quotes.
 */
function smartSplit(str) {
  const s = String(str || '');
  const out = [];
  let cur = '';
  let bracket = 0, paren = 0, quote = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      cur += ch;
      if (ch === quote && s[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    if (/\s/.test(ch) && bracket === 0 && paren === 0) {
      if (cur) { out.push(cur); cur = ''; }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function bracketInner(s) {
  const start = s.indexOf('[');
  const end = s.lastIndexOf(']');
  if (start !== -1 && end > start) return s.slice(start + 1, end).trim();
  return null;
}

function parenInner(s) {
  const start = s.indexOf('(');
  const end = s.lastIndexOf(')');
  if (start !== -1 && end > start) return s.slice(start + 1, end).trim();
  return null;
}

function normalizeCssColor(raw) {
  let c = String(raw || '').trim().replace(/_/g, ' ');
  if (!c) return null;
  if (/^#[0-9a-fA-F]{3,8}$/.test(c)) return c;
  if (/^(rgb|rgba|hsl|hsla)\(/i.test(c)) return c;
  if (/^[a-zA-Z]+$/.test(c) && BASIC_COLORS[c.toLowerCase()]) return BASIC_COLORS[c.toLowerCase()];
  if (/^[a-zA-Z]+$/.test(c) && PALETTE[c.toLowerCase()]) return PALETTE[c.toLowerCase()][500];
  return c;
}

function parseColor(value) {
  const v = String(value || '').trim();
  if (v.startsWith('[') && v.endsWith(']')) return normalizeCssColor(bracketInner(v));
  if (/^(rgb|rgba|hsl|hsla)\(/i.test(v)) return normalizeCssColor(v);
  // CSSParser supports text(rgb(255,0,0)) / bg(red) function style
  const m = v.match(/^(?:text|bg|border|from|to)\((.+)\)$/);
  if (m) return normalizeCssColor(m[1]);
  const lower = v.toLowerCase();
  if (BASIC_COLORS[lower]) return BASIC_COLORS[lower];
  const m2 = lower.match(/^([a-z]+)-(\d{2,3})$/);
  if (m2 && PALETTE[m2[1]] && PALETTE[m2[1]][m2[2]]) return PALETTE[m2[1]][m2[2]];
  return null;
}

function parseSize(val, allowAuto = false) {
  let v = String(val || '').trim();
  if (v.startsWith('[') && v.endsWith(']')) return bracketInner(v).replace(/_/g, ' ');
  if (allowAuto && v === 'auto') return 'auto';
  if (Object.prototype.hasOwnProperty.call(NAMED_SIZES, v)) return NAMED_SIZES[v];
  if (v === 'none' && !allowAuto) return 'none';
  if (v.includes('/')) {
    const [a, b] = v.split('/').map(Number);
    if (!isNaN(a) && !isNaN(b) && b !== 0) return (Math.round((a / b) * 100000) / 1000) + '%';
  }
  if (/^\d+(\.\d+)?$/.test(v)) return (parseFloat(v) * 4) + 'px';
  if (/^\d+(\.\d+)?(px|rem|em|vh|vw|vmin|vmax|%|pt)$/.test(v)) return v;
  return v;
}

function isLengthLike(s) {
  return /^\d+(\.\d+)?(px|em|rem|vh|vw|%|pt)?$/.test(String(s).trim());
}

const EXACT_UTILITIES = new Set([
  'flex', 'inline-flex', 'grid', 'inline-grid', 'block', 'inline-block', 'inline', 'hidden', 'contents',
  'flex-row', 'flex-row-reverse', 'flex-col', 'flex-col-reverse',
  'flex-nowrap', 'flex-wrap', 'flex-wrap-reverse', 'flex-1', 'flex-auto', 'flex-none',
  'grow', 'grow-0', 'shrink', 'shrink-0',
  'justify-start', 'justify-end', 'justify-center', 'justify-between', 'justify-around', 'justify-evenly', 'justify-stretch',
  'items-start', 'items-end', 'items-center', 'items-baseline', 'items-stretch',
  'content-start', 'content-end', 'content-center', 'content-between', 'content-around', 'content-evenly', 'content-stretch',
  'self-auto', 'self-start', 'self-end', 'self-center', 'self-stretch', 'self-baseline',
  'rounded', 'rounded-none', 'rounded-sm', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-3xl', 'rounded-full',
  'rounded-t', 'rounded-b', 'rounded-l', 'rounded-r', 'rounded-tl', 'rounded-tr', 'rounded-bl', 'rounded-br',
  'border', 'border-none', 'border-solid', 'border-dashed', 'border-dotted', 'border-0', 'border-t', 'border-r', 'border-b', 'border-l',
  'font-sans', 'font-serif', 'font-mono', 'font-italic', 'font-not-italic', ...Object.keys(FONT_WEIGHTS),
  'underline', 'no-underline', 'line-through', 'uppercase', 'lowercase', 'capitalize',
  'truncate', 'whitespace-nowrap', 'whitespace-pre', 'break-words',
  'object-none', 'object-fill', 'object-contain', 'object-cover',
  'transition', 'transition-all', 'transition-colors', 'transition-opacity', 'transition-transform', 'transition-shadow',
  'relative', 'absolute', 'fixed', 'sticky', 'static',
  'overflow-hidden', 'overflow-auto', 'overflow-scroll', 'overflow-visible', 'overflow-x-hidden', 'overflow-y-auto',
  'shadow', 'shadow-sm', 'shadow-md', 'shadow-lg', 'shadow-xl', 'shadow-none',
  'cursor-pointer', 'cursor-default', 'cursor-text', 'cursor-move', 'cursor-not-allowed', 'cursor-wait', 'cursor-help', 'cursor-crosshair',
  'pointer-events-none', 'pointer-events-auto', 'select-none', 'select-text', 'select-all',
  'outline-none', 'outline', 'ring', 'table', 'table-row', 'table-cell',
  'col-span-full', 'row-span-full', 'aspect-square', 'aspect-video'
]);

const UTILITY_PREFIXES = [
  'text-', 'bg-', 'w-', 'h-', 'min-w-', 'min-h-', 'max-w-', 'max-h-',
  'p-', 'px-', 'py-', 'pt-', 'pr-', 'pb-', 'pl-',
  'm-', 'mx-', 'my-', 'mt-', 'mr-', 'mb-', 'ml-',
  'gap-', 'row-gap-', 'col-gap-', 'basis-', 'order-',
  'flex-grow-', 'flex-shrink-', 'grid-cols-', 'grid-rows-', 'col-span-', 'row-span-',
  'border-', 'rounded-', 'font-', 'opacity-', 'z-', 'scale-', 'scale-x-', 'scale-y-',
  'rotate-', 'rotate-x-', 'rotate-y-', 'cursor-', 'shadow-', 'leading-', 'tracking-',
  'top-', 'left-', 'right-', 'bottom-', 'inset-', 'min-h-screen'
];

function isUtilityClass(token) {
  if (!token || typeof token !== 'string') return false;
  if (/^content-/.test(token) && !/^content-(start|end|center|between|around|evenly|stretch)$/.test(token)) {
    // content-"..." is a pseudo content declaration, not align-content utility
    if (token.includes('"') || token.includes("'")) return false;
  }
  const { base } = stripPrefix(token);
  const colonIdx = base.indexOf(':');
  const brIdx = base.indexOf('[');
  if (colonIdx !== -1 && (brIdx === -1 || colonIdx < brIdx)) return false; // prop:value is CSS, not utility
  if (EXACT_UTILITIES.has(base)) return true;
  for (const p of UTILITY_PREFIXES) if (base.startsWith(p)) return true;
  return false;
}

/**
 * Convert a non-prefixed utility token into a plain CSS property map.
 * Returns null if the token is not a known utility.
 */
function baseUtilityToDecls(base, customFonts) {
  // Pseudo handled by caller
  if (FONT_SIZES[base]) return { 'font-size': FONT_SIZES[base] };
  if (FONT_WEIGHTS[base]) return { 'font-weight': FONT_WEIGHTS[base] };

  const simple = {
    flex: { display: 'flex' }, 'inline-flex': { display: 'inline-flex' },
    grid: { display: 'grid' }, 'inline-grid': { display: 'inline-grid' },
    block: { display: 'block' }, 'inline-block': { display: 'inline-block' }, inline: { display: 'inline' },
    hidden: { display: 'none' }, contents: { display: 'contents' }, table: { display: 'table' },
    'table-row': { display: 'table-row' }, 'table-cell': { display: 'table-cell' },
    'flex-row': { 'flex-direction': 'row' }, 'flex-row-reverse': { 'flex-direction': 'row-reverse' },
    'flex-col': { 'flex-direction': 'column' }, 'flex-col-reverse': { 'flex-direction': 'column-reverse' },
    'flex-nowrap': { 'flex-wrap': 'nowrap' }, 'flex-wrap': { 'flex-wrap': 'wrap' }, 'flex-wrap-reverse': { 'flex-wrap': 'wrap-reverse' },
    'flex-1': { flex: '1 1 0%' }, 'flex-auto': { flex: '1 1 auto' }, 'flex-none': { flex: 'none' },
    grow: { 'flex-grow': '1' }, 'grow-0': { 'flex-grow': '0' }, shrink: { 'flex-shrink': '1' }, 'shrink-0': { 'flex-shrink': '0' },
    'justify-start': { 'justify-content': 'flex-start' }, 'justify-end': { 'justify-content': 'flex-end' },
    'justify-center': { 'justify-content': 'center' }, 'justify-between': { 'justify-content': 'space-between' },
    'justify-around': { 'justify-content': 'space-around' }, 'justify-evenly': { 'justify-content': 'space-evenly' },
    'justify-stretch': { 'justify-content': 'stretch' },
    'items-start': { 'align-items': 'flex-start' }, 'items-end': { 'align-items': 'flex-end' },
    'items-center': { 'align-items': 'center' }, 'items-baseline': { 'align-items': 'baseline' }, 'items-stretch': { 'align-items': 'stretch' },
    'content-start': { 'align-content': 'flex-start' }, 'content-end': { 'align-content': 'flex-end' },
    'content-center': { 'align-content': 'center' }, 'content-between': { 'align-content': 'space-between' },
    'content-around': { 'align-content': 'space-around' }, 'content-evenly': { 'align-content': 'space-evenly' }, 'content-stretch': { 'align-content': 'stretch' },
    'self-auto': { 'align-self': 'auto' }, 'self-start': { 'align-self': 'flex-start' }, 'self-end': { 'align-self': 'flex-end' },
    'self-center': { 'align-self': 'center' }, 'self-stretch': { 'align-self': 'stretch' }, 'self-baseline': { 'align-self': 'baseline' },
    'text-left': { 'text-align': 'left' }, 'text-center': { 'text-align': 'center' }, 'text-right': { 'text-align': 'right' }, 'text-justify': { 'text-align': 'justify' },
    'rounded': { 'border-radius': '4px' }, 'rounded-none': { 'border-radius': '0px' }, 'rounded-sm': { 'border-radius': '2px' },
    'rounded-md': { 'border-radius': '6px' }, 'rounded-lg': { 'border-radius': '8px' }, 'rounded-xl': { 'border-radius': '12px' },
    'rounded-2xl': { 'border-radius': '16px' }, 'rounded-3xl': { 'border-radius': '24px' }, 'rounded-full': { 'border-radius': '9999px' },
    'rounded-t': { 'border-top-left-radius': '4px', 'border-top-right-radius': '4px' },
    'rounded-b': { 'border-bottom-left-radius': '4px', 'border-bottom-right-radius': '4px' },
    'rounded-l': { 'border-top-left-radius': '4px', 'border-bottom-left-radius': '4px' },
    'rounded-r': { 'border-top-right-radius': '4px', 'border-bottom-right-radius': '4px' },
    border: { 'border-width': '1px', 'border-style': 'solid', 'border-color': '#000000' },
    'border-none': { 'border-style': 'none' }, 'border-solid': { 'border-style': 'solid' },
    'border-dashed': { 'border-style': 'dashed' }, 'border-dotted': { 'border-style': 'dotted' }, 'border-0': { 'border-width': '0px' },
    'border-t': { 'border-top-width': '1px', 'border-top-style': 'solid' },
    'border-r': { 'border-right-width': '1px', 'border-right-style': 'solid' },
    'border-b': { 'border-bottom-width': '1px', 'border-bottom-style': 'solid' },
    'border-l': { 'border-left-width': '1px', 'border-left-style': 'solid' },
    'font-sans': { 'font-family': 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Microsoft YaHei", sans-serif' },
    'font-serif': { 'font-family': 'ui-serif, Georgia, Cambria, "Times New Roman", serif' },
    'font-mono': { 'font-family': 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace' },
    'font-italic': { 'font-style': 'italic' }, 'font-not-italic': { 'font-style': 'normal' },
    underline: { 'text-decoration': 'underline' }, 'no-underline': { 'text-decoration': 'none' }, 'line-through': { 'text-decoration': 'line-through' },
    uppercase: { 'text-transform': 'uppercase' }, lowercase: { 'text-transform': 'lowercase' }, capitalize: { 'text-transform': 'capitalize' },
    truncate: { overflow: 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' },
    'whitespace-nowrap': { 'white-space': 'nowrap' }, 'whitespace-pre': { 'white-space': 'pre' }, 'break-words': { 'overflow-wrap': 'break-word' },
    'object-none': { 'object-fit': 'none' }, 'object-fill': { 'object-fit': 'fill' }, 'object-contain': { 'object-fit': 'contain' }, 'object-cover': { 'object-fit': 'cover' },
    transition: { transition: 'all 200ms ease' }, 'transition-all': { transition: 'all 200ms ease' },
    'transition-colors': { transition: 'color 200ms ease, background-color 200ms ease, border-color 200ms ease' },
    'transition-opacity': { transition: 'opacity 200ms ease' }, 'transition-transform': { transition: 'transform 200ms ease' },
    'transition-shadow': { transition: 'box-shadow 200ms ease' },
    relative: { position: 'relative' }, absolute: { position: 'absolute' }, fixed: { position: 'fixed' }, sticky: { position: 'sticky' }, static: { position: 'static' },
    'overflow-hidden': { overflow: 'hidden' }, 'overflow-auto': { overflow: 'auto' }, 'overflow-scroll': { overflow: 'scroll' }, 'overflow-visible': { overflow: 'visible' },
    'overflow-x-hidden': { 'overflow-x': 'hidden' }, 'overflow-y-auto': { 'overflow-y': 'auto' },
    shadow: { 'box-shadow': '0 1px 3px rgba(0,0,0,.12), 0 1px 2px rgba(0,0,0,.08)' },
    'shadow-sm': { 'box-shadow': '0 1px 2px rgba(0,0,0,.08)' },
    'shadow-md': { 'box-shadow': '0 4px 6px -1px rgba(0,0,0,.12), 0 2px 4px -2px rgba(0,0,0,.1)' },
    'shadow-lg': { 'box-shadow': '0 10px 15px -3px rgba(0,0,0,.12), 0 4px 6px -4px rgba(0,0,0,.1)' },
    'shadow-xl': { 'box-shadow': '0 20px 25px -5px rgba(0,0,0,.15), 0 8px 10px -6px rgba(0,0,0,.1)' },
    'shadow-none': { 'box-shadow': 'none' },
    'pointer-events-none': { 'pointer-events': 'none' }, 'pointer-events-auto': { 'pointer-events': 'auto' },
    'select-none': { 'user-select': 'none' }, 'select-text': { 'user-select': 'text' }, 'select-all': { 'user-select': 'all' },
    'outline-none': { outline: 'none' }, outline: { outline: '2px solid currentColor' }, ring: { 'box-shadow': '0 0 0 3px rgba(59,130,246,.45)' },
    'col-span-full': { 'grid-column': '1 / -1' }, 'row-span-full': { 'grid-row': '1 / -1' },
    'aspect-square': { 'aspect-ratio': '1 / 1' }, 'aspect-video': { 'aspect-ratio': '16 / 9' },
    'min-h-screen': { 'min-height': '100vh' }
  };
  if (simple[base]) return Object.assign({}, simple[base]);
  if (base.startsWith('cursor-')) {
    const cur = base.slice(7);
    if (/^[a-z-]+$/.test(cur)) return { cursor: cur };
  }

  // text-[...] or text-color or text(size)
  if (base.startsWith('text-')) {
    const val = base.slice(5);
    if (val.startsWith('[')) {
      const inner = bracketInner(val);
      if (isLengthLike(inner) || /\d/.test(inner) && /px|em|rem/.test(inner)) return { 'font-size': inner };
      if (/^\d+(\.\d+)?$/.test(inner)) return { 'font-size': inner + 'px' };
      const c = normalizeCssColor(inner);
      if (c) return { color: c };
      return { 'font-size': inner };
    }
    if (base.startsWith('text-(')) { const c = normalizeCssColor(parenInner(base)); if (c) return { color: c }; }
    const c = parseColor(val);
    if (c) return { color: c };
  }

  if (base.startsWith('bg-')) {
    const val = base.slice(3);
    if (val.startsWith('[')) return { 'background-color': normalizeCssColor(bracketInner(val)) };
    if (val.startsWith('(')) return { 'background-color': normalizeCssColor(parenInner(base)) };
    if (val.startsWith('url(') || val.startsWith('linear-gradient(')) return { 'background-image': val };
    const c = parseColor(val);
    if (c) return { 'background-color': c };
  }

  // Size utilities
  const sizeMatch = base.match(/^(min-w|min-h|max-w|max-h|w|h|basis)-(.)+$/);
  if (sizeMatch) {
    const propMap = { w: 'width', h: 'height', 'min-w': 'min-width', 'min-h': 'min-height', 'max-w': 'max-width', 'max-h': 'max-height', basis: 'flex-basis' };
    const p = sizeMatch[1];
    const rawVal = base.slice(p.length + 1);
    if (rawVal.startsWith('[') || rawVal === 'auto' || rawVal === 'full' || rawVal.includes('/')) return { [propMap[p]]: parseSize(rawVal) };
    const v = parseSize(rawVal);
    if (v) return { [propMap[p]]: v };
  }

  // Spacing
  const spaceMatch = base.match(/^(p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|gap|row-gap|col-gap)-(.)+$/);
  if (spaceMatch) {
    const kind = spaceMatch[1];
    const val = parseSize(base.slice(kind.length + 1), kind[0] === 'm');
    if (!val) return null;
    switch (kind) {
      case 'p': return { padding: val };
      case 'px': return { 'padding-left': val, 'padding-right': val };
      case 'py': return { 'padding-top': val, 'padding-bottom': val };
      case 'pt': return { 'padding-top': val };
      case 'pr': return { 'padding-right': val };
      case 'pb': return { 'padding-bottom': val };
      case 'pl': return { 'padding-left': val };
      case 'm': return { margin: val };
      case 'mx': return { 'margin-left': val, 'margin-right': val };
      case 'my': return { 'margin-top': val, 'margin-bottom': val };
      case 'mt': return { 'margin-top': val };
      case 'mr': return { 'margin-right': val };
      case 'mb': return { 'margin-bottom': val };
      case 'ml': return { 'margin-left': val };
      case 'gap': return { gap: val };
      case 'row-gap': return { 'row-gap': val };
      case 'col-gap': return { 'column-gap': val };
    }
  }

  // Rounded custom
  if (base.startsWith('rounded-')) {
    const val = base.slice(8);
    if (val.startsWith('[')) return { 'border-radius': bracketInner(val) };
    if (/^\d+$/.test(val)) return { 'border-radius': val + 'px' };
  }

  // Borders with width or color
  if (base.startsWith('border-')) {
    const rest = base.slice(7);
    const sideMap = { t: 'top', r: 'right', b: 'bottom', l: 'left' };
    if (sideMap[rest] || rest === 'solid' || rest === 'dashed' || rest === 'dotted' || rest === 'none' || rest === '0') return null; // handled above
    let side = '';
    let rem = rest;
    if (/^[trbl]-/.test(rest)) { side = sideMap[rest[0]]; rem = rest.slice(2); }
    const propPrefix = side ? `border-${side}` : 'border';
    if (rem.startsWith('[')) {
      const inner = bracketInner(rem);
      if (/^\d+(\.\d+)?(px|rem|em)$/.test(inner) || isLengthLike(inner)) return { [`${propPrefix}-width`]: inner, [`${propPrefix}-style`]: 'solid' };
      const c = normalizeCssColor(inner);
      return { [`${propPrefix}-color`]: c, [`${propPrefix}-style`]: 'solid' };
    }
    if (/^\d+(\.\d+)?$/.test(rem)) return { [`${propPrefix}-width`]: rem + 'px', [`${propPrefix}-style`]: 'solid' };
    const c = parseColor(rem);
    if (c) return { [`${propPrefix}-color`]: c, [`${propPrefix}-style`]: 'solid' };
    if (/^(solid|dashed|dotted)$/.test(rem)) return { [`${propPrefix}-style`]: rem };
  }

  // Font family (custom registered fonts or bracketed)
  if (base.startsWith('font-') && !FONT_WEIGHTS[base] && !['font-sans', 'font-serif', 'font-mono', 'font-italic', 'font-not-italic'].includes(base)) {
    const val = base.slice(5);
    const fam = val.startsWith('[') ? bracketInner(val).replace(/_/g, ' ') : val.replace(/-/g, ' ');
    return { 'font-family': `"${fam}", ${customFonts && customFonts.includes(fam.toLowerCase()) ? fam + ', ' : ''}sans-serif` };
  }

  // Opacity
  if (base.startsWith('opacity-')) {
    const val = base.slice(8);
    if (val.startsWith('[')) return { opacity: bracketInner(val) };
    if (/^\d+(\.\d+)?$/.test(val)) return { opacity: String(parseFloat(val) / 100) };
  }

  // z-index
  if (base.startsWith('z-')) {
    const val = base.slice(2);
    if (val.startsWith('[')) return { 'z-index': bracketInner(val) };
    if (/^-?\d+$/.test(val)) return { 'z-index': val };
  }

  // Grid
  let m = base.match(/^grid-cols-(\d+)$/);
  if (m) return { 'grid-template-columns': `repeat(${m[1]}, minmax(0, 1fr))` };
  m = base.match(/^grid-rows-(\d+)$/);
  if (m) return { 'grid-template-rows': `repeat(${m[1]}, minmax(0, 1fr))` };
  m = base.match(/^grid-cols-\[(.+)\]$/);
  if (m) return { 'grid-template-columns': bracketInner(base) };
  m = base.match(/^col-span-(\d+|full)$/);
  if (m) return { 'grid-column': m[1] === 'full' ? '1 / -1' : `span ${m[1]} / span ${m[1]}` };
  m = base.match(/^row-span-(\d+|full)$/);
  if (m) return { 'grid-row': m[1] === 'full' ? '1 / -1' : `span ${m[1]} / span ${m[1]}` };

  if (base.startsWith('order-')) { const v = base.slice(6); if (/^\d+$/.test(v)) return { order: v }; }
  if (base.startsWith('flex-grow-')) return { 'flex-grow': base.slice(10) };
  if (base.startsWith('flex-shrink-')) return { 'flex-shrink': base.slice(12) };

  // Transforms using modern CSS independent properties (clean & composable)
  m = base.match(/^scale(-[xy])?-(.+)$/);
  if (m) {
    let v = m[2].startsWith('[') ? bracketInner(m[2]) : (parseFloat(m[2]) / 100);
    if (!m[2].startsWith('[') && parseFloat(v) > 10) v = parseFloat(m[2]) / 100;
    if (m[1] === '-x') return { transform: `scaleX(${v})` };
    if (m[1] === '-y') return { transform: `scaleY(${v})` };
    return { scale: String(v) };
  }
  m = base.match(/^rotate(-[xy])?-(.+)$/);
  if (m) {
    const v = m[2].startsWith('[') ? bracketInner(m[2]) : m[2] + 'deg';
    if (m[1] === '-x') return { transform: `rotateX(${v})` };
    if (m[1] === '-y') return { transform: `rotateY(${v})` };
    return { rotate: v };
  }

  // Position offsets
  m = base.match(/^(top|left|right|bottom|inset)-(.+)$/);
  if (m) {
    const val = parseSize(m[2], true);
    if (m[1] === 'inset') return { top: val, right: val, bottom: val, left: val };
    return { [m[1]]: val };
  }
  if (base.startsWith('leading-')) return { 'line-height': parseSize(base.slice(8)) };
  if (base.startsWith('tracking-')) return { 'letter-spacing': parseSize(base.slice(9)) };

  return null;
}

/**
 * Convert any utility token (including pseudo prefixes like hover:bg-blue-500) into
 * an array of { pseudo, decls } entries.
 */
function utilityTokenToRules(token, customFonts) {
  const { base, pseudos } = stripPrefix(token);
  const decls = baseUtilityToDecls(base, customFonts);
  if (!decls) return null;
  return { pseudos, decls };
}

function declsToString(decls) {
  return Object.entries(decls).map(([k, v]) => `${k}: ${v}`).join('; ') + ';';
}

/**
 * Build a complete CSS stylesheet from a set of utility tokens (for class-based matching
 * so Lua classList and dynamically created elements work natively).
 */
function buildUtilityClassCss(tokens, customFonts) {
  const rules = [];
  const sorted = Array.from(new Set(tokens || [])).sort();
  for (const tok of sorted) {
    if (!isUtilityClass(tok)) continue;
    const r = utilityTokenToRules(tok, customFonts);
    if (!r) continue;
    const sel = '.' + escapeIdent(tok);
    const pseudoSuffix = r.pseudos.map(p => ':' + p).join('');
    rules.push(`${sel}${pseudoSuffix} { ${declsToString(r.decls)} }`);
  }
  return rules.join('\n');
}

function splitTopLevelChar(str, sep) {
  const s = String(str || '');
  const out = [];
  let cur = '', bracket = 0, paren = 0, brace = 0, quote = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      cur += ch;
      if (ch === quote && s[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    if (ch === sep && bracket === 0 && paren === 0 && brace === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const NON_CSS_PROPS = new Set([...PSEUDO_PREFIXES, 'sm', 'md', 'lg', 'xl', '2xl', 'group-hover', 'peer-hover']);

function isTopLevelAt(s, pos) {
  let br = 0, pa = 0, q = null;
  for (let k = 0; k < pos; k++) {
    const c = s[k];
    if (q) { if (c === q && s[k - 1] !== '\\') q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '[') br++;
    else if (c === ']') br = Math.max(0, br - 1);
    else if (c === '(') pa++;
    else if (c === ')') pa = Math.max(0, pa - 1);
  }
  return br === 0 && pa === 0 && !q;
}

/**
 * If seg is purely one or more CSS declarations (e.g. "width:24px" or "margin: 0 auto" or
 * "width:24px height:24px"), return the array of "prop: value" strings; otherwise return null.
 */
function parseCssDeclSegments(seg) {
  const s = String(seg || '').trim();
  if (!s) return null;
  const head = s.match(/^(--[\w-]+|[a-zA-Z][\w-]*)\s*:/);
  if (!head || NON_CSS_PROPS.has(head[1].toLowerCase())) return null;

  const re = /(?:^|\s)(--[\w-]+|[a-zA-Z][\w-]*)\s*:/g;
  let m;
  const propsAt = [];
  while ((m = re.exec(s))) {
    const propStart = s.indexOf(m[1], m.index);
    if (propStart < 0 || !isTopLevelAt(s, propStart)) continue;
    if (NON_CSS_PROPS.has(m[1].toLowerCase())) return null;
    propsAt.push(propStart);
  }
  if (!propsAt.length || propsAt[0] !== 0) return null;

  const decls = [];
  for (let i = 0; i < propsAt.length; i++) {
    const from = propsAt[i];
    const to = i + 1 < propsAt.length ? propsAt[i + 1] : s.length;
    const piece = s.slice(from, to).trim().replace(/;+\s*$/, '').trim();
    if (piece) decls.push(piece);
  }
  return decls.length ? decls : null;
}

/**
 * Parse inline style="..." which in GURT may contain atomic utility tokens,
 * standard CSS declarations, or a mixture of both.
 * Returns { cssStyle: string (native CSS with trailing ';' or ''), tokens: string[] }.
 */
function parseInlineGurtStyle(styleStr) {
  const cssDecls = [];
  const tokens = [];
  for (const seg of splitTopLevelChar(String(styleStr || ''), ';')) {
    const decls = parseCssDeclSegments(seg);
    if (decls) {
      cssDecls.push(...decls);
    } else {
      for (const tok of smartSplit(seg)) {
        if (!tok) continue;
        const tDecl = parseCssDeclSegments(tok);
        if (tDecl) cssDecls.push(...tDecl);
        else tokens.push(tok);
      }
    }
  }
  return {
    cssStyle: cssDecls.length ? cssDecls.join('; ') + ';' : '',
    tokens
  };
}

module.exports = {
  PALETTE, FONT_SIZES, NAMED_SIZES, PSEUDO_PREFIXES,
  smartSplit, parseColor, parseSize, isUtilityClass, utilityTokenToRules,
  buildUtilityClassCss, declsToString, escapeIdent, stripPrefix, normalizeCssColor,
  transformStylesheet, parseRuleBody, parseInlineGurtStyle
};

/**
 * Convert CSS declaration/utility body inside `<style>` rules.
 * Supports GURT utility tokens, hover:/active: pseudo tokens, prop:value tokens,
 * and regular CSS declarations (with or without trailing semicolons).
 */
function parseRuleBody(body, selectors, customFonts) {
  const baseDecls = {};
  const extraRules = [];
  // Protect semicolons inside quotes/parens/brackets
  const tokens = smartSplit(String(body || '').replace(/;/g, '; '));
  let i = 0;
  const flushDecl = (prop, val) => {
    if (!prop) return;
    const cleanVal = String(val || '').trim().replace(/;+\s*$/, '');
    if (!cleanVal) return;
    baseDecls[prop.trim().toLowerCase()] = cleanVal;
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (!tok) { i++; continue; }
    // Pseudo utility tokens: hover:bg-red-500, active:scale-95, focus:...
    const sp = stripPrefix(tok);
    if (sp.pseudos.length > 0 && isUtilityClass(tok)) {
      const r = utilityTokenToRules(tok, customFonts);
      if (r) {
        const pseudoSuffix = r.pseudos.map(p => ':' + p).join('');
        const selList = selectors.map(s => s + pseudoSuffix).join(', ');
        extraRules.push(`${selList} { ${declsToString(r.decls)} }`);
      }
      i++;
      continue;
    }
    // Pseudo + custom class reference e.g. hover:btn-primary -> leave to stylesheet if class exists
    if (sp.pseudos.length > 0 && !isUtilityClass(tok)) {
      // e.g. hover:opacity-50 handled above; ignore unknown pseudo custom tokens
      i++;
      continue;
    }

    // content-"..." syntax
    if (/^content-["']/.test(tok)) {
      let val = tok.slice('content-'.length);
      // Unbalanced quote? gather more
      while ((val.split('"').length - 1) % 2 !== 0 && (val.split("'").length - 1) % 2 !== 0 && i + 1 < tokens.length) {
        i++;
        val += ' ' + tokens[i];
      }
      if (!/^["']/.test(val)) val = JSON.stringify(val);
      flushDecl('content', val);
      i++;
      continue;
    }

    // Standard CSS property:value (colon NOT part of utility pseudo prefix, and prop looks like CSS property)
    const colon = tok.indexOf(':');
    if (colon > 0 && !/^(https?|url)$/i.test(tok.slice(0, colon))) {
      const propPart = tok.slice(0, colon);
      if (/^--[a-zA-Z0-9_-]+$/.test(propPart) || /^[a-zA-Z][a-zA-Z0-9-]*$/.test(propPart)) {
        let valPart = tok.slice(colon + 1);
        // prop: value with space after colon, e.g. ["background-color:", "red"] or ["margin:", "0", "auto"]
        if (valPart === '' || tok.endsWith(':')) {
          const parts = [];
          if (valPart !== '') parts.push(valPart);
          i++;
          while (i < tokens.length) {
            const nt = tokens[i];
            // Stop if next token is a utility class or another prop:val
            const ntColon = nt.indexOf(':');
            const looksProp = ntColon > 0 && /^[a-zA-Z][a-zA-Z0-9-]*$/.test(nt.slice(0, ntColon)) && !isUtilityClass(nt);
            const endsColon = nt.endsWith(':');
            if (looksProp || endsColon || isUtilityClass(nt)) break;
            parts.push(nt);
            i++;
            // Simple heuristic: single-word value for normal properties unless next is number/unit needed by shorthand
            if (parts.length >= 1 && i < tokens.length) {
              const nextTok = tokens[i];
              const nextLooksValue = /^[-0-9#(]/.test(nextTok) || /^auto$/.test(nextTok) || (/^(margin|padding|border|font|background|transform|transition)$/.test(propPart));
              if (!nextLooksValue) break;
            }
          }
          valPart = parts.join(' ');
          flushDecl(propPart, valPart);
          continue;
        }
        flushDecl(propPart, valPart);
        i++;
        continue;
      }
    }

    // Regular utility token
    if (isUtilityClass(tok)) {
      const r = utilityTokenToRules(tok, customFonts);
      if (r) Object.assign(baseDecls, r.decls);
      i++;
      continue;
    }

    i++;
  }

  const rules = [];
  if (Object.keys(baseDecls).length > 0) {
    rules.push(`${selectors.join(', ')} { ${declsToString(baseDecls)} }`);
  }
  for (const r of extraRules) rules.push(r);
  return rules.join('\n');
}

function findMatchingBrace(text, openIdx) {
  let depth = 0, quote = null;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote && text[i - 1] !== String.fromCharCode(92)) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitSelectors(selText) {
  const out = [];
  let cur = '', paren = 0, br = 0, quote = null;
  for (const ch of String(selText || '')) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') paren++;
    if (ch === ')') paren = Math.max(0, paren - 1);
    if (ch === '[') br++;
    if (ch === ']') br = Math.max(0, br - 1);
    if (ch === ',' && paren === 0 && br === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function transformStylesheet(cssText, customFonts) {
  const css = String(cssText || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let pos = 0;
  while (pos < css.length) {
    // Skip whitespace
    while (pos < css.length && /\s/.test(css[pos])) pos++;
    if (pos >= css.length) break;

    // Find next top-level '{'
    let braceStart = -1, paren = 0, br = 0, quote = null;
    for (let i = pos; i < css.length; i++) {
      const ch = css[i];
      if (quote) { if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === '(') paren++;
      else if (ch === ')') paren = Math.max(0, paren - 1);
      else if (ch === '[') br++;
      else if (ch === ']') br = Math.max(0, br - 1);
      if (ch === '{' && paren === 0 && br === 0) { braceStart = i; break; }
      // Stray closing brace
      if (ch === '}' && paren === 0) { pos = i + 1; braceStart = -2; break; }
    }
    if (braceStart === -2) continue;
    if (braceStart === -1) break;

    const prelude = css.slice(pos, braceStart).trim();
    const closeIdx = findMatchingBrace(css, braceStart);
    if (closeIdx === -1) break;
    const body = css.slice(braceStart + 1, closeIdx);
    pos = closeIdx + 1;

    if (!prelude) continue;
    if (/^@(?:media|supports|container|layer)\b/i.test(prelude)) {
      out.push(`${prelude} {\n${transformStylesheet(body, customFonts)}\n}`);
    } else if (/^@(?:keyframes|-webkit-keyframes|font-face|property|page)\b/i.test(prelude)) {
      out.push(`${prelude} {${body}}`);
    } else if (prelude.startsWith('@')) {
      // Unknown at-rule: pass through
      out.push(`${prelude} {${body}}`);
    } else {
      // GURT allows tag selectors like "div" and custom class selectors ".foo"
      const selectors = splitSelectors(prelude);
      out.push(parseRuleBody(body, selectors, customFonts));
    }
  }
  return out.filter(Boolean).join('\n');
}
