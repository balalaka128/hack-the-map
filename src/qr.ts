// Minimal QR encoder: byte mode, error correction level L, versions 1 to 5 (up to 106 bytes).
// Used only for the printed link to the online version, so there is no dependency.
const CAPACITY = [19, 34, 55, 80, 108];
const EC_WORDS = [7, 10, 15, 20, 26];
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

export function reedSolomon(data: number[], count: number): number[] {
  let gen = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
    gen = next;
  }
  const rest = new Array(count).fill(0);
  for (const d of data) {
    const f = d ^ rest.shift()!;
    rest.push(0);
    if (f) for (let j = 0; j < count; j++) rest[j] ^= mul(gen[j + 1], f);
  }
  return rest;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0
];

export function formatBits(mask: number): number {
  const data = (1 << 3) | mask; // level L = 01
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  return ((data << 10) | rem) ^ 0x5412;
}

/** Positions of data modules in reading order, and the matrix of reserved (function) modules. */
export function layout(version: number): { size: number; fixed: boolean[][]; order: [number, number][] } {
  const size = 17 + 4 * version;
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const box = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < size && y < size) fixed[y][x] = true;
  };
  box(0, 0, 9, 9); box(size - 8, 0, 8, 9); box(0, size - 8, 9, 8);
  for (let i = 0; i < size; i++) { fixed[6][i] = true; fixed[i][6] = true; }
  if (version > 1) box(size - 9, size - 9, 5, 5);
  const order: [number, number][] = [];
  let up = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let n = 0; n < size; n++) {
      const y = up ? size - 1 - n : n;
      for (const x of [right, right - 1]) if (!fixed[y][x]) order.push([x, y]);
    }
    up = !up;
  }
  return { size, fixed, order };
}

function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  const line = (get: (i: number) => boolean) => {
    let run = 1, bits = 0;
    for (let i = 0; i < n; i++) {
      if (i && get(i) === get(i - 1)) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1;
      bits = ((bits << 1) | (get(i) ? 1 : 0)) & 0x7ff;
      if (i >= 10 && (bits === 0x05d || bits === 0x5d0)) score += 40;
    }
  };
  for (let a = 0; a < n; a++) { line(i => m[a][i]); line(i => m[i][a]); }
  let dark = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (m[y][x]) dark++;
    if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) score += 3;
  }
  return score + (Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1) * 10;
}

/** Returns the module matrix (true = dark) without quiet zone, or null when the text does not fit. */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = CAPACITY.findIndex(c => c - 2 >= bytes.length) + 1;
  if (!version) return null;
  const bits: number[] = [];
  const push = (value: number, count: number) => { for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(4, 4); push(bytes.length, 8); bytes.forEach(b => push(b, 8));
  const total = CAPACITY[version - 1] * 8;
  push(0, Math.min(4, total - bits.length));
  while (bits.length % 8) bits.push(0);
  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; words.length < CAPACITY[version - 1]; pad ^= 0xec ^ 0x11) words.push(pad);
  const all = [...words, ...reedSolomon(words, EC_WORDS[version - 1])];
  const stream: boolean[] = [];
  all.forEach(w => { for (let i = 7; i >= 0; i--) stream.push(Boolean((w >> i) & 1)); });

  const { size, fixed, order } = layout(version);
  let best: boolean[][] | null = null, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
    order.forEach(([x, y], i) => { m[y][x] = Boolean(stream[i]) !== MASKS[mask](x, y); });
    const set = (x: number, y: number, v: boolean) => { m[y][x] = v; };
    const finder = (cx: number, cy: number) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    for (let i = 8; i < size - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
    if (version > 1) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    const f = formatBits(mask), bit = (i: number) => Boolean((f >> i) & 1);
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
    const score = penalty(m);
    if (score < bestScore) { bestScore = score; best = m; }
  }
  return best;
}

/** One SVG path for all dark modules (1 unit per module), with a quiet zone of 2 modules added by the caller via viewBox. */
export function qrPath(matrix: boolean[][]): string {
  let d = '';
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) { x++; continue; }
      let end = x;
      while (end < row.length && row[end]) end++;
      d += `M${x} ${y}h${end - x}v1h-${end - x}z`;
      x = end;
    }
  });
  return d;
}
