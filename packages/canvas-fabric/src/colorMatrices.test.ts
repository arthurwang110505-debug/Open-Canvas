import { describe, expect, it } from 'vitest';

import { grayscaleMatrix, hueRotateMatrix, sepiaMatrix } from './colorMatrices';

/** Multiplies a matrix by an opaque sRGB color (0..255), returning the transformed color. */
function apply(matrix: readonly number[], rgb: [number, number, number]): [number, number, number] {
  const out = [0, 1, 2].map((row) => {
    const base = row * 5;
    return (
      matrix[base]! * rgb[0] + matrix[base + 1]! * rgb[1] + matrix[base + 2]! * rgb[2] + matrix[base + 4]! * 255
    );
  });
  return [out[0]!, out[1]!, out[2]!];
}

const near = (actual: number, expected: number) => expect(actual).toBeCloseTo(expected, 4);

describe('grayscaleMatrix', () => {
  it('is the identity at 0 and luminance at 1', () => {
    const rgb: [number, number, number] = [120, 40, 200];
    expect(apply(grayscaleMatrix(0), rgb)).toEqual(rgb);
    const full = apply(grayscaleMatrix(1), rgb);
    // All channels collapse to the luminance-preserving gray (0.213/0.715/0.072).
    const gray = 0.213 * 120 + 0.715 * 40 + 0.072 * 200;
    near(full[0], gray);
    near(full[1], gray);
    near(full[2], gray);
  });
});

describe('sepiaMatrix', () => {
  it('is the identity at 0 and the classic sepia tone at 1', () => {
    const rgb: [number, number, number] = [100, 100, 100];
    expect(apply(sepiaMatrix(0), rgb)).toEqual(rgb);
    const full = apply(sepiaMatrix(1), rgb);
    near(full[0], 0.393 * 100 + 0.769 * 100 + 0.189 * 100);
    near(full[1], 0.349 * 100 + 0.686 * 100 + 0.168 * 100);
    near(full[2], 0.272 * 100 + 0.534 * 100 + 0.131 * 100);
  });
});

describe('hueRotateMatrix', () => {
  it('is the identity at 0 degrees', () => {
    const rgb: [number, number, number] = [120, 40, 200];
    const out = apply(hueRotateMatrix(0), rgb);
    near(out[0], rgb[0]);
    near(out[1], rgb[1]);
    near(out[2], rgb[2]);
  });

  it('keeps gray pixels unchanged at every angle', () => {
    for (const degrees of [0, 45, 120, 200, 360]) {
      const out = apply(hueRotateMatrix(degrees), [128, 128, 128]);
      near(out[0], 128);
      near(out[1], 128);
      near(out[2], 128);
    }
  });

  it('composes with itself: 180 + 180 ≈ 360 (identity)', () => {
    const rgb: [number, number, number] = [200, 90, 30];
    const first = apply(hueRotateMatrix(180), rgb);
    const second = apply(hueRotateMatrix(180), first);
    near(second[0], rgb[0]);
    near(second[1], rgb[1]);
    near(second[2], rgb[2]);
  });
});
