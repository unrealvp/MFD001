export type DimensionUnit = "in" | "cm";

export interface LayoutMode {
  pocket: boolean;
  pivoter: boolean;
}

interface UnitLimits {
  min: number;
  max: number;
  step: number;
}

interface ConstraintCm {
  min: number;
  max: number;
}

const INCH_TO_CM_FACTOR = 2.54;
const ROUND_PRECISION = 2;
const DIMENSION_STEP = 1;

export const DEFAULT_LAYOUT_MODE: LayoutMode = { pocket: true, pivoter: false };

/**
 * Per-field dimension constraints, in centimeters.
 *
 * Source of truth: Unreal (AMFD001_Dimensions::C_ClampToSystem + Data Asset
 * DA_AcoustiClear).
 *   - pHeight: CeilingHeightMin (200.66) .. CeilingHeightMax (365.76)
 *   - pWidth : min depends on the layout mode (see WIDTH_MIN_CM),
 *              max is InstallationWidthMax (958.32) in every mode.
 *
 * Keep these values in sync with Unreal if the Data Asset changes.
 */
export const DIMENSION_CONSTRAINTS_CM: Record<string, ConstraintCm> = {
  pHeight: { min: 200.66, max: 365.76 },
  pWidth: { min: 553.27, max: 958.32 },
};

/**
 * Minimum installation width per layout mode (5 panels, PanelWidthMin 70.8):
 *   - pocket on          : pocket 120 + AddInitial 25.966 + Last 124.107 + 4 x 70.8
 *   - pocket off         : AddInitial 25.966 + Last 124.107 + 4 x 70.8
 *   - pocket off + pivot : Pivot 114.920 + 4 x 70.8 (no fixed last)
 * In Unreal, pocket on always turns the pivoter off.
 */
const WIDTH_MIN_CM = {
  pocket: 553.27,
  noPocket: 433.27,
  pivoter: 398.12,
};

export const getWidthMinCm = (mode: LayoutMode): number => {
  if (mode.pocket) {
    return WIDTH_MIN_CM.pocket;
  }
  return mode.pivoter ? WIDTH_MIN_CM.pivoter : WIDTH_MIN_CM.noPocket;
};

const DEFAULT_CONSTRAINT_CM: ConstraintCm = {
  min: 0,
  max: Number.POSITIVE_INFINITY,
};

/**
 * Per-field starting values, in centimeters. Fields without an entry here
 * start at their own minimum (see `createInitialDraftValues` in Sidebar.tsx).
 */
export const DIMENSION_DEFAULT_CM: Partial<Record<string, number>> = {
  pWidth: 750,
};

const roundToPrecision = (value: number, precision: number): number => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const ceilToPrecision = (value: number, precision: number): number => {
  const factor = 10 ** precision;
  return Math.ceil(value * factor - 1e-9) / factor;
};

const floorToPrecision = (value: number, precision: number): number => {
  const factor = 10 ** precision;
  return Math.floor(value * factor + 1e-9) / factor;
};

export const inchesToCm = (inches: number): number => {
  return roundToPrecision(inches * INCH_TO_CM_FACTOR, ROUND_PRECISION);
};

export const cmToInches = (centimeters: number): number => {
  return roundToPrecision(centimeters / INCH_TO_CM_FACTOR, ROUND_PRECISION);
};

const getConstraintCm = (
  payloadKey: string,
  mode: LayoutMode = DEFAULT_LAYOUT_MODE,
): ConstraintCm => {
  const constraint = DIMENSION_CONSTRAINTS_CM[payloadKey] ?? DEFAULT_CONSTRAINT_CM;
  if (payloadKey !== "pWidth") {
    return constraint;
  }
  return { ...constraint, min: getWidthMinCm(mode) };
};

/**
 * Resolve the min/max/step limits for a given field, expressed in the
 * requested unit, for the given layout mode. Inch limits are rounded inwards
 * so converting them back to cm never falls outside the cm range.
 */
export const getDimensionLimits = (
  payloadKey: string,
  unit: DimensionUnit,
  mode: LayoutMode = DEFAULT_LAYOUT_MODE,
): UnitLimits => {
  const constraint = getConstraintCm(payloadKey, mode);

  if (unit === "cm") {
    return {
      min: roundToPrecision(constraint.min, ROUND_PRECISION),
      max: roundToPrecision(constraint.max, ROUND_PRECISION),
      step: DIMENSION_STEP,
    };
  }

  return {
    min: ceilToPrecision(constraint.min / INCH_TO_CM_FACTOR, ROUND_PRECISION),
    max: Number.isFinite(constraint.max)
      ? floorToPrecision(constraint.max / INCH_TO_CM_FACTOR, ROUND_PRECISION)
      : constraint.max,
    step: DIMENSION_STEP,
  };
};

export const clampByUnit = (
  value: number,
  unit: DimensionUnit,
  payloadKey: string,
  mode: LayoutMode = DEFAULT_LAYOUT_MODE,
): number => {
  const limits = getDimensionLimits(payloadKey, unit, mode);
  return Math.min(limits.max, Math.max(limits.min, value));
};

export const normalizeToCm = (
  value: number,
  unit: DimensionUnit,
  payloadKey: string,
  mode: LayoutMode = DEFAULT_LAYOUT_MODE,
): number => {
  if (unit === "cm") {
    return roundToPrecision(clampByUnit(value, "cm", payloadKey, mode), ROUND_PRECISION);
  }

  return inchesToCm(clampByUnit(value, "in", payloadKey, mode));
};

export const convertDimensionValue = (
  value: number,
  fromUnit: DimensionUnit,
  toUnit: DimensionUnit,
  payloadKey: string,
  mode: LayoutMode = DEFAULT_LAYOUT_MODE,
): number => {
  if (fromUnit === toUnit) {
    return clampByUnit(value, toUnit, payloadKey, mode);
  }

  if (fromUnit === "in" && toUnit === "cm") {
    return clampByUnit(inchesToCm(value), "cm", payloadKey, mode);
  }

  return clampByUnit(cmToInches(value), "in", payloadKey, mode);
};
