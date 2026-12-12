import { DEFAULT_IMAGE_FILTERS, type ImageFilters } from '@opencanvas/document';

/**
 * One-click filter looks over the same seven sliders the Adjust panel exposes (Canva filter
 * presets). A preset is a full filter set so applying one is deterministic: it replaces the
 * current look instead of stacking on top of it, exactly like picking a look in Canva.
 */
export interface ImageFilterPreset {
  id: string;
  label: string;
  filters: ImageFilters;
}

export const IMAGE_FILTER_PRESETS: readonly ImageFilterPreset[] = [
  { id: 'original', label: 'Original', filters: DEFAULT_IMAGE_FILTERS },
  {
    id: 'vivid',
    label: 'Vivid',
    filters: { ...DEFAULT_IMAGE_FILTERS, saturate: 170, contrast: 112, brightness: 103 },
  },
  {
    id: 'dramatic',
    label: 'Dramatic',
    filters: { ...DEFAULT_IMAGE_FILTERS, contrast: 150, saturate: 120, brightness: 95 },
  },
  {
    id: 'fade',
    label: 'Fade',
    filters: { ...DEFAULT_IMAGE_FILTERS, brightness: 112, contrast: 85, saturate: 80 },
  },
  {
    id: 'retro',
    label: 'Retro',
    filters: { ...DEFAULT_IMAGE_FILTERS, sepia: 40, saturate: 115, contrast: 90, brightness: 103 },
  },
  { id: 'bw', label: 'B&W', filters: { ...DEFAULT_IMAGE_FILTERS, grayscale: 100, contrast: 105 } },
  { id: 'sepia', label: 'Sepia', filters: { ...DEFAULT_IMAGE_FILTERS, sepia: 100 } },
];

/** A gentle one-click improvement: slightly brighter, punchier, more colorful. */
export const AUTO_ENHANCE_FILTERS: ImageFilters = {
  ...DEFAULT_IMAGE_FILTERS,
  brightness: 106,
  contrast: 108,
  saturate: 112,
};

/** True when every filter value leaves the photo untouched. */
export function isNeutralFilters(filters: ImageFilters): boolean {
  return (
    filters.brightness === DEFAULT_IMAGE_FILTERS.brightness &&
    filters.contrast === DEFAULT_IMAGE_FILTERS.contrast &&
    filters.saturate === DEFAULT_IMAGE_FILTERS.saturate &&
    filters.blur === DEFAULT_IMAGE_FILTERS.blur &&
    filters.grayscale === DEFAULT_IMAGE_FILTERS.grayscale &&
    filters.sepia === DEFAULT_IMAGE_FILTERS.sepia &&
    filters.hueRotate === DEFAULT_IMAGE_FILTERS.hueRotate
  );
}
