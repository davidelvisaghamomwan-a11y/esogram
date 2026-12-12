/**
 * A real QR code and a PNG of it, with no image library.
 *
 * `qrcode` builds the module grid (byte mode, error correction M). This module
 * turns that grid into an 8-bit greyscale PNG: quiet zone of 4 modules, one
 * pixel per module times a scale. The PNG uses stored (uncompressed) deflate
 * blocks, so the file is a little larger than needed but every byte is plain
 * and no encoder is required.
 *
 * The result is a data URL for an `<Image>` and a base64 string for the
 * clipboard, the share sheet or the photo library.
 */
export type QrMatrix = {
  size: number;
  /** True when the module at (x, y) is dark. */
  get: (x: number, y: number) => boolean;
};

/**
 * Build the module grid for a short text, such as a profile link.
 * The encoder is loaded on demand: its Node helpers must not reach the first
 * render of a screen.
 */
export async function buildQrMatrix(text: string): Promise<QrMatrix> {
  const QRCode = (await import('qrcode')).default;
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const data = qr.modules.data;
  return {
    size,
    get: (x, y) => Boolean(data[y * size + x]),
  };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  const crcInput = out.subarray(4, 8 + body.length);
  view.setUint32(8 + body.length, crc32(crcInput));
  return out;
}

/** zlib stream with stored blocks, so the bytes stay readable without a library. */
function zlibStore(raw: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = new Uint8Array(2 + blocks * 5 + raw.length + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let offset = 2;
  for (let block = 0; block < blocks; block += 1) {
    const start = block * 65535;
    const length = Math.min(65535, raw.length - start);
    const last = block === blocks - 1 ? 1 : 0;
    out[offset] = last;
    out[offset + 1] = length & 0xff;
    out[offset + 2] = (length >> 8) & 0xff;
    out[offset + 3] = ~length & 0xff;
    out[offset + 4] = (~length >> 8) & 0xff;
    out.set(raw.subarray(start, start + length), offset + 5);
    offset += 5 + length;
  }
  const adler = adler32(raw);
  out[offset] = (adler >>> 24) & 0xff;
  out[offset + 1] = (adler >>> 16) & 0xff;
  out[offset + 2] = (adler >>> 8) & 0xff;
  out[offset + 3] = adler & 0xff;
  return out.subarray(0, offset + 4);
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += BASE64[(triple >> 18) & 63];
    out += BASE64[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64[triple & 63] : '=';
  }
  return out;
}

/**
 * A black-and-white PNG of the QR code. `scale` pixels per module: 8 gives a
 * 200–260 px picture for a profile link, sharp enough to scan from a screen.
 */
export async function qrPngBytes(text: string, scale = 8): Promise<Uint8Array> {
  const matrix = await buildQrMatrix(text);
  const quiet = 4;
  const side = (matrix.size + quiet * 2) * scale;

  // Raw image data: one filter byte (0, none) then one pixel row.
  const raw = new Uint8Array((side + 1) * side);
  for (let y = 0; y < side; y += 1) {
    const rowStart = y * (side + 1);
    raw[rowStart] = 0;
    const moduleY = Math.floor(y / scale) - quiet;
    for (let x = 0; x < side; x += 1) {
      const moduleX = Math.floor(x / scale) - quiet;
      const dark =
        moduleX >= 0 &&
        moduleY >= 0 &&
        moduleX < matrix.size &&
        moduleY < matrix.size &&
        matrix.get(moduleX, moduleY);
      raw[rowStart + 1 + x] = dark ? 0x00 : 0xff;
    }
  }

  const ihdr = new Uint8Array(13);
  const header = new DataView(ihdr.buffer);
  header.setUint32(0, side);
  header.setUint32(4, side);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // greyscale
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filtering
  ihdr[12] = 0; // no interlace

  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibStore(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const png = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

/** `data:image/png;base64,…` — ready for an Image source. */
export async function qrPngDataUrl(text: string, scale = 8): Promise<string> {
  return `data:image/png;base64,${bytesToBase64(await qrPngBytes(text, scale))}`;
}

/** The raw base64, for a file write or the clipboard. */
export async function qrPngBase64(text: string, scale = 8): Promise<string> {
  return bytesToBase64(await qrPngBytes(text, scale));
}
