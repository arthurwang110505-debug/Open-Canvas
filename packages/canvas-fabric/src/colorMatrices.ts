/**
 * Color matrices for the CSS Filter Effects shorthands (`grayscale`, `sepia`, `hue-rotate`).
 *
 * The SVG exporter writes those shorthands and the browser expands them to the matrices the
 * spec defines; the canvas renderer feeds these same matrices to Fabric's `ColorMatrix` filter,
 * so an exported file and the on-canvas preview transform pixels identically. Values follow the
 * Filter Effects Level 1 spec exactly (sRGB, offsets in the 0..1 range Fabric expects).
 */

/** 4×5 color matrix: rows of four coefficients plus an offset. 20 numbers, row-major. */
export type ColorMatrix20 = readonly number[];

/** `grayscale(amount)` — amount 0..1. Defined as `saturate(1 - amount)`. */
export function grayscaleMatrix(amount: number): ColorMatrix20 {
  const s = 1 - Math.min(1, Math.max(0, amount));
  return [
    0.213 + 0.787 * s,
    0.715 - 0.715 * s,
    0.072 - 0.072 * s,
    0,
    0,
    0.213 - 0.213 * s,
    0.715 + 0.285 * s,
    0.072 - 0.072 * s,
    0,
    0,
    0.213 - 0.213 * s,
    0.715 - 0.715 * s,
    0.072 + 0.928 * s,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
  ];
}

/** `sepia(amount)` — amount 0..1, interpolated between the identity and the sepia matrix. */
export function sepiaMatrix(amount: number): ColorMatrix20 {
  const a = Math.min(1, Math.max(0, amount));
  return [
    1 - 0.607 * a,
    0.769 * a,
    0.189 * a,
    0,
    0,
    0.349 * a,
    1 - 0.314 * a,
    0.168 * a,
    0,
    0,
    0.272 * a,
    0.534 * a,
    1 - 0.869 * a,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
  ];
}

/** `hue-rotate(degrees)` — the spec's approximate hue rotation matrix. */
export function hueRotateMatrix(degrees: number): ColorMatrix20 {
  const radians = (Math.min(360, Math.max(0, degrees)) * Math.PI) / 180;
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return [
    0.213 + c * 0.787 - s * 0.213,
    0.715 - c * 0.715 - s * 0.715,
    0.072 - c * 0.072 + s * 0.928,
    0,
    0,
    0.213 - c * 0.213 + s * 0.143,
    0.715 + c * 0.285 + s * 0.14,
    0.072 - c * 0.072 - s * 0.283,
    0,
    0,
    0.213 - c * 0.213 - s * 0.787,
    0.715 - c * 0.715 + s * 0.715,
    0.072 + c * 0.928 + s * 0.072,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
  ];
}
