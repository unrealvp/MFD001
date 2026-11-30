import { useEffect, useMemo, useRef, useState } from "react";
import { IoClose } from "react-icons/io5";
import {
  TbLayoutSidebarRight,
  TbLayoutSidebarRightFilled,
} from "react-icons/tb";
import type { IconType } from "react-icons";
import { PANEL_SHARED_UI } from "./constants/panelsConfig";
import {
  findInputPlaceholderKey,
  resolveInputPayload,
  type ItemPayload,
  type PayloadItem,
} from "./e3ds/payloadItemFactory";
import {
  isReadyStageMessage,
  isResetStageMessage,
  sendPayloadToUE,
  subscribeToE3DSMessages,
} from "./e3ds/e3dsBridge";
import { parseUnrealState } from "./e3ds/collapseState";
import {
  computeFreeRect,
  createViewportReporter,
} from "./e3ds/viewportReport";
import {
  downloadFromUrl,
  parseMediaStatus,
  type MediaStatus,
} from "./e3ds/mediaStatus";
import { Configurator } from "./configurator/Configurator";
import { FormNumericInput } from "./formUtils/FormNumericInput";
import {
  clampByUnit,
  cmToInches,
  convertDimensionValue,
  DIMENSION_DEFAULT_CM,
  getDimensionLimits,
  normalizeToCm,
  type DimensionUnit,
  type LayoutMode,
} from "./formUtils/UnitsConversor";
import {
  ANIMATE_REVERSE_LABEL,
  ANIMATE_SWITCH,
  CAPTURE_ITEM,
  COLLAPSE_SKIP_LABEL,
  COLLAPSE_SWITCH,
  DEFAULT_VIEW_PAYLOAD,
  DIMENSIONS_ITEMS,
  LAST_HANDLE_SWITCH,
  MODULES_SWITCH,
  PIVOTER_SWITCH,
  RECORD_SWITCH,
  REQUEST_STATE_PAYLOAD,
  TOGGLE_POCKET_VISIBILITY,
} from "./payload";

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  onSelectItem: (payload: ItemPayload) => void;
}

interface DimensionRow {
  id: string;
  payload: ItemPayload;
  payloadKey: string;
  icon: IconType;
}

const createInitialDraftValues = (): Record<string, number> => {
  const initialValues: Record<string, number> = {};

  for (const item of DIMENSIONS_ITEMS) {
    const payloadKey = findInputPlaceholderKey(item.payload);

    if (!payloadKey) {
      continue;
    }

    const defaultCm = DIMENSION_DEFAULT_CM[payloadKey];

    // Fields with an explicit default start there; the rest start at their
    // own minimum. Both are expressed in inches, the default unit.
    initialValues[payloadKey] =
      typeof defaultCm === "number"
        ? clampByUnit(cmToInches(defaultCm), "in", payloadKey)
        : getDimensionLimits(payloadKey, "in").min;
  }

  return initialValues;
};

const getItemLabel = (item: PayloadItem | undefined): string => {
  if (!item) {
    return "";
  }
  return item.display.kind === "text"
    ? item.display.text
    : item.display.ariaLabel;
};

const toggleButtonClass = (active: boolean, disabled: boolean): string => {
  return (
    "pointer-events-auto rounded border px-[8.8px] py-[3.3px] text-[9.9px] font-semibold uppercase tracking-wide transition-all text-white/80 hover:bg-white/[0.16] hover:text-white " +
    (active ? "border-white" : "border-white/40") +
    " " +
    (disabled ? "cursor-not-allowed opacity-40" : "")
  );
};

type RecordUiState = "idle" | "recording" | "finalizing" | "uploading";

const CAPTURE_WATCHDOG_MS = 60_000;
const RECORD_WATCHDOG_MS = 120_000;

const formatClock = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const formatPercent = (progress: number): string =>
  `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`;

const formatDimensionLabel = (payloadKey: string): string => {
  const baseKey = payloadKey.startsWith("p") ? payloadKey.slice(1) : payloadKey;
  return baseKey.charAt(0).toUpperCase() + baseKey.slice(1);
};

export function Sidebar({ isOpen, onToggle, onSelectItem }: SidebarProps) {
  const [dimensionUnit, setDimensionUnit] = useState<DimensionUnit>("in");
  const [partitionLocation, setPartitionLocation] = useState("");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [isPaired, setIsPaired] = useState(false);
  const [isPivoter, setIsPivoter] = useState(false);
  const [isLever, setIsLever] = useState(false);
  // false = pocket visible (Show); true = oculto (Hide -> palabra tachada).
  const [isPocketHidden, setIsPocketHidden] = useState(false);
  const [recordState, setRecordState] = useState<RecordUiState>("idle");
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordProgress, setRecordProgress] = useState(0);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureProgress, setCaptureProgress] = useState<number | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<
    Record<string, number | undefined>
  >(() => createInitialDraftValues());
  // Last accepted value per field; a rejected commit reverts the draft here.
  const [committedValues, setCommittedValues] = useState<
    Record<string, number | undefined>
  >(() => createInitialDraftValues());

  const rootRef = useRef<HTMLDivElement | null>(null);
  const viewportReporterRef = useRef(createViewportReporter());
  const dimensionUnitRef = useRef<DimensionUnit>(dimensionUnit);
  const committedValuesRef = useRef(committedValues);

  useEffect(() => {
    dimensionUnitRef.current = dimensionUnit;
  }, [dimensionUnit]);

  useEffect(() => {
    committedValuesRef.current = committedValues;
  }, [committedValues]);

  const readFreeRect = () => {
    const frameElement = document.getElementById("iframe_1");
    const frame = frameElement
      ? frameElement.getBoundingClientRect()
      : new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    const obstacle = rootRef.current?.getBoundingClientRect() ?? null;
    return computeFreeRect(frame, obstacle);
  };

  useEffect(() => {
    const reporter = viewportReporterRef.current;
    const schedule = () => reporter.schedule(readFreeRect);
    const root = rootRef.current;
    const observer = new ResizeObserver(schedule);
    if (root) {
      observer.observe(root);
    }
    const frameElement = document.getElementById("iframe_1");
    if (frameElement) {
      observer.observe(frameElement);
    }
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    root?.addEventListener("transitionend", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      root?.removeEventListener("transitionend", schedule);
      reporter.dispose();
    };
  }, []);

  useEffect(() => {
    viewportReporterRef.current.schedule(readFreeRect);
  }, [isOpen]);

  const requestUnrealState = () => {
    sendPayloadToUE(REQUEST_STATE_PAYLOAD);
  };

  const isPocketOn = !isPocketHidden;
  const layoutMode = useMemo<LayoutMode>(
    () => ({ pocket: isPocketOn, pivoter: isPivoter && !isPocketOn }),
    [isPocketOn, isPivoter],
  );

  const clampValuesToMode = (nextMode: LayoutMode) => {
    const clampToMode = (values: Record<string, number | undefined>) => {
      const nextValues: Record<string, number | undefined> = {};
      for (const [payloadKey, value] of Object.entries(values)) {
        nextValues[payloadKey] =
          typeof value === "number"
            ? clampByUnit(value, dimensionUnit, payloadKey, nextMode)
            : value;
      }
      return nextValues;
    };
    setDraftValues(clampToMode);
    setCommittedValues(clampToMode);
  };

  const expandableStateClass = isOpen
    ? "max-w-full flex-[1_1_auto] opacity-100 translate-x-0 pointer-events-auto"
    : "max-w-0 flex-[0_0_0] opacity-0 translate-x-0 pointer-events-none";
  const rowGapClass = isOpen
    ? PANEL_SHARED_UI.panelInlineGapOpenClass
    : PANEL_SHARED_UI.panelInlineGapClosedClass;
  const toggleSlotStateClass = isOpen
    ? PANEL_SHARED_UI.sidebarToggleSlotOpenClass
    : PANEL_SHARED_UI.sidebarToggleSlotClosedClass;

  const dimensionRows = useMemo<DimensionRow[]>(() => {
    return DIMENSIONS_ITEMS.map((item) => {
      const payloadKey = findInputPlaceholderKey(item.payload);

      if (!payloadKey || item.display.kind !== "icon") {
        return null;
      }

      return {
        id: item.id,
        payload: item.payload,
        payloadKey,
        icon: item.display.icon,
      };
    }).filter((row): row is DimensionRow => row !== null);
  }, []);

  const animateCloseItem = ANIMATE_SWITCH[0];
  const animateOpenItem = ANIMATE_SWITCH[1] ?? ANIMATE_SWITCH[0];
  const expandItem = COLLAPSE_SWITCH[0];
  const collapseItem = COLLAPSE_SWITCH[1] ?? COLLAPSE_SWITCH[0];
  const moduleSimpleItem = MODULES_SWITCH[0];
  const modulePairedItem = MODULES_SWITCH[1] ?? MODULES_SWITCH[0];
  const pocketShowItem = TOGGLE_POCKET_VISIBILITY[0];
  const pocketHideItem =
    TOGGLE_POCKET_VISIBILITY[1] ?? TOGGLE_POCKET_VISIBILITY[0];
  const pivoterOffItem = PIVOTER_SWITCH[0];
  const pivoterOnItem = PIVOTER_SWITCH[1] ?? PIVOTER_SWITCH[0];

  const animateLabel = isAnimating
    ? ANIMATE_REVERSE_LABEL
    : getItemLabel(isCollapsed ? animateCloseItem : animateOpenItem);
  const collapseLabel = isAnimating
    ? COLLAPSE_SKIP_LABEL
    : getItemLabel(isCollapsed ? expandItem : collapseItem);
  const moduleLabel = getItemLabel(isPaired ? modulePairedItem : moduleSimpleItem);
  const pivoterLabel = getItemLabel(isPivoter ? pivoterOnItem : pivoterOffItem);
  const panicBarItem = LAST_HANDLE_SWITCH[0];
  const leverItem = LAST_HANDLE_SWITCH[1] ?? LAST_HANDLE_SWITCH[0];
  const lastHandleLabel = getItemLabel(isLever ? leverItem : panicBarItem);
  const isLastVisible = !layoutMode.pivoter;

  const convertValuesToUnit = (
    values: Record<string, number | undefined>,
    fromUnit: DimensionUnit,
    toUnit: DimensionUnit,
  ): Record<string, number | undefined> => {
    const nextValues: Record<string, number | undefined> = {};

    for (const [payloadKey, value] of Object.entries(values)) {
      nextValues[payloadKey] =
        typeof value === "number"
          ? convertDimensionValue(value, fromUnit, toUnit, payloadKey, layoutMode)
          : value;
    }

    return nextValues;
  };

  const handleUnitChange = (nextUnit: DimensionUnit) => {
    if (nextUnit === dimensionUnit) {
      return;
    }

    setDraftValues((previousValues) =>
      convertValuesToUnit(previousValues, dimensionUnit, nextUnit),
    );
    setCommittedValues((previousValues) =>
      convertValuesToUnit(previousValues, dimensionUnit, nextUnit),
    );
    setDimensionUnit(nextUnit);
  };

  const handleDraftValueChange = (
    payloadKey: string,
    nextValue: number | undefined,
  ) => {
    setDraftValues((previousValues) => ({
      ...previousValues,
      [payloadKey]: nextValue,
    }));
  };


  useEffect(() => {
    const resetMedia = () => {
      setRecordState("idle");
      setRecordSeconds(0);
      setRecordProgress(0);
      setCaptureBusy(false);
      setCaptureProgress(null);
    };

    const applyMediaStatus = (media: MediaStatus) => {
      if (media.kind === "record") {
        switch (media.state) {
          case "recording":
            setRecordState("recording");
            setRecordSeconds(media.seconds ?? 0);
            break;
          case "finalizing":
            setRecordState("finalizing");
            setRecordProgress(0);
            break;
          case "uploading":
            setRecordState("uploading");
            setRecordProgress(media.progress ?? 0);
            break;
          case "ready":
            setRecordState("idle");
            setRecordSeconds(0);
            setRecordProgress(0);
            if (media.url) {
              downloadFromUrl(media.url, media.name);
            }
            break;
          case "error":
            setRecordState("idle");
            setRecordProgress(0);
            setMediaError(media.error ?? "Recording failed");
            break;
        }
        return;
      }

      switch (media.state) {
        case "capturing":
          setCaptureBusy(true);
          setCaptureProgress(null);
          break;
        case "uploading":
          setCaptureBusy(true);
          setCaptureProgress(media.progress ?? 0);
          break;
        case "ready":
          setCaptureBusy(false);
          setCaptureProgress(null);
          if (media.url) {
            downloadFromUrl(media.url, media.name);
          }
          break;
        case "error":
          setCaptureBusy(false);
          setCaptureProgress(null);
          setMediaError(media.error ?? "Capture failed");
          break;
      }
    };

    return subscribeToE3DSMessages((event) => {
      if (isReadyStageMessage(event)) {
        sendPayloadToUE(DEFAULT_VIEW_PAYLOAD);
        sendPayloadToUE(REQUEST_STATE_PAYLOAD);
        viewportReporterRef.current.flush(readFreeRect);
        return;
      }

      if (isResetStageMessage(event)) {
        resetMedia();
        return;
      }

      const media = parseMediaStatus(event);

      if (media) {
        applyMediaStatus(media);
        return;
      }

      const state = parseUnrealState(event);

      if (!state) {
        return;
      }

      setIsCollapsed(state.bCollapsed);
      setIsAnimating(state.bIsBlending);

      if (state.paired !== undefined) {
        setIsPaired(state.paired);
      }
      if (state.bLastHandle !== undefined) {
        setIsLever(state.bLastHandle);
      }
      if (state.bPocket !== undefined) {
        setIsPocketHidden(!state.bPocket);
        if (!state.bPocket && state.bPivoter !== undefined) {
          setIsPivoter(state.bPivoter);
        }
      }

      const unrealDimensions: Record<string, number | undefined> = {
        pWidth: state.Width,
        pHeight: state.Height,
      };
      for (const [payloadKey, valueCm] of Object.entries(unrealDimensions)) {
        if (valueCm === undefined) {
          continue;
        }
        const value =
          dimensionUnitRef.current === "cm"
            ? Math.round(valueCm * 100) / 100
            : cmToInches(valueCm);
        const previousCommitted = committedValuesRef.current[payloadKey];
        setCommittedValues((previousValues) => ({
          ...previousValues,
          [payloadKey]: value,
        }));
        setDraftValues((previousValues) =>
          previousValues[payloadKey] === previousCommitted
            ? { ...previousValues, [payloadKey]: value }
            : previousValues,
        );
      }
    });
  }, []);

  useEffect(() => {
    if (!captureBusy) {
      return;
    }
    const timer = window.setTimeout(() => {
      setCaptureBusy(false);
      setCaptureProgress(null);
      setMediaError("Capture timed out");
    }, CAPTURE_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
  }, [captureBusy, captureProgress]);

  useEffect(() => {
    if (recordState !== "finalizing" && recordState !== "uploading") {
      return;
    }
    const timer = window.setTimeout(() => {
      setRecordState("idle");
      setRecordProgress(0);
      setMediaError("Recording delivery timed out");
    }, RECORD_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
  }, [recordState, recordProgress]);

  const recordStartItem = RECORD_SWITCH[0];
  const recordStopItem = RECORD_SWITCH[1] ?? RECORD_SWITCH[0];
  const isRecording = recordState === "recording";
  const isRecordBusy = recordState === "finalizing" || recordState === "uploading";

  const handleCapture = () => {
    if (captureBusy) {
      return;
    }
    setMediaError(null);
    setCaptureBusy(true);
    setCaptureProgress(null);
    onSelectItem(CAPTURE_ITEM.payload);
  };

  const handleRecordToggle = () => {
    if (isRecordBusy) {
      return;
    }
    if (isRecording) {
      if (recordStopItem) {
        onSelectItem(recordStopItem.payload);
      }
      setRecordState("finalizing");
      return;
    }
    if (recordStartItem) {
      setMediaError(null);
      onSelectItem(recordStartItem.payload);
      setRecordState("recording");
      setRecordSeconds(0);
    }
  };

  const mediaStatusText = isRecording
    ? `REC ${formatClock(recordSeconds)}`
    : recordState === "finalizing"
      ? "Processing…"
      : recordState === "uploading"
        ? `Uploading ${formatPercent(recordProgress)}`
        : captureBusy
          ? captureProgress === null
            ? "Capturing…"
            : `Uploading ${formatPercent(captureProgress)}`
          : mediaError;

  const handleAnimateToggle = () => {
    const nextCollapsed = !isCollapsed;
    const nextItem = nextCollapsed ? animateOpenItem : animateCloseItem;

    if (!nextItem) {
      return;
    }

    onSelectItem(nextItem.payload);
    setIsCollapsed(nextCollapsed);
    setIsAnimating(true);
  };

  const handleCollapseToggle = () => {
    const nextCollapsed = isAnimating ? isCollapsed : !isCollapsed;
    const nextItem = nextCollapsed ? collapseItem : expandItem;

    if (!nextItem) {
      return;
    }

    onSelectItem(nextItem.payload);
    setIsCollapsed(nextCollapsed);
    setIsAnimating(false);
  };

  const handleModuleToggle = () => {
    const nextPaired = !isPaired;
    const nextModuleItem = nextPaired ? modulePairedItem : moduleSimpleItem;

    if (!nextModuleItem) {
      return;
    }

    onSelectItem(nextModuleItem.payload);
    setIsPaired(nextPaired);
    requestUnrealState();
  };

  const handlePocketVisibilityToggle = () => {
    const nextHidden = !isPocketHidden;
    const nextItem = nextHidden ? pocketHideItem : pocketShowItem;

    if (!nextItem) {
      return;
    }

    onSelectItem(nextItem.payload);
    setIsPocketHidden(nextHidden);
    requestUnrealState();
    clampValuesToMode({ pocket: !nextHidden, pivoter: nextHidden && isPivoter });
  };

  const handleLastHandleToggle = () => {
    if (!isLastVisible) {
      return;
    }
    const nextLever = !isLever;
    const nextItem = nextLever ? leverItem : panicBarItem;

    if (!nextItem) {
      return;
    }

    onSelectItem(nextItem.payload);
    setIsLever(nextLever);
    requestUnrealState();
  };

  const handlePivoterToggle = () => {
    if (isPocketOn) {
      return;
    }
    const nextPivoter = !isPivoter;
    const nextItem = nextPivoter ? pivoterOnItem : pivoterOffItem;

    if (!nextItem) {
      return;
    }

    onSelectItem(nextItem.payload);
    setIsPivoter(nextPivoter);
    requestUnrealState();
    clampValuesToMode({ pocket: false, pivoter: nextPivoter });
  };

  const commitDimensionValue = (
    payload: ItemPayload,
    payloadKey: string,
    nextValue: number | null,
  ) => {
    const limits = getDimensionLimits(payloadKey, dimensionUnit, layoutMode);
    const isValid =
      typeof nextValue === "number" &&
      nextValue >= limits.min &&
      nextValue <= limits.max;

    if (!isValid) {
      // Empty, unparseable, or out of range: reject and revert to the last
      // accepted value instead of clamping and sending it anyway.
      setDraftValues((previousValues) => ({
        ...previousValues,
        [payloadKey]: committedValues[payloadKey],
      }));
      return;
    }

    const normalizedCmValue = normalizeToCm(nextValue, dimensionUnit, payloadKey, layoutMode);

    setDraftValues((previousValues) => ({
      ...previousValues,
      [payloadKey]: nextValue,
    }));
    setCommittedValues((previousValues) => ({
      ...previousValues,
      [payloadKey]: nextValue,
    }));

    onSelectItem(resolveInputPayload(payload, normalizedCmValue));
    requestUnrealState();
  };

  return (
    <div
      ref={rootRef}
      className="h-auto w-fit max-w-full overflow-hidden bg-transparent text-white pointer-events-none"
    >
      <div
        className={
          "flex min-w-0 flex-row items-center justify-end px-2 pointer-events-none " +
          PANEL_SHARED_UI.expandableTransitionClass +
          " " +
          rowGapClass
        }
      >
        <div
          className={
            "max-w-full overflow-hidden " +
            PANEL_SHARED_UI.expandableTransitionClass +
            " " +
            expandableStateClass
          }
        >
          <div className="w-fit min-w-[275px] max-w-[308px] overflow-hidden rounded border border-white bg-black/30">
            <div className="flex items-center justify-between gap-[8.8px] px-[8.8px] py-[8.8px]">
              <h2 className="text-right text-[15.4px] font-semibold">
                Design Planner
              </h2>
              <button
                type="button"
                onClick={onToggle}
                className={
                  PANEL_SHARED_UI.closeButtonClass + " pointer-events-auto"
                }
                aria-label="Close panel"
              >
                <IoClose className="h-[19.8px] w-[19.8px] text-white" />
              </button>
            </div>

            <div className="border-t border-white px-[8.8px] py-[8.8px]">
              <div className="space-y-[8.8px]">
                <div className="flex flex-wrap items-center justify-between gap-[6.6px]">
                  <p className="text-[13.2px]">Partition Location</p>
                  <input
                    type="text"
                    value={partitionLocation}
                    onChange={(event) =>
                      setPartitionLocation(event.target.value)
                    }
                    placeholder="Location name"
                    aria-label="Partition location"
                    className="pointer-events-auto h-[35.2px] w-1/2 min-w-[105.6px] rounded border border-white/40 bg-white/[0.08] px-[8.8px] text-[13.2px] text-white placeholder:text-white/45 focus:border-emerald-400 focus:outline-none focus:ring-emerald-400/40"
                  />
                </div>

                <div className="grid grid-cols-[auto_auto] items-center justify-between gap-x-[6.6px] gap-y-[4.4px]">
                  <p className="text-[13.2px]">Setup</p>
                  <div className="contents">
                    <div className="flex min-w-0 items-center justify-end gap-[4.4px]">
                      <button
                        type="button"
                        onClick={handleModuleToggle}
                        aria-pressed={isPaired}
                        aria-label={
                          isPaired
                            ? "Switch to single module"
                            : "Switch to paired module"
                        }
                        className={toggleButtonClass(false, false)}
                      >
                        {moduleLabel}
                      </button>

                      <button
                        type="button"
                        onClick={handlePocketVisibilityToggle}
                        aria-pressed={isPocketHidden}
                        aria-label={
                          isPocketHidden ? "Show pocket" : "Hide pocket"
                        }
                        className={toggleButtonClass(false, false)}
                      >
                        <span
                          className={
                            isPocketHidden
                              ? "line-through decoration-2 opacity-70"
                              : ""
                          }
                        >
                          Pocket
                        </span>
                      </button>
                    </div>

                    <div className="col-start-2 flex min-w-0 items-center justify-end gap-[4.4px]">
                      <button
                        type="button"
                        onClick={handlePivoterToggle}
                        disabled={isPocketOn}
                        aria-pressed={isPivoter}
                        aria-label={
                          isPocketOn
                            ? "Pivot is not available with the pocket"
                            : isPivoter
                              ? "Turn pivot off"
                              : "Turn pivot on"
                        }
                        title={isPocketOn ? "Hide the pocket to use the pivot" : undefined}
                        className={toggleButtonClass(false, isPocketOn)}
                      >
                        {pivoterLabel}
                      </button>

                      <button
                        type="button"
                        onClick={handleLastHandleToggle}
                        disabled={!isLastVisible}
                        aria-pressed={isLever}
                        aria-label={
                          !isLastVisible
                            ? "No last door in this layout"
                            : isLever
                              ? "Switch last door to handle panic"
                              : "Switch last door to handle lever"
                        }
                        className={
                          toggleButtonClass(false, false) +
                          (isLastVisible ? "" : " cursor-not-allowed")
                        }
                      >
                        <span className={isLastVisible ? "" : "opacity-70"}>
                          {lastHandleLabel}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-[6.6px]">
                  <p className="text-[13.2px]">Animation</p>
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-[4.4px]">
                    <button
                      type="button"
                      onClick={handleAnimateToggle}
                      aria-pressed={isCollapsed}
                      aria-label={
                        isAnimating
                          ? "Reverse the animation"
                          : isCollapsed
                            ? "Close pocket"
                            : "Open pocket"
                      }
                      className={toggleButtonClass(false, false)}
                    >
                      {animateLabel}
                    </button>

                    <button
                      type="button"
                      onClick={handleCollapseToggle}
                      aria-pressed={isCollapsed}
                      aria-label={
                        isAnimating
                          ? "Skip to the end of the animation"
                          : isCollapsed
                            ? "Expand modules instantly"
                            : "Collapse modules instantly"
                      }
                      className={toggleButtonClass(false, false)}
                    >
                      {collapseLabel}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-[6.6px]">
                  <div className="flex min-w-0 items-baseline gap-[6.6px]">
                    <p className="text-[13.2px]">Media</p>
                    {mediaStatusText ? (
                      <span
                        role="status"
                        title={mediaStatusText}
                        className={
                          "truncate text-[9.9px] uppercase tracking-wide " +
                          (isRecording
                            ? "text-red-400"
                            : mediaError && !captureBusy && recordState === "idle"
                              ? "text-amber-300"
                              : "text-white/70")
                        }
                      >
                        {mediaStatusText}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-[4.4px]">
                    <button
                      type="button"
                      onClick={handleCapture}
                      disabled={captureBusy}
                      aria-label={getItemLabel(CAPTURE_ITEM)}
                      className={toggleButtonClass(false, captureBusy)}
                    >
                      {getItemLabel(CAPTURE_ITEM)}
                    </button>
                    <button
                      type="button"
                      onClick={handleRecordToggle}
                      disabled={isRecordBusy}
                      aria-pressed={isRecording}
                      aria-label={getItemLabel(isRecording ? recordStopItem : recordStartItem)}
                      className={toggleButtonClass(isRecording, isRecordBusy)}
                    >
                      {getItemLabel(isRecording ? recordStopItem : recordStartItem)}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-[6.6px]">
                  <p className="text-[13.2px]">Dimensions</p>
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-[4.4px]">
                    {(["in", "cm"] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => handleUnitChange(unit)}
                        aria-label={unit === "in" ? "Inches" : "Centimeters"}
                        aria-pressed={dimensionUnit === unit}
                        className={
                          toggleButtonClass(dimensionUnit === unit, false) +
                          (dimensionUnit === unit ? " bg-white/20" : "")
                        }
                      >
                        {unit.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-[6.6px]">
                  {dimensionRows.map((row) => {
                    const rowLimits = getDimensionLimits(
                      row.payloadKey,
                      dimensionUnit,
                      layoutMode,
                    );

                    return (
                      <div
                        key={row.id}
                        className="grid grid-cols-[19.8px_minmax(0,1fr)] items-center gap-[8.8px]"
                      >
                        <row.icon
                          className="h-[19.8px] w-[19.8px] text-white/85"
                          aria-hidden
                        />
                        <FormNumericInput
                          value={draftValues[row.payloadKey]}
                          onValueChange={(nextValue) =>
                            handleDraftValueChange(row.payloadKey, nextValue)
                          }
                          onCommitValue={(nextValue) =>
                            commitDimensionValue(
                              row.payload,
                              row.payloadKey,
                              nextValue,
                            )
                          }
                          onCommitBlur={(nextValue) =>
                            commitDimensionValue(
                              row.payload,
                              row.payloadKey,
                              nextValue,
                            )
                          }
                          min={rowLimits.min}
                          max={rowLimits.max}
                          step={rowLimits.step}
                          usage="decimal"
                          clampMode="none"
                          styleType="minimal"
                          placeholder=""
                          ariaLabel={`${formatDimensionLabel(row.payloadKey)} ${dimensionUnit}`}
                          className="pointer-events-auto h-[35.2px] w-1/2 min-w-[105.6px] border-white/40 bg-white/[0.08] px-[8.8px] text-[13.2px] text-white placeholder:text-white/45 focus:border-emerald-400 focus:ring-emerald-400/40"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <Configurator partitionLocation={partitionLocation} />
          </div>
        </div>

        <div
          className={
            "shrink-0 overflow-hidden " +
            PANEL_SHARED_UI.expandableTransitionClass +
            " " +
            toggleSlotStateClass
          }
        >
          <button
            type="button"
            onClick={onToggle}
            className={
              PANEL_SHARED_UI.toggleButtonClass + " pointer-events-auto"
            }
            aria-label={isOpen ? "Collapse panel" : "Expand panel"}
          >
            {!isOpen ? (
              <TbLayoutSidebarRightFilled
                className={PANEL_SHARED_UI.toggleIconSizeClass}
              />
            ) : (
              <TbLayoutSidebarRight
                className={PANEL_SHARED_UI.toggleIconSizeClass}
              />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
