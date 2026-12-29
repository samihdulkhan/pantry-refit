import sharp from "sharp";
import { ImportError } from "@/lib/import/import-error";
import { MAX_PHOTO_BYTES, PHOTO_TOO_LARGE, READING_SIZE, WRONG_PHOTO_TYPE } from "@/lib/import/photo-rules";

/** Reads the uploaded bytes, stopping as soon as there are too many. */
export async function readUpload(request: Request): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > MAX_PHOTO_BYTES) throw new ImportError(PHOTO_TOO_LARGE);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Goes by the file's own first bytes, because its name and type can be wrong. */
function isSupported(bytes: Buffer) {
  const isJpeg = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const isPng = bytes.subarray(0, 8).equals(Buffer.from("\x89PNG\r\n\x1a\n", "latin1"));
  const isWebp = bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP";
  return isJpeg || isPng || isWebp;
}

/**
 * Decodes the whole photo, which proves it is a real picture, and returns a clean JPEG.
 * Redrawing it also drops hidden details such as where it was taken.
 */
export async function checkPhoto(bytes: Buffer): Promise<Buffer> {
  if (!isSupported(bytes)) throw new ImportError(WRONG_PHOTO_TYPE);
  try {
    return await sharp(bytes, { failOn: "error", limitInputPixels: 50_000_000 })
      .autoOrient()
      .resize({ width: READING_SIZE, height: READING_SIZE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" })
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch {
    throw new ImportError("That photo is damaged or too big to open. Try another one.");
  }
}
