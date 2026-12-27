import { crc32, inflateRawSync } from "node:zlib";

export interface ZipEntry {
  name: string;
  read: () => Buffer;
}

const END = 0x06054b50;
const END64 = 0x06064b50;
const END64_LOCATOR = 0x07064b50;
const CENTRAL = 0x02014b50;
/** Written in a 32-bit field when the real value is in the zip64 extra field. */
const IN_EXTRA = 0xffffffff;

/** The zip64 values, in order, for whichever of the 32-bit fields say IN_EXTRA. */
function zip64Values(extra: Buffer): number[] {
  let at = 0;
  while (at + 4 <= extra.length) {
    const length = extra.readUInt16LE(at + 2);
    if (extra.readUInt16LE(at) === 1) {
      const values: number[] = [];
      for (let i = at + 4; i + 8 <= at + 4 + length; i += 8)
        values.push(Number(extra.readBigUInt64LE(i)));
      return values;
    }
    at += 4 + length;
  }
  return [];
}

/** Reads a zip held in memory. Supports zip64, which blueprints.zip needs (over 65,535 entries). */
export function readZip(zip: Buffer): ZipEntry[] {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== END) end--;
  if (end < 0) throw new Error("Not a zip file: no end record");

  let count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  if (end >= 20 && zip.readUInt32LE(end - 20) === END64_LOCATOR) {
    const end64 = Number(zip.readBigUInt64LE(end - 12));
    if (zip.readUInt32LE(end64) !== END64)
      throw new Error("Bad zip64 end record");
    count = Number(zip.readBigUInt64LE(end64 + 32));
    offset = Number(zip.readBigUInt64LE(end64 + 48));
  }

  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(offset) !== CENTRAL)
      throw new Error(`Bad zip entry ${i}`);
    const method = zip.readUInt16LE(offset + 10);
    const crc = zip.readUInt32LE(offset + 16);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const extraStart = offset + 46 + nameLength;
    const name = zip.toString("utf8", offset + 46, extraStart);
    const large = zip64Values(
      zip.subarray(extraStart, extraStart + extraLength),
    );
    const field = (at: number): number => {
      const value = zip.readUInt32LE(offset + at);
      if (value !== IN_EXTRA) return value;
      const actual = large.shift();
      if (actual === undefined) throw new Error(`Bad zip64 entry: ${name}`);
      return actual;
    };
    field(24); // Unpacked size: unused, but it comes first in the extra field.
    const size = field(20);
    const local = field(42);

    entries.push({
      name,
      read: () => {
        const start =
          local +
          30 +
          zip.readUInt16LE(local + 26) +
          zip.readUInt16LE(local + 28);
        const packed = zip.subarray(start, start + size);
        if (method !== 0 && method !== 8)
          throw new Error(`Unsupported compression ${method}: ${name}`);
        const data = method === 8 ? inflateRawSync(packed) : packed;
        if (crc32(data) !== crc) throw new Error(`Corrupt entry: ${name}`);
        return data;
      },
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
