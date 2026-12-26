const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy ? rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
              : raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function makeIcon(S) {
  const px = Buffer.alloc(S * S * 4);
  const cx = S / 2, cy = S / 2;
  const R = S * 0.46;
  // Triangle SDF-ish point-in-triangle with barycentric blend
  function inTri(x, y, ax, ay, bx, by, cx2, cy2) {
    const v0x = cx2 - ax, v0y = cy2 - ay, v1x = bx - ax, v1y = by - ay, v2x = x - ax, v2y = y - ay;
    const dot00 = v0x * v0x + v0y * v0y, dot01 = v0x * v1x + v0y * v1y, dot02 = v0x * v2x + v0y * v2y;
    const dot11 = v1x * v1x + v1y * v1y, dot12 = v1x * v2x + v1y * v2y;
    const inv = 1 / (dot00 * dot11 - dot01 * dot01);
    const u = (dot11 * dot02 - dot01 * dot12) * inv;
    const v = (dot00 * dot12 - dot01 * dot02) * inv;
    return u >= 0 && v >= 0 && (u + v) <= 1;
  }
  const ang = -32 * Math.PI / 180;
  const rTip = R * 0.72, rSide = R * 0.23;
  const nx = Math.cos(ang), ny = Math.sin(ang);
  const pxv = -ny, pyv = nx;
  const tipA = [cx + nx * rTip, cy + ny * rTip];
  const tipB = [cx - nx * rTip, cy - ny * rTip];
  const side1 = [cx + pxv * rSide, cy + pyv * rSide];
  const side2 = [cx - pxv * rSide, cy - pyv * rSide];
  const hubR = R * 0.1;

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * S + x) * 4;
      let col = [0, 0, 0, 0];
      // Anti-aliased circle edge
      const aa = Math.max(0, Math.min(1, R + 0.75 - dist));
      if (aa > 0) {
        // Gradient dark navy background
        const g = Math.max(0, Math.min(1, (dx + dy) / (2 * R) + 0.5));
        col = [Math.round(23 + g * 18), Math.round(36 + g * 32), Math.round(62 + g * 46), Math.round(255 * aa)];
        // Inner subtle ring
        if (Math.abs(dist - R * 0.83) < R * 0.012) {
          col = [74, 158, 255, Math.round(140 * aa)];
        }
        // Needle triangles
        if (inTri(x + 0.5, y + 0.5, tipA[0], tipA[1], side1[0], side1[1], cx, cy)) col = [86, 172, 255, 255];
        else if (inTri(x + 0.5, y + 0.5, tipA[0], tipA[1], side2[0], side2[1], cx, cy)) col = [36, 114, 232, 255];
        else if (inTri(x + 0.5, y + 0.5, tipB[0], tipB[1], side1[0], side1[1], cx, cy)) col = [235, 244, 255, 255];
        else if (inTri(x + 0.5, y + 0.5, tipB[0], tipB[1], side2[0], side2[1], cx, cy)) col = [170, 200, 240, 255];
        // Hub
        if (dist < hubR) {
          col = [24, 38, 64, 255];
          if (Math.abs(dist - hubR) < hubR * 0.18) col = [255, 255, 255, 255];
        }
      }
      px[idx] = col[0]; px[idx + 1] = col[1]; px[idx + 2] = col[2]; px[idx + 3] = col[3];
    }
  }
  return encodePNG(S, S, px);
}

fs.mkdirSync(path.join(__dirname, '..', 'assets'), { recursive: true });
fs.mkdirSync(path.join(__dirname, '..', 'build'), { recursive: true });
const png512 = makeIcon(512);
fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), png512);
fs.writeFileSync(path.join(__dirname, '..', 'assets', 'logo.png'), png512);
fs.writeFileSync(path.join(__dirname, '..', 'assets', 'logo-small.png'), makeIcon(128));

// Build ICO embedding PNG (Windows Vista+ PNG-in-ICO format)
function makeIco(pngBuf, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size; entry[1] = size >= 256 ? 0 : size;
  entry[2] = 0; entry[3] = 0;
  entry.writeUInt16LE(1, 4); entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8); entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, pngBuf]);
}
fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.ico'), makeIco(png512, 256));
console.log('Icons generated:', png512.length, 'bytes PNG');
