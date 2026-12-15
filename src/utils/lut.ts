/** .cube LUT reader and a preview look taken from the LUT values. */

export type ParsedCube = {
  size: number;
  /** Output RGB rows (0 to 1), in file order: red varies fastest. */
  rows: [number, number, number][];
};

/** Reads LUT_3D_SIZE and the first 3D table of a .cube file. Returns null when invalid. */
export function parseCubeLut(text: string): ParsedCube | null {
  if (!/LUT_3D_SIZE/i.test(text)) return null;
  let size = 0;
  const rows: [number, number, number][] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (/^LUT_3D_SIZE/i.test(line)) {
      const value = Number(line.split(/\s+/)[1]);
      if (Number.isFinite(value) && value > 1 && value <= 65) size = Math.round(value);
      continue;
    }
    if (/^LUT_1D_SIZE/i.test(line)) {
      // 1D LUTs cannot be sampled as a 3D table here.
      return null;
    }
    if (/^[A-Za-z_]/i.test(line)) continue;
    const parts = line.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every((value) => Number.isFinite(value))) {
      rows.push([parts[0], parts[1], parts[2]]);
    }
  }
  if (size < 2 || rows.length < size * size * size) return null;
  return { size, rows: rows.slice(0, size * size * size) };
}

function toHex(value: number): string {
  return Math.round(Math.max(0, Math.min(1, value)) * 255)
    .toString(16)
    .padStart(2, '0');
}

/**
 * A preview look from the LUT: the output colour for a neutral mid grey input.
 * The preview shows this as a tint; the file itself stays the source of truth
 * for the export pipeline.
 */
export function cubePreviewLook(parsed: ParsedCube): { tint: string; opacity: number } {
  const { size, rows } = parsed;
  const index = (input: number) => Math.min(size - 1, Math.max(0, Math.round(input * (size - 1))));
  const r = index(0.5);
  const g = index(0.5);
  const b = index(0.5);
  const row = rows[r + g * size + b * size * size] ?? rows[Math.floor(rows.length / 2)];
  const [outR, outG, outB] = row;
  const delta = (Math.abs(outR - 0.5) + Math.abs(outG - 0.5) + Math.abs(outB - 0.5)) / 3;
  // Push the sampled output colour away from mid grey so the tint is visible.
  const saturation = 0.55;
  const tintR = 0.5 + (outR - 0.5) * (1 + saturation);
  const tintG = 0.5 + (outG - 0.5) * (1 + saturation);
  const tintB = 0.5 + (outB - 0.5) * (1 + saturation);
  return {
    tint: `#${toHex(tintR)}${toHex(tintG)}${toHex(tintB)}`,
    opacity: Math.min(0.55, Math.max(0.1, 0.12 + delta * 1.4)),
  };
}
