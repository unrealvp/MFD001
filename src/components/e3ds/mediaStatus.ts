export type MediaKind = "capture" | "record";

export type MediaState =
  | "capturing"
  | "recording"
  | "finalizing"
  | "uploading"
  | "ready"
  | "error";

export interface MediaStatus {
  kind: MediaKind;
  state: MediaState;
  seconds?: number;
  maxSeconds?: number;
  progress?: number;
  url?: string;
  name?: string;
  path?: string;
  error?: string;
}

const MAX_DEPTH = 4;

const findMediaStatus = (value: unknown, depth: number): MediaStatus | null => {
  if (depth > MAX_DEPTH || value === null || value === undefined) {
    return null;
  }

  if (typeof value === "string") {
    if (!value.includes("mediaStatus")) {
      return null;
    }
    try {
      return findMediaStatus(JSON.parse(value), depth + 1);
    } catch {
      return null;
    }
  }

  if (typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  if (
    record.type === "mediaStatus" &&
    (record.kind === "capture" || record.kind === "record") &&
    typeof record.state === "string"
  ) {
    return record as unknown as MediaStatus;
  }

  for (const nested of Object.values(record)) {
    const found = findMediaStatus(nested, depth + 1);
    if (found) {
      return found;
    }
  }

  return null;
};

export const parseMediaStatus = (event: MessageEvent): MediaStatus | null =>
  findMediaStatus(event.data, 0);

export const downloadFromUrl = (url: string, name?: string): void => {
  const link = document.createElement("a");
  link.href = url;
  if (name) {
    link.download = name;
  }
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
};
