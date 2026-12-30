// Base45 (RFC 9285): turns bytes into the 45 characters QR codes store most
// compactly. Plain text survives every QR reader; raw bytes do not.
const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

export function toBase45(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 2) {
    if (i + 1 < b.length) {
      const n = b[i]! * 256 + b[i + 1]!;
      s += A[n % 45]! + A[Math.floor(n / 45) % 45]! + A[Math.floor(n / 2025)]!;
    } else s += A[b[i]! % 45]! + A[Math.floor(b[i]! / 45)]!;
  }
  return s;
}

export function fromBase45(s: string): Uint8Array | null {
  if (s.length % 3 === 1) return null;
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 3) {
    const v = [...s.slice(i, i + 3)].map((c) => A.indexOf(c));
    if (v.includes(-1)) return null;
    const n = v[0]! + v[1]! * 45 + (v[2] ?? 0) * 2025;
    if (v.length === 3) {
      if (n > 65535) return null;
      out.push(n >> 8, n & 255);
    } else {
      if (n > 255) return null;
      out.push(n);
    }
  }
  return Uint8Array.from(out);
}
