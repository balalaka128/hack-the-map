import { describe, expect, it } from 'vitest';
import { formatBits, layout, qrMatrix, qrPath, reedSolomon } from './qr';

const MASK_TESTS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0
];

/** Independent check: read the format bits, unmask, rebuild codewords, verify the Reed-Solomon remainder and decode the bytes. */
function decode(m: boolean[][]): string {
  const size = m.length, version = (size - 17) / 4;
  let bits = 0;
  for (let i = 0; i <= 5; i++) bits |= Number(m[i][8]) << i;
  bits |= Number(m[7][8]) << 6; bits |= Number(m[8][8]) << 7; bits |= Number(m[8][7]) << 8;
  for (let i = 9; i < 15; i++) bits |= Number(m[8][14 - i]) << i;
  const mask = [0, 1, 2, 3, 4, 5, 6, 7].find(k => formatBits(k) === bits);
  expect(mask).toBeDefined();
  const { order } = layout(version);
  const stream = order.map(([x, y]) => (m[y][x] !== MASK_TESTS[mask!](x, y) ? 1 : 0));
  const words: number[] = [];
  for (let i = 0; i + 8 <= stream.length; i += 8) words.push(parseInt(stream.slice(i, i + 8).join(''), 2));
  const ec = [7, 10, 15, 20, 26][version - 1];
  const data = words.slice(0, words.length - ec);
  expect(reedSolomon(data, ec)).toEqual(words.slice(data.length, data.length + ec));
  expect(data[0] >> 4).toBe(4);
  const length = ((data[0] & 15) << 4) | (data[1] >> 4);
  const out: number[] = [];
  for (let i = 0; i < length; i++) out.push(((data[i + 1] & 15) << 4) | (data[i + 2] >> 4));
  return new TextDecoder().decode(new Uint8Array(out));
}

describe('qr encoder', () => {
  it('format bits match the standard table', () => {
    expect(formatBits(0)).toBe(0b111011111000100);
    expect(formatBits(4)).toBe(0b110011000101111);
  });
  it('encodes and decodes texts of several versions', () => {
    for (const text of ['A', 'https://example.org/', 'https://htm.example.org/#s=es.1.food,rest,hygiene.2026-11-28', 'x'.repeat(100), 'Barcelona ñ ç ا']) {
      const matrix = qrMatrix(text)!;
      expect(matrix).not.toBeNull();
      expect(decode(matrix)).toBe(text);
    }
  });
  it('rejects text that is too long and builds a path', () => {
    expect(qrMatrix('x'.repeat(200))).toBeNull();
    expect(qrPath(qrMatrix('A')!).startsWith('M0 0')).toBe(true);
  });
  it('reserves the same function area for each version', () => {
    for (const v of [1, 2, 5]) {
      const { size, fixed, order } = layout(v);
      expect(fixed.length).toBe(size);
      expect(order.length).toBeGreaterThan(0);
      expect(new Set(order.map(p => p.join())).size).toBe(order.length);
    }
  });
});
