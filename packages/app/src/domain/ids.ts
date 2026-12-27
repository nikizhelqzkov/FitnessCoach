const HEX = '0123456789abcdef';

/** RFC 4122 v4 identifier. Uses the platform CSPRNG when present; identifiers need uniqueness, not secrecy. */
export function newId(): string {
  const bytes = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  let out = '';
  bytes.forEach((b, i) => {
    if (i === 4 || i === 6 || i === 8 || i === 10) out += '-';
    out += (HEX[b >> 4] as string) + (HEX[b & 15] as string);
  });
  return out;
}
