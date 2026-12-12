import type {
  Asset,
  FrameElement,
  DesignDocument,
  DesignElement,
  EllipseElement,
  Fill,
  IconElement,
  ImageElement,
  PageGuide,
  PageTransition,
  PathElement,
  RectElement,
  TextElement,
} from '@opencanvas/document';

/**
 * Union of every editable property across element types (minus identity fields).
 * The reducer re-validates the patched element against the schema, so properties that
 * do not apply to a given element type are stripped and invalid values are rejected.
 */
type EditableProps<T> = Omit<T, 'id' | 'type'>;
export type ElementPatch = Partial<
  EditableProps<RectElement> &
    EditableProps<EllipseElement> &
    EditableProps<TextElement> &
    EditableProps<ImageElement> &
    EditableProps<PathElement> &
    EditableProps<IconElement> &
    EditableProps<FrameElement>
>;

export type ReorderTarget = 'front' | 'back' | 'forward' | 'backward' | { index: number };

/**
 * Editable page settings (speaker notes and playback). `null` clears an optional field;
 * `undefined` leaves it untouched. The reducer validates the patched page against the schema.
 */
export interface PagePatch {
  /** Speaker notes for the presenter. `null` removes them. */
  notes?: string | null;
  /** Seconds on screen in autoplay/video. `null` returns to the computed default. */
  duration?: number | null;
  /** Page transition for Present mode and video export. `null` returns to the viewer default. */
  transition?: PageTransition | null;
}

/**
 * Every mutation of a document goes through one of these commands. The UI, keyboard
 * shortcuts, AI assistant and (later) collaboration all share the same vocabulary, which
 * keeps history, autosave and validation consistent.
 */
export type EditorCommand =
  | { type: 'document.rename'; name: string }
  | { type: 'document.resize'; width: number; height: number }
  /**
   * Replaces the whole document with a snapshot of the same design (version restore). The
   * replacement must carry the same document id; anything else is rejected so a restore can
   * never silently swap one design for another.
   */
  | { type: 'document.replace'; document: DesignDocument }
  | { type: 'page.setBackground'; pageId: string; background: Fill }
  | { type: 'page.update'; pageId: string; patch: PagePatch }
  | { type: 'page.addGuide'; pageId: string; guide: PageGuide }
  | { type: 'page.updateGuide'; pageId: string; guideId: string; position: number }
  | { type: 'page.removeGuide'; pageId: string; guideId: string }
  | { type: 'page.clearGuides'; pageId: string }
  /** Adds a page, optionally seeded with template content (background and elements). */
  | {
      type: 'page.add';
      afterPageId?: string;
      pageId?: string;
      background?: Fill;
      elements?: readonly DesignElement[];
    }
  /** Replaces a page's background and elements in one undoable step (template application). */
  | {
      type: 'page.replaceContent';
      pageId: string;
      background: Fill;
      elements: readonly DesignElement[];
    }
  | { type: 'page.duplicate'; pageId: string; newPageId?: string }
  | { type: 'page.delete'; pageId: string }
  | { type: 'page.reorder'; pageId: string; toIndex: number }
  /**
   * Adds an asset record to the document. Bytes live in an asset store; the record only
   * carries metadata. Image elements may reference the asset once it is registered.
   */
  | { type: 'asset.register'; asset: Asset }
  /** Removes an asset record. Rejected while any element still references it. */
  | { type: 'asset.remove'; assetId: string }
  | { type: 'element.add'; pageId: string; element: DesignElement; index?: number }
  | { type: 'element.update'; pageId: string; elementId: string; patch: ElementPatch }
  | {
      type: 'element.updateMany';
      pageId: string;
      updates: readonly { elementId: string; patch: ElementPatch }[];
    }
  | { type: 'element.delete'; pageId: string; elementIds: readonly string[] }
  | {
      type: 'element.duplicate';
      pageId: string;
      elementIds: readonly string[];
      /** Offset applied to the copies so they are visibly distinct. Defaults to 20px. */
      offset?: number;
      /** Optional ids for the copies (same order as `elementIds`); generated when omitted. */
      newIds?: readonly string[];
    }
  /** Clones copied elements onto a page with fresh ids, including every nested group child. */
  | {
      type: 'element.paste';
      pageId: string;
      elements: readonly DesignElement[];
      /** Offset from the copied roots. Increase it for successive pastes. Defaults to 20px. */
      offset?: number;
    }
  | { type: 'element.reorder'; pageId: string; elementId: string; to: ReorderTarget }
  | { type: 'element.group'; pageId: string; elementIds: readonly string[]; groupId?: string }
  | { type: 'element.ungroup'; pageId: string; groupId: string };

export type EditorCommandType = EditorCommand['type'];

export interface CommandError {
  code:
    | 'page-not-found'
    | 'element-not-found'
    | 'asset-not-found'
    | 'invalid-result'
    | 'invalid-command';
  message: string;
  command: EditorCommandType;
}
