/**
 * Reads when a photo was taken ("YYYY-MM-DD", in the camera's local time)
 * from a JPEG's EXIF data. Returns null when the file has no date, for
 * example screenshots, edited or downloaded images, or non-JPEG files.
 */
export async function photoTakenDate(file: File): Promise<string | null> {
  const buf = await file.slice(0, 256 * 1024).arrayBuffer();
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null; // not a JPEG
  let off = 2;
  while (off + 4 <= v.byteLength) {
    if (v.getUint8(off) !== 0xff) return null;
    const marker = v.getUint8(off + 1);
    const size = v.getUint16(off + 2);
    if (marker === 0xe1 && off + 10 <= v.byteLength && v.getUint32(off + 4) === 0x45786966) {
      return readExif(v, off + 10, Math.min(v.byteLength, off + 2 + size));
    }
    if (marker === 0xda) return null; // image data starts, no EXIF
    off += 2 + size;
  }
  return null;
}

function readExif(v: DataView, tiff: number, end: number): string | null {
  const little = v.getUint16(tiff) === 0x4949;
  const u16 = (o: number) => v.getUint16(o, little);
  const u32 = (o: number) => v.getUint32(o, little);
  const inRange = (o: number, n: number) => o >= tiff && o + n <= end;

  const entries = (ifd: number) => {
    const out = new Map<number, number>();
    if (!inRange(ifd, 2)) return out;
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (!inRange(e, 12)) break;
      out.set(u16(e), e);
    }
    return out;
  };
  const ascii = (e: number) => {
    const count = u32(e + 4);
    const at = count > 4 ? tiff + u32(e + 8) : e + 8;
    if (!inRange(at, Math.min(count, 19))) return null;
    let s = "";
    for (let i = 0; i < Math.min(count, 19); i++) s += String.fromCharCode(v.getUint8(at + i));
    const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(s);
    return m && m[1] !== "0000" ? `${m[1]}-${m[2]}-${m[3]}` : null;
  };

  const ifd0 = entries(tiff + u32(tiff + 4));
  const exifPtr = ifd0.get(0x8769);
  if (exifPtr !== undefined) {
    const exif = entries(tiff + u32(exifPtr + 8));
    for (const tag of [0x9003, 0x9004]) {
      const e = exif.get(tag); // DateTimeOriginal, DateTimeDigitized
      if (e !== undefined) {
        const d = ascii(e);
        if (d) return d;
      }
    }
  }
  return null;
}
