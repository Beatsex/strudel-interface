const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const record = (...fields: [value: number, bytes: 2 | 4][]) => {
  const out = new Uint8Array(fields.reduce((sum, [, n]) => sum + n, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [value, bytes] of fields) {
    if (bytes === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += bytes;
  }
  return out;
};

/** A ZIP without compression (audio barely shrinks). shortcut: no ZIP64, so under 4 GB in all. */
export function storeZip(files: { name: string; data: Uint8Array }[]): Uint8Array[] {
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let at = 0;
  for (const { name, data } of files) {
    const path = new TextEncoder().encode(name);
    // Version, UTF-8 names, stored, no time, 1980-01-01, checksum, both sizes, name length, no extra
    const shared: [number, 2 | 4][] = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [path.length, 2], [0, 2]];
    const local = record([0x04034b50, 4], ...shared);
    index.push(record([0x02014b50, 4], [20, 2], ...shared, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), path);
    parts.push(local, path, data);
    at += local.length + path.length + data.length;
  }
  const size = index.reduce((sum, p) => sum + p.length, 0);
  return [...parts, ...index, record([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2])];
}
