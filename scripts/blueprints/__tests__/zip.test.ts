// @vitest-environment node
import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readZip } from "../zip";

const u16 = (n: number): Buffer => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const u32 = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u64 = (n: number): Buffer => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};

/** One-file zip. With zip64, sizes and offsets are stored the way blueprints.zip stores them. */
function makeZip(name: string, text: string, zip64: boolean): Buffer {
  const data = Buffer.from(text);
  const packed = deflateRawSync(data);
  const big = 0xffffffff;
  const local = Buffer.concat([
    u32(0x04034b50),
    u16(45),
    u16(0),
    u16(8),
    u32(0),
    u32(crc32(data)),
    u32(packed.length),
    u32(data.length),
    u16(name.length),
    u16(0),
    Buffer.from(name),
    packed,
  ]);
  const extra = zip64
    ? Buffer.concat([
        u16(1),
        u16(24),
        u64(data.length),
        u64(packed.length),
        u64(0),
      ])
    : Buffer.alloc(0);
  const central = Buffer.concat([
    u32(0x02014b50),
    u16(45),
    u16(45),
    u16(0),
    u16(8),
    u32(0),
    u32(crc32(data)),
    u32(zip64 ? big : packed.length),
    u32(zip64 ? big : data.length),
    u16(name.length),
    u16(extra.length),
    u16(0),
    u16(0),
    u16(0),
    u32(0),
    u32(zip64 ? big : 0),
    Buffer.from(name),
    extra,
  ]);
  const end64At = local.length + central.length;
  const end64 = zip64
    ? Buffer.concat([
        u32(0x06064b50),
        u64(44),
        u16(45),
        u16(45),
        u32(0),
        u32(0),
        u64(1),
        u64(1),
        u64(central.length),
        u64(local.length),
        u32(0x07064b50),
        u32(0),
        u64(end64At),
        u32(1),
      ])
    : Buffer.alloc(0);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(zip64 ? 0xffff : 1),
    u16(zip64 ? 0xffff : 1),
    u32(central.length),
    u32(zip64 ? big : local.length),
    u16(0),
  ]);
  return Buffer.concat([local, central, end64, end]);
}

describe("readZip", () => {
  it.each([false, true])("should read an entry (zip64: %s)", (zip64) => {
    const [entry, ...rest] = readZip(makeZip("a/b.jbp", '{"x":1}', zip64));
    expect(rest).toEqual([]);
    expect(entry?.name).toBe("a/b.jbp");
    expect(entry?.read().toString()).toBe('{"x":1}');
  });

  it("should refuse a corrupt entry", () => {
    const zip = makeZip("a.jbp", "hello hello hello", false);
    const crcInCentral = zip.lastIndexOf(u32(0x02014b50)) + 16;
    zip.writeUInt32LE(0, crcInCentral);
    expect(() => readZip(zip)[0]?.read()).toThrow("Corrupt entry");
  });

  it("should refuse a file that is not a zip", () => {
    expect(() => readZip(Buffer.from("not a zip"))).toThrow("Not a zip");
  });
});
