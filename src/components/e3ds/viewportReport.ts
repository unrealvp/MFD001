import { sendPayloadToUE } from "./e3dsBridge";

export interface ViewportFreeRect {
  uL: number;
  uR: number;
  vB: number;
  vT: number;
  aspect: number;
}

const round = (value: number): number => Math.round(value * 10000) / 10000;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export const computeFreeRect = (
  frame: DOMRect,
  obstacle: DOMRect | null,
): ViewportFreeRect | null => {
  if (frame.width <= 0 || frame.height <= 0) {
    return null;
  }

  const aspect = round(frame.width / frame.height);
  const full: ViewportFreeRect = { uL: 0, uR: 1, vB: 0, vT: 1, aspect };

  if (!obstacle || obstacle.width <= 0 || obstacle.height <= 0) {
    return full;
  }

  const uR = clamp01((obstacle.left - frame.left) / frame.width);
  const vB = clamp01((frame.bottom - obstacle.top) / frame.height);

  return uR >= 1 - vB
    ? { ...full, uR: round(uR) }
    : { ...full, vB: round(vB) };
};

export const createViewportReporter = (delayMs = 150) => {
  let timer: number | undefined;
  let lastKey = "";

  const send = (rect: ViewportFreeRect | null, force = false) => {
    if (!rect) {
      return;
    }
    const key = `${rect.uL}|${rect.uR}|${rect.vB}|${rect.vT}|${rect.aspect}`;
    if (!force && key === lastKey) {
      return;
    }
    if (sendPayloadToUE({ pViewport: rect })) {
      lastKey = key;
    }
  };

  return {
    schedule: (read: () => ViewportFreeRect | null) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => send(read()), delayMs);
    },
    flush: (read: () => ViewportFreeRect | null) => {
      window.clearTimeout(timer);
      send(read(), true);
    },
    dispose: () => window.clearTimeout(timer),
  };
};
