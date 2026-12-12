import {
  createDexieCustomFontStore,
  createMemoryCustomFontStore,
  indexedDbAvailable,
  type CustomFont,
  type CustomFontStore,
} from '@opencanvas/storage';

/**
 * User-uploaded fonts in the editor.
 *
 * An upload is stored like any other local media (IndexedDB) and registered with
 * `FontFace` so the canvas and every exporter can use it immediately. Export embedding
 * reads the same records (`resolveFontFaces`/`resolveTtfFont` consult `lookupCustomFont`),
 * which is what makes an uploaded typeface survive into PNG/PDF/SVG output.
 */

export type CustomFontFormat = CustomFont['format'];

const FONT_EXTENSIONS: Readonly<Record<string, CustomFontFormat>> = {
  ttf: 'truetype',
  otf: 'opentype',
  woff2: 'woff2',
  woff: 'woff',
};

/** Sniffs the format from the file extension; null means "not a font we accept". */
export function customFontFormatFor(fileName: string): CustomFontFormat | null {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  return FONT_EXTENSIONS[extension] ?? null;
}

/** A family name the document schema accepts and font matching can rely on. */
export function normalizeFontFamily(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return base.length > 0 ? base : 'Uploaded font';
}

let store: CustomFontStore | null = null;

function fontStore(): CustomFontStore {
  store ??= indexedDbAvailable() ? createDexieCustomFontStore() : createMemoryCustomFontStore();
  return store;
}

interface CustomFontState {
  fonts: readonly CustomFont[];
}

const listeners = new Set<() => void>();
let state: CustomFontState = { fonts: [] };

function setState(next: CustomFontState): void {
  state = next;
  for (const listener of listeners) listener();
}

/** Subscribes to the uploaded-font list (for pickers). Returns an unsubscribe function. */
export function subscribeCustomFonts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function customFontsSnapshot(): CustomFontState {
  return state;
}

/** Registers a face with the document so the canvas measures and renders it. */
async function registerFontFace(font: CustomFont): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
  const face = new FontFace(font.family, font.bytes.buffer as ArrayBuffer, {
    weight: String(font.weight),
    style: font.style,
  });
  await face.load();
  document.fonts.add(face);
}

/**
 * Stores one uploaded face and registers it for use right away. Returns the family name the
 * document should reference.
 */
export async function addCustomFont(input: {
  family?: string;
  fileName: string;
  bytes: Uint8Array;
  weight?: number;
  style?: 'normal' | 'italic';
}): Promise<string | null> {
  const format = customFontFormatFor(input.fileName);
  if (!format) return null;
  const family = (input.family ?? normalizeFontFamily(input.fileName)).slice(0, 60);
  const font: CustomFont = {
    family,
    weight: input.weight ?? 400,
    style: input.style ?? 'normal',
    format,
    bytes: input.bytes,
    createdAt: new Date().toISOString(),
  };
  await fontStore().put(font);
  await registerFontFace(font);
  const fonts = await fontStore().list();
  setState({ fonts });
  return family;
}

/** Loads and registers every stored font — run once when the app starts. */
export async function loadCustomFonts(): Promise<void> {
  const fonts = await fontStore().list();
  await Promise.all(fonts.map((font) => registerFontFace(font).catch(() => undefined)));
  setState({ fonts });
}

/** The stored face an export should embed, or null when the family is not uploaded. */
export async function lookupCustomFont(
  family: string,
  weight: number,
  style: 'normal' | 'italic',
): Promise<CustomFont | null> {
  const fonts = state.fonts.length > 0 ? state.fonts : await fontStore().list();
  const exact = fonts.find(
    (font) => font.family === family && font.weight === weight && font.style === style,
  );
  if (exact) return exact;
  // The document may reference a weight the upload did not carry; the closest face wins,
  // preferring the right style, like the bundled catalog does.
  const sameFamily = fonts.filter((font) => font.family === family);
  const styled = sameFamily.filter((font) => font.style === style);
  const pool = styled.length > 0 ? styled : sameFamily;
  let best: CustomFont | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const font of pool) {
    const distance = Math.abs(font.weight - weight);
    if (distance < bestDistance) {
      best = font;
      bestDistance = distance;
    }
  }
  return best;
}
