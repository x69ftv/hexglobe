/**
 * Compact Run-Length Encoding for Uint16Array tile ownership boards.
 * Format: comma-separated `countryId:count` (count omitted when 1).
 * Works identically in browser (saveManager / adapters) and Node (server).
 */
export function encodeUint16Rle(arr: Uint16Array): string {
  const n = arr.length;
  if (n === 0) return '';
  const parts: string[] = [];
  let cur = arr[0];
  let run = 1;
  for (let i = 1; i < n; i++) {
    const v = arr[i];
    if (v === cur) {
      run++;
    } else {
      parts.push(run > 1 ? `${cur}:${run}` : String(cur));
      cur = v;
      run = 1;
    }
  }
  parts.push(run > 1 ? `${cur}:${run}` : String(cur));
  return parts.join(',');
}

export function decodeUint16Rle(raw: string, expectedLen: number): Uint16Array | null {
  if (!raw || expectedLen <= 0) return null;
  const out = new Uint16Array(expectedLen);
  let pos = 0;
  const parts = raw.split(',');
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const colon = p.indexOf(':');
    const tok = colon >= 0 ? p.slice(0, colon) : p;
    const count = colon >= 0 ? parseInt(p.slice(colon + 1), 10) : 1;
    if (!Number.isFinite(count) || count <= 0 || pos + count > expectedLen) return null;
    const val = parseInt(tok, 10);
    if (!Number.isFinite(val) || val < 0 || val > 65535) return null;
    out.fill(val, pos, pos + count);
    pos += count;
  }
  return pos === expectedLen ? out : null;
}
