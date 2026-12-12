import Dexie, { type Table } from 'dexie';

/**
 * User-uploaded fonts, kept browser-locally like the rest of a design's media.
 *
 * The bytes are stored as uploaded (ttf/otf/woff2/woff all display via `FontFace`); export
 * reuses the same records to embed them, which is why the format tag travels with the bytes.
 */
export interface CustomFont {
  /** Family name as the document references it (matches `TextElement.fontFamily`). */
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  format: 'truetype' | 'opentype' | 'woff2' | 'woff';
  bytes: Uint8Array;
  createdAt: string;
}

export interface CustomFontStore {
  list(): Promise<CustomFont[]>;
  /** Stores one face; a face with the same family/weight/style replaces the previous one. */
  put(font: CustomFont): Promise<void>;
  /** Removes every face of a family. */
  remove(family: string): Promise<void>;
}

class FontDatabase extends Dexie {
  fonts!: Table<CustomFont, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({ fonts: 'family' });
  }
}

function faceKey(font: CustomFont): string {
  return `${font.family}\u0000${font.weight}\u0000${font.style}`;
}

/** IndexedDB-backed font storage. A separate database keeps design data untouched. */
export function createDexieCustomFontStore(dbName = 'opencanvas-fonts'): CustomFontStore {
  const db = new FontDatabase(dbName);
  return {
    async list() {
      return db.fonts.toArray();
    },
    async put(font) {
      await db.fonts.put({ ...font }, faceKey(font));
    },
    async remove(family) {
      const keys = (await db.fonts.toArray())
        .filter((font) => font.family === family)
        .map((font) => faceKey(font));
      await db.fonts.bulkDelete(keys);
    },
  };
}

/** Volatile fallback for browsers without IndexedDB and for tests. */
export function createMemoryCustomFontStore(): CustomFontStore {
  const fonts = new Map<string, CustomFont>();
  return {
    list: () => Promise.resolve([...fonts.values()].map((font) => ({ ...font }))),
    put: (font) => {
      fonts.set(faceKey(font), { ...font });
      return Promise.resolve();
    },
    remove: (family) => {
      for (const [key, font] of fonts) {
        if (font.family === family) fonts.delete(key);
      }
      return Promise.resolve();
    },
  };
}
