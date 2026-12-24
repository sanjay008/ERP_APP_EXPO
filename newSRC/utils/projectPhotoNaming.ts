function sanitizeSegment(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9._-]/g, "");
}

function normalizeExtension(ext?: string | null, fallback = "jpg"): string {
  const cleaned = String(ext || "")
    .replace(/^\./, "")
    .trim()
    .toLowerCase();
  if (!cleaned || cleaned === "jpeg" || cleaned === "heic" || cleaned === "heif") {
    return fallback;
  }
  return cleaned.replace(/[^a-z0-9]/g, "") || fallback;
}

export function buildFolderPhotoFilename(params: {
  folderPath: string;
  parentPath?: string | null;
  existingCount: number;
  indexOffset?: number;
  extension?: string | null;
}): string {
  const combined = [params.parentPath, params.folderPath]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join("/");

  const segments = combined
    .split(/[\\/]+/)
    .map(sanitizeSegment)
    .filter(Boolean);

  const prefix = segments.length ? segments.join("_") : "photo";
  const seq = String(Math.max(1, params.existingCount + 1 + (params.indexOffset ?? 0))).padStart(
    2,
    "0"
  );
  const ext = normalizeExtension(params.extension, "jpg");
  return `${prefix}_${seq}.${ext}`;
}
