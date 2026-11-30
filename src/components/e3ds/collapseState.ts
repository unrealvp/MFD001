export interface UnrealState {
  bCollapsed: boolean;
  bIsBlending: boolean;
  paired?: boolean;
  bPocket?: boolean;
  bPivoter?: boolean;
  bLastHandle?: boolean;
  Width?: number;
  Height?: number;
}

const MAX_DEPTH = 4;

const toFlag = (value: unknown): boolean =>
  value === true || value === 1 || value === "1" || value === "true";

const optionalFlag = (
  record: Record<string, unknown>,
  key: string,
): boolean | undefined => (key in record ? toFlag(record[key]) : undefined);

const optionalNumber = (
  record: Record<string, unknown>,
  key: string,
): number | undefined => {
  if (!(key in record)) {
    return undefined;
  }
  const value = Number(record[key]);
  return Number.isFinite(value) ? value : undefined;
};

const findUnrealState = (
  value: unknown,
  depth: number,
): UnrealState | null => {
  if (depth > MAX_DEPTH || value === null || value === undefined) {
    return null;
  }

  if (typeof value === "string") {
    if (!value.includes("bCollapsed")) {
      return null;
    }
    try {
      return findUnrealState(JSON.parse(value), depth + 1);
    } catch {
      return null;
    }
  }

  if (typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  if ("bCollapsed" in record) {
    return {
      bCollapsed: toFlag(record.bCollapsed),
      bIsBlending: toFlag(record.bIsBlending),
      paired: optionalFlag(record, "paired"),
      bPocket: optionalFlag(record, "bPocket"),
      bPivoter: optionalFlag(record, "bPivoter"),
      bLastHandle: optionalFlag(record, "bLastHandle"),
      Width: optionalNumber(record, "Width"),
      Height: optionalNumber(record, "Height"),
    };
  }

  for (const nested of Object.values(record)) {
    const found = findUnrealState(nested, depth + 1);
    if (found) {
      return found;
    }
  }

  return null;
};

export const parseUnrealState = (event: MessageEvent): UnrealState | null =>
  findUnrealState(event.data, 0);
