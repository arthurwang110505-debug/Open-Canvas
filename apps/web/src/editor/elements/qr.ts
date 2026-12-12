import { createGroupElement, createRectElement, type DesignElement, type GroupElement } from '@opencanvas/document';
import qrcode from 'qrcode-generator';

/**
 * QR codes as editable groups of merged dark-module runs.
 *
 * Like charts, a QR code is built from primitives the user already edits: one
 * rectangle per horizontal run of dark modules, grouped. Every renderer (SVG,
 * the Fabric canvas, PDF, video) already understands rects, and the group moves
 * and exports like any other element.
 */

export const QR_DEFAULT_TEXT = 'https://opencanvas.app';

/** Side length of an inserted QR code, in document units. */
export const QR_SIZE = 200;

/** Keeping payloads sane keeps the generated group small (each version adds modules). */
export const QR_MAX_LENGTH = 600;

export interface QrRun {
  /** Module row of the run's left end. */
  row: number;
  /** Module column of the run's left end. */
  col: number;
  /** Run length in modules. */
  length: number;
}

export interface QrGrid {
  runs: readonly QrRun[];
  /** Modules per side of the square QR symbol. */
  modules: number;
}

/**
 * Encodes `text` as a QR symbol and returns its dark modules as horizontal
 * runs (row-major), or null when the content is empty or too long to encode.
 */
export function qrDarkRuns(text: string): QrGrid | null {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length > QR_MAX_LENGTH) return null;
  try {
    const qr = qrcode(0, 'M');
    qr.addData(trimmed);
    qr.make();
    const modules = qr.getModuleCount();
    const runs: QrRun[] = [];
    for (let row = 0; row < modules; row += 1) {
      let col = 0;
      while (col < modules) {
        if (!qr.isDark(row, col)) {
          col += 1;
          continue;
        }
        let length = 1;
        while (col + length < modules && qr.isDark(row, col + length)) length += 1;
        runs.push({ row, col, length });
        col += length;
      }
    }
    return { runs, modules };
  } catch {
    return null;
  }
}

/** Rectangles covering every dark module of `text`, in page coordinates. */
export function buildQrElements(
  text: string,
  origin: { x: number; y: number },
  size: number,
): DesignElement[] {
  const grid = qrDarkRuns(text);
  if (!grid || grid.runs.length === 0) return [];
  const unit = size / grid.modules;
  // A hairline overlap between neighbouring runs hides anti-aliasing seams.
  const seam = Math.min(0.75, unit * 0.12);
  return grid.runs.map((run) =>
    createRectElement({
      x: origin.x + run.col * unit,
      y: origin.y + run.row * unit,
      width: run.length * unit + seam,
      height: unit + seam,
      fill: { type: 'solid', color: '#111827' },
      cornerRadius: 0,
    }),
  );
}

/**
 * Builds a QR-code group centred on `at` (or the page centre when omitted),
 * clamped to the page like every other insertable group.
 */
export function buildQrGroup(
  text: string,
  pageSize: { width: number; height: number },
  at?: { x: number; y: number },
): GroupElement {
  const size = Math.round(Math.min(QR_SIZE, pageSize.width, pageSize.height));
  const origin = at
    ? {
        x: Math.round(Math.min(Math.max(at.x - size / 2, 0), pageSize.width - size)),
        y: Math.round(Math.min(Math.max(at.y - size / 2, 0), pageSize.height - size)),
      }
    : {
        x: Math.round((pageSize.width - size) / 2),
        y: Math.round((pageSize.height - size) / 2),
      };
  const children = buildQrElements(text, origin, size);
  return createGroupElement(children, { name: 'QR code' });
}
