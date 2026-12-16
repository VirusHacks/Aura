/**
 * Binary container for pre-built city geometry (written by
 * scripts/mumbai/build-assets.ts, read by the 3D world). One file holds a small
 * JSON header and several typed arrays, so the browser turns a download straight
 * into GPU buffers without parsing or triangulating anything.
 *
 * Layout: [u32 header length][header JSON, padded to 8 bytes][arrays, each 8-byte aligned]
 */

export type BinArray = Int16Array | Uint16Array | Uint32Array | Float32Array | Uint8Array;
type Kind = "i16" | "u16" | "u32" | "f32" | "u8";

interface SectionMeta {
  kind: Kind;
  offset: number;
  length: number;
}

export interface GeoBinHeader {
  [key: string]: unknown;
}

const kindOf = (a: BinArray): Kind =>
  a instanceof Int16Array ? "i16" : a instanceof Uint16Array ? "u16" : a instanceof Uint32Array ? "u32" : a instanceof Float32Array ? "f32" : "u8";

const align = (n: number) => (n + 7) & ~7;

export function packGeoBin(header: GeoBinHeader, arrays: Record<string, BinArray>): Uint8Array {
  const sections: Record<string, SectionMeta> = {};
  let offset = 0;
  for (const [name, a] of Object.entries(arrays)) {
    sections[name] = { kind: kindOf(a), offset, length: a.length };
    offset = align(offset + a.byteLength);
  }
  const json = new TextEncoder().encode(JSON.stringify({ ...header, sections }));
  const headLen = align(4 + json.length);
  const out = new Uint8Array(headLen + offset);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4);
  for (const [name, a] of Object.entries(arrays)) {
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), headLen + sections[name].offset);
  }
  return out;
}

export function unpackGeoBin<H extends GeoBinHeader = GeoBinHeader>(buffer: ArrayBuffer): { header: H; arrays: Record<string, BinArray> } {
  const view = new DataView(buffer);
  const jsonLen = view.getUint32(0, true);
  const parsed = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, jsonLen))) as H & { sections: Record<string, SectionMeta> };
  const base = align(4 + jsonLen);
  const arrays: Record<string, BinArray> = {};
  for (const [name, s] of Object.entries(parsed.sections)) {
    const at = base + s.offset;
    arrays[name] =
      s.kind === "i16"
        ? new Int16Array(buffer, at, s.length)
        : s.kind === "u16"
          ? new Uint16Array(buffer, at, s.length)
          : s.kind === "u32"
            ? new Uint32Array(buffer, at, s.length)
            : s.kind === "f32"
              ? new Float32Array(buffer, at, s.length)
              : new Uint8Array(buffer, at, s.length);
  }
  return { header: parsed, arrays };
}
