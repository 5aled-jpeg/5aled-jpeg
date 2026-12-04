import zlib from 'node:zlib';

const ASCII_CHARS = ' .:-=+csS#%@';
const GREEN_PALETTE = [
  '#196c2e',
  '#2ea043',
  '#3fb950',
  '#56d364',
  '#7ee787',
];

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Minimal pure-Node PNG decoder supporting 8-bit Grayscale, RGB, RGBA, Grayscale+Alpha, and Indexed PNGs.
 */
export function decodePng(buffer) {
  const sig = '89504e470d0a1a0a';
  if (buffer.subarray(0, 8).toString('hex') !== sig) {
    throw new Error('Not a valid PNG buffer');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette = null;
  const idatChunks = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || interlace !== 0) {
    throw new Error(`Unsupported PNG format (bitDepth=${bitDepth}, interlace=${interlace})`);
  }

  const channelsMap = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const bpp = channelsMap[colorType];
  if (!bpp) throw new Error(`Unsupported PNG colorType=${colorType}`);

  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const raw = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y++) {
    const filterType = inflated[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;

    for (let x = 0; x < stride; x++) {
      const val = inflated[rowStart + x];
      const a = x >= bpp ? raw[outStart + x - bpp] : 0;
      const b = y > 0 ? raw[outStart - stride + x] : 0;
      const c = x >= bpp && y > 0 ? raw[outStart - stride + x - bpp] : 0;

      let recon = val;
      if (filterType === 1) recon = (val + a) & 0xff;
      else if (filterType === 2) recon = (val + b) & 0xff;
      else if (filterType === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;

      raw[outStart + x] = recon;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const src = i * bpp;
    const dst = i * 4;
    if (colorType === 0) {
      rgba[dst] = rgba[dst + 1] = rgba[dst + 2] = raw[src];
      rgba[dst + 3] = 255;
    } else if (colorType === 2) {
      rgba[dst] = raw[src];
      rgba[dst + 1] = raw[src + 1];
      rgba[dst + 2] = raw[src + 2];
      rgba[dst + 3] = 255;
    } else if (colorType === 3 && palette) {
      const idx = raw[src] * 3;
      rgba[dst] = palette[idx];
      rgba[dst + 1] = palette[idx + 1];
      rgba[dst + 2] = palette[idx + 2];
      rgba[dst + 3] = 255;
    } else if (colorType === 4) {
      rgba[dst] = rgba[dst + 1] = rgba[dst + 2] = raw[src];
      rgba[dst + 3] = raw[src + 1];
    } else if (colorType === 6) {
      rgba[dst] = raw[src];
      rgba[dst + 1] = raw[src + 1];
      rgba[dst + 2] = raw[src + 2];
      rgba[dst + 3] = raw[src + 3];
    }
  }

  return { width, height, rgba };
}

/**
 * Converts a decoded PNG image into colored ASCII matrix lines for the Neofetch card.
 */
export function imageToAsciiLines(img, { cols = 42, rows = 29, crop = { x: 0, y: 0, w: 1, h: 1 } } = {}) {
  const cropX = Math.floor(img.width * (crop.x ?? 0));
  const cropY = Math.floor(img.height * (crop.y ?? 0));
  const cropW = Math.max(1, Math.floor(img.width * (crop.w ?? 1)));
  const cropH = Math.max(1, Math.floor(img.height * (crop.h ?? 1)));

  const lines = [];
  for (let r = 0; r < rows; r++) {
    const y0 = cropY + Math.floor((r / rows) * cropH);
    const y1 = Math.max(y0 + 1, cropY + Math.floor(((r + 1) / rows) * cropH));
    const runs = [];

    for (let c = 0; c < cols; c++) {
      const x0 = cropX + Math.floor((c / cols) * cropW);
      const x1 = Math.max(x0 + 1, cropX + Math.floor(((c + 1) / cols) * cropW));

      let sumLum = 0;
      let count = 0;
      for (let py = y0; py < Math.min(y1, img.height); py++) {
        for (let px = x0; px < Math.min(x1, img.width); px++) {
          const idx = (py * img.width + px) * 4;
          const alpha = img.rgba[idx + 3] / 255;
          const lum = (0.299 * img.rgba[idx] + 0.587 * img.rgba[idx + 1] + 0.114 * img.rgba[idx + 2]) * alpha;
          sumLum += lum;
          count++;
        }
      }

      const avg = count > 0 ? sumLum / count : 0;
      // Apply gentle gamma curve so mid-dark portrait details pop cleanly in terminal ASCII
      const linear = Math.max(0, Math.min(1, (avg - 10) / 225));
      const norm = Math.pow(linear, 0.72);
      const charIdx = Math.min(ASCII_CHARS.length - 1, Math.floor(norm * (ASCII_CHARS.length - 1)));
      const colorIdx = Math.min(GREEN_PALETTE.length - 1, Math.floor(norm * (GREEN_PALETTE.length - 1)));
      const ch = ASCII_CHARS[charIdx];
      const color = GREEN_PALETTE[colorIdx];

      if (runs.length > 0 && runs[runs.length - 1].color === color) {
        runs[runs.length - 1].text += ch;
      } else {
        runs.push({ color, text: ch });
      }
    }
    lines.push(runs);
  }
  return lines;
}
