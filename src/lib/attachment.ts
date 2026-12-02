import { t } from "@/i18n";

/** A photo or PDF stored on an item; the data URL's MIME type tells them apart. */
export interface Attachment {
  id: string;
  name: string;
  /**
   * `data:image/jpeg;…` (compressed photo) or `data:application/pdf;…` (file as uploaded), stored
   * inline so the encrypted vault — and its backups — carry it.
   */
  dataUrl: string;
}

const PDF_MIME = "application/pdf";
const PDF_DATA_URL_PREFIX = `data:${PDF_MIME};`;
/** PDFs are stored as uploaded (no re-encoding), and the whole vault is rewritten on each save. */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/**
 * Longest edge kept for stored photos. Large enough to read a lab report when zoomed in, small
 * enough that the whole vault — re-encrypted and rewritten on every save — stays light.
 */
const MAX_IMAGE_EDGE = 2000;
const JPEG_QUALITY = 0.85;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(t("attachment.imageReadFailed")));
    image.src = src;
  });
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(t("attachment.imageReadFailed")));
    reader.readAsDataURL(file);
  });
}

/** Downscale + re-encode an image file as a JPEG data URL for inline vault storage. */
export async function compressImage(file: File): Promise<Attachment> {
  const image = await loadImage(await readAsDataUrl(file));
  const scale = Math.min(
    1,
    MAX_IMAGE_EDGE / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error(t("attachment.imageProcessFailed"));
  // JPEG has no alpha; paint white first so transparent PNG screenshots stay legible.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return {
    id: crypto.randomUUID(),
    name: file.name,
    dataUrl: canvas.toDataURL("image/jpeg", JPEG_QUALITY),
  };
}

export function isPdf(attachment: Attachment): boolean {
  return attachment.dataUrl.startsWith(PDF_DATA_URL_PREFIX);
}

function isPdfFile(file: File): boolean {
  return file.type === PDF_MIME || file.name.toLowerCase().endsWith(".pdf");
}

async function readPdf(file: File): Promise<Attachment> {
  if (file.size > MAX_PDF_BYTES) {
    throw new Error(t("attachment.fileTooLarge", { name: file.name }));
  }
  // Some pickers report no MIME type; normalise so `isPdf` can recognise the stored file.
  const dataUrl = (await readAsDataUrl(file)).replace(
    /^data:[^;]*;/,
    PDF_DATA_URL_PREFIX,
  );
  return { id: crypto.randomUUID(), name: file.name, dataUrl };
}

/** Turn an uploaded file into an attachment: photos are compressed, PDFs kept as-is. */
export function readAttachment(file: File): Promise<Attachment> {
  if (isPdfFile(file)) return readPdf(file);
  if (file.type.startsWith("image/")) return compressImage(file);
  return Promise.reject(
    new Error(t("attachment.fileUnsupported", { name: file.name })),
  );
}

/**
 * Read several picked files. One bad file (too big, wrong type) doesn't drop the others; the first
 * failure comes back as a message to show. `read` is swappable for tests.
 */
export async function readAttachments(
  files: Iterable<File>,
  read: (file: File) => Promise<Attachment> = readAttachment,
): Promise<{ added: Attachment[]; error: string | null }> {
  const results = await Promise.allSettled(
    [...files].map((file) => read(file)),
  );
  const added = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  const failed = results.find(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  const error = !failed
    ? null
    : failed.reason instanceof Error
      ? failed.reason.message
      : t("attachment.fileAddFailed");
  return { added, error };
}

/** Decode a base64 data URL without `fetch` (the CSP's connect-src does not allow `data:`). */
export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",", 2);
  const mime = /^data:([^;]+)/.exec(header)?.[1] ?? "";
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}
