import type { PrintPosition } from "../../lib/store/types";

export const PRINT_POSITION_BUCKET = "packaging-print-positions";
export const MAX_PRINT_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_PRINT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export interface StorageBucketLike {
  upload(
    path: string,
    file: File,
    options?: { contentType?: string; upsert?: boolean },
  ): Promise<{ data: { path: string } | null; error: { message: string } | null }>;
  createSignedUrls(
    paths: string[],
    expiresIn: number,
  ): Promise<{ data: { path: string | null; signedUrl: string; error: string | null }[] | null; error: { message: string } | null }>;
  remove(paths: string[]): Promise<{ error: { message: string } | null }>;
}

export interface StorageClientLike {
  storage: {
    from(bucket: string): StorageBucketLike;
  };
}

export function validatePrintImage(file: Pick<File, "name" | "type" | "size">): string | null {
  const mime = String(file.type || "").toLowerCase();
  const hasAllowedMime = (ALLOWED_PRINT_IMAGE_TYPES as readonly string[]).includes(mime);
  const hasAllowedExt = /\.(png|jpe?g|webp)$/i.test(String(file.name || ""));
  if (!hasAllowedMime && !hasAllowedExt) {
    return "Only PNG, JPG, or WebP images are supported";
  }
  if (!file.size || file.size > MAX_PRINT_IMAGE_BYTES) {
    return "Image must be smaller than 5 MB";
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extOf(file: Pick<File, "name" | "type">): string {
  const m = /\.(png|jpe?g|webp)$/i.exec(file.name || "");
  if (m) return m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  return "jpg";
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function buildStoragePath(packagingId: string, file: Pick<File, "name" | "type">): string {
  const folder = packagingId.trim().replace(/[^a-zA-Z0-9_-]/g, "") || "draft";
  return `${folder}/${newId()}.${extOf(file)}`;
}

export async function uploadPrintPositionImage(
  client: StorageClientLike,
  packagingId: string,
  file: File,
): Promise<Pick<PrintPosition, "id" | "storagePath" | "fileName" | "contentType" | "sizeBytes">> {
  const err = validatePrintImage(file);
  if (err) throw new Error(err);
  const path = buildStoragePath(packagingId, file);
  const contentType = file.type || (extOf(file) === "png" ? "image/png" : extOf(file) === "webp" ? "image/webp" : "image/jpeg");
  const { data, error } = await client.storage
    .from(PRINT_POSITION_BUCKET)
    .upload(path, file, { contentType, upsert: false });
  if (error) throw new Error(`Image upload failed: ${error.message}`);
  return {
    id: newId(),
    storagePath: data?.path || path,
    fileName: file.name,
    contentType,
    sizeBytes: file.size,
  };
}

export async function resolvePrintPositionUrls(
  client: StorageClientLike,
  positions: PrintPosition[],
): Promise<Record<string, string>> {
  const withPaths = positions.filter((p) => p.storagePath);
  if (!withPaths.length) return {};
  const paths = withPaths.map((p) => p.storagePath);
  const { data, error } = await client.storage
    .from(PRINT_POSITION_BUCKET)
    .createSignedUrls(paths, 3600);
  if (error || !Array.isArray(data)) return {};
  const byPath = new Map<string, string>();
  for (const row of data) {
    if (row.path && row.signedUrl) byPath.set(row.path, row.signedUrl);
  }
  const out: Record<string, string> = {};
  for (const p of withPaths) {
    const url = byPath.get(p.storagePath);
    if (url) out[p.id] = url;
  }
  return out;
}

export async function deletePrintPositionImages(
  client: StorageClientLike,
  paths: string[],
): Promise<void> {
  const clean = paths.map((p) => p.trim()).filter(Boolean);
  if (!clean.length) return;
  await client.storage.from(PRINT_POSITION_BUCKET).remove(clean);
}
