import alpineLake from './alpine-lake.webp?url';
import autumnPath from './autumn-path.webp?url';
import avocadoToast from './avocado-toast.webp?url';
import cherryBlossoms from './cherry-blossoms.webp?url';
import chocolateCake from './chocolate-cake.webp?url';
import citrusSlices from './citrus-slices.webp?url';
import cityCrosswalk from './city-crosswalk.webp?url';
import cityDusk from './city-dusk.webp?url';
import concreteWall from './concrete-wall.webp?url';
import cozyInterior from './cozy-interior.webp?url';
import desertDunes from './desert-dunes.webp?url';
import fluffyClouds from './fluffy-clouds.webp?url';
import flowerMeadow from './flower-meadow.webp?url';
import freshBerries from './fresh-berries.webp?url';
import goldenRetriever from './golden-retriever.webp?url';
import latteArt from './latte-art.webp?url';
import linenFabric from './linen-fabric.webp?url';
import marbleSurface from './marble-surface.webp?url';
import minimalInterior from './minimal-interior.webp?url';
import mistyForest from './misty-forest.webp?url';
import monsteraLeaves from './monstera-leaves.webp?url';
import mountainValley from './mountain-valley.webp?url';
import neonStreet from './neon-street.webp?url';
import notebookPen from './notebook-pen.webp?url';
import oceanWaves from './ocean-waves.webp?url';
import orangeCat from './orange-cat.webp?url';
import paperTexture from './paper-texture.webp?url';
import pastelGradient from './pastel-gradient.webp?url';
import rainWindow from './rain-window.webp?url';
import seasidePier from './seaside-pier.webp?url';
import snowRidge from './snow-ridge.webp?url';
import starryNight from './starry-night.webp?url';
import succulentPlant from './succulent-plant.webp?url';
import sunsetSky from './sunset-sky.webp?url';
import tropicalCoast from './tropical-coast.webp?url';
import typingHands from './typing-hands.webp?url';
import whiteArchitecture from './white-architecture.webp?url';
import whiteSneakers from './white-sneakers.webp?url';
import woodPlanks from './wood-planks.webp?url';
import workspaceDesk from './workspace-desk.webp?url';

/**
 * The photos that ship with the editor.
 *
 * Each file is served by the app itself (Vite copies it into the build), so a design that uses a
 * photo keeps working offline and needs no account, CDN or upload. Documents reference a photo by
 * `photoId` only — the bytes stay in the bundle, which keeps project files small and lets the same
 * photo be reused on any page without duplicating it.
 *
 * Every image here was made for this project and is dedicated to the public domain under
 * CC0-1.0; see `docs/photos.md`.
 */
export interface BundledPhoto {
  /** Stable id stored in `source.photoId`; never rename a shipped photo. */
  id: string;
  title: string;
  tags: readonly string[];
  width: number;
  height: number;
  /** Build-time URL of the WebP file. */
  url: string;
}

export const BUNDLED_PHOTO_LICENCE = {
  name: 'CC0 1.0',
  summary: 'Made for OpenCanvas and placed in the public domain — free to use, no attribution.',
  href: 'https://creativecommons.org/publicdomain/zero/1.0/',
} as const;

export const BUNDLED_PHOTOS: readonly BundledPhoto[] = [
  {
    id: 'alpine-lake',
    title: 'Alpine lake',
    tags: ['lake', 'mountain', 'sunrise', 'water', 'nature', 'landscape'],
    width: 1408,
    height: 768,
    url: alpineLake,
  },
  {
    id: 'autumn-path',
    title: 'Autumn path',
    tags: ['autumn', 'fall', 'leaves', 'forest', 'path', 'trees'],
    width: 1400,
    height: 764,
    url: autumnPath,
  },
  {
    id: 'avocado-toast',
    title: 'Avocado toast',
    tags: ['breakfast', 'food', 'brunch', 'avocado', 'healthy', 'toast'],
    width: 1400,
    height: 764,
    url: avocadoToast,
  },
  {
    id: 'cherry-blossoms',
    title: 'Cherry blossom',
    tags: ['spring', 'flowers', 'pink', 'blossom', 'nature', 'petals'],
    width: 1400,
    height: 764,
    url: cherryBlossoms,
  },
  {
    id: 'chocolate-cake',
    title: 'Chocolate cake',
    tags: ['cake', 'chocolate', 'dessert', 'food', 'sweet', 'bakery'],
    width: 1400,
    height: 764,
    url: chocolateCake,
  },
  {
    id: 'citrus-slices',
    title: 'Citrus slices',
    tags: ['citrus', 'orange', 'lemon', 'fruit', 'fresh', 'colorful'],
    width: 1400,
    height: 764,
    url: citrusSlices,
  },
  {
    id: 'city-crosswalk',
    title: 'City crosswalk',
    tags: ['city', 'street', 'crosswalk', 'urban', 'aerial', 'pedestrians'],
    width: 1400,
    height: 764,
    url: cityCrosswalk,
  },
  {
    id: 'city-dusk',
    title: 'City at dusk',
    tags: ['city', 'skyline', 'blue hour', 'urban', 'architecture', 'night'],
    width: 1408,
    height: 768,
    url: cityDusk,
  },
  {
    id: 'concrete-wall',
    title: 'Concrete wall',
    tags: ['concrete', 'texture', 'grey', 'wall', 'background', 'minimal'],
    width: 1408,
    height: 768,
    url: concreteWall,
  },
  {
    id: 'cozy-interior',
    title: 'Cozy interior',
    tags: ['interior', 'living room', 'cozy', 'home', 'sofa', 'decor'],
    width: 1376,
    height: 768,
    url: cozyInterior,
  },
  {
    id: 'desert-dunes',
    title: 'Desert dunes',
    tags: ['desert', 'sand', 'dunes', 'warm', 'minimal', 'landscape'],
    width: 1408,
    height: 768,
    url: desertDunes,
  },
  {
    id: 'flower-meadow',
    title: 'Flower meadow',
    tags: ['flowers', 'meadow', 'summer', 'field', 'nature', 'colorful'],
    width: 1400,
    height: 764,
    url: flowerMeadow,
  },
  {
    id: 'fluffy-clouds',
    title: 'Fluffy clouds',
    tags: ['clouds', 'sky', 'blue', 'weather', 'day', 'background'],
    width: 1400,
    height: 764,
    url: fluffyClouds,
  },
  {
    id: 'fresh-berries',
    title: 'Fresh berries',
    tags: ['fruit', 'berries', 'strawberry', 'healthy', 'dessert', 'food'],
    width: 1400,
    height: 764,
    url: freshBerries,
  },
  {
    id: 'golden-retriever',
    title: 'Golden retriever',
    tags: ['dog', 'pet', 'animal', 'puppy', 'park', 'grass'],
    width: 1400,
    height: 764,
    url: goldenRetriever,
  },
  {
    id: 'latte-art',
    title: 'Latte art',
    tags: ['coffee', 'cafe', 'latte', 'cappuccino', 'morning', 'drink'],
    width: 1400,
    height: 764,
    url: latteArt,
  },
  {
    id: 'linen-fabric',
    title: 'Linen fabric',
    tags: ['linen', 'texture', 'fabric', 'neutral', 'background', 'minimal'],
    width: 1400,
    height: 764,
    url: linenFabric,
  },
  {
    id: 'marble-surface',
    title: 'Marble surface',
    tags: ['marble', 'texture', 'stone', 'surface', 'white', 'background'],
    width: 1400,
    height: 764,
    url: marbleSurface,
  },
  {
    id: 'minimal-interior',
    title: 'Minimal interior',
    tags: ['interior', 'minimal', 'chair', 'shadow', 'design', 'white'],
    width: 1400,
    height: 764,
    url: minimalInterior,
  },
  {
    id: 'misty-forest',
    title: 'Misty forest',
    tags: ['forest', 'fog', 'trees', 'green', 'nature', 'moody'],
    width: 1408,
    height: 768,
    url: mistyForest,
  },
  {
    id: 'monstera-leaves',
    title: 'Monstera leaves',
    tags: ['plant', 'leaves', 'green', 'botanical', 'tropical', 'nature'],
    width: 1400,
    height: 764,
    url: monsteraLeaves,
  },
  {
    id: 'mountain-valley',
    title: 'Mountain valley',
    tags: ['mountain', 'valley', 'river', 'landscape', 'green', 'travel'],
    width: 1376,
    height: 768,
    url: mountainValley,
  },
  {
    id: 'neon-street',
    title: 'Neon street',
    tags: ['neon', 'night', 'city', 'street', 'urban', 'lights'],
    width: 1400,
    height: 764,
    url: neonStreet,
  },
  {
    id: 'notebook-pen',
    title: 'Notebook and pen',
    tags: ['notebook', 'desk', 'writing', 'study', 'flat lay', 'coffee'],
    width: 1400,
    height: 764,
    url: notebookPen,
  },
  {
    id: 'ocean-waves',
    title: 'Ocean waves',
    tags: ['ocean', 'sea', 'waves', 'beach', 'aerial', 'travel'],
    width: 1408,
    height: 768,
    url: oceanWaves,
  },
  {
    id: 'orange-cat',
    title: 'Orange cat',
    tags: ['cat', 'pet', 'animal', 'kitten', 'windowsill', 'home'],
    width: 1400,
    height: 764,
    url: orangeCat,
  },
  {
    id: 'paper-texture',
    title: 'Paper texture',
    tags: ['paper', 'texture', 'white', 'background', 'craft', 'minimal'],
    width: 1408,
    height: 768,
    url: paperTexture,
  },
  {
    id: 'pastel-gradient',
    title: 'Pastel gradient',
    tags: ['gradient', 'pastel', 'background', 'abstract', 'pink', 'soft'],
    width: 1400,
    height: 764,
    url: pastelGradient,
  },
  {
    id: 'rain-window',
    title: 'Rain on window',
    tags: ['rain', 'window', 'drops', 'moody', 'city', 'dusk'],
    width: 1400,
    height: 764,
    url: rainWindow,
  },
  {
    id: 'seaside-pier',
    title: 'Seaside pier',
    tags: ['pier', 'sea', 'sunset', 'beach', 'travel', 'calm'],
    width: 1376,
    height: 768,
    url: seasidePier,
  },
  {
    id: 'snow-ridge',
    title: 'Snow ridge',
    tags: ['snow', 'mountain', 'clouds', 'cold', 'landscape', 'travel'],
    width: 1408,
    height: 768,
    url: snowRidge,
  },
  {
    id: 'starry-night',
    title: 'Starry night',
    tags: ['night', 'stars', 'sky', 'space', 'dark', 'astronomy'],
    width: 1400,
    height: 764,
    url: starryNight,
  },
  {
    id: 'succulent-plant',
    title: 'Succulent plants',
    tags: ['succulent', 'plant', 'green', 'pots', 'top view', 'nature'],
    width: 1400,
    height: 764,
    url: succulentPlant,
  },
  {
    id: 'sunset-sky',
    title: 'Sunset sky',
    tags: ['sunset', 'sky', 'clouds', 'orange', 'dusk', 'warm'],
    width: 1376,
    height: 768,
    url: sunsetSky,
  },
  {
    id: 'tropical-coast',
    title: 'Tropical coast',
    tags: ['beach', 'coast', 'palms', 'sand', 'summer', 'travel'],
    width: 1376,
    height: 768,
    url: tropicalCoast,
  },
  {
    id: 'typing-hands',
    title: 'Typing hands',
    tags: ['typing', 'laptop', 'work', 'keyboard', 'office', 'desk'],
    width: 1400,
    height: 764,
    url: typingHands,
  },
  {
    id: 'white-architecture',
    title: 'White architecture',
    tags: ['architecture', 'minimal', 'white', 'building', 'geometric', 'sky'],
    width: 1408,
    height: 768,
    url: whiteArchitecture,
  },
  {
    id: 'white-sneakers',
    title: 'White sneakers',
    tags: ['sneakers', 'shoes', 'fashion', 'product', 'white', 'streetwear'],
    width: 1400,
    height: 764,
    url: whiteSneakers,
  },
  {
    id: 'wood-planks',
    title: 'Wood planks',
    tags: ['wood', 'texture', 'planks', 'rustic', 'background', 'brown'],
    width: 1400,
    height: 764,
    url: woodPlanks,
  },
  {
    id: 'workspace-desk',
    title: 'Desk workspace',
    tags: ['desk', 'laptop', 'workspace', 'office', 'study', 'plant'],
    width: 1400,
    height: 764,
    url: workspaceDesk,
  },
];

const PHOTOS_BY_ID = new Map(BUNDLED_PHOTOS.map((photo) => [photo.id, photo]));

export function findBundledPhoto(id: string): BundledPhoto | undefined {
  return PHOTOS_BY_ID.get(id);
}

/** The URL an asset with this `photoId` should display, or `null` when this build lacks it. */
export function bundledPhotoUrl(photoId: string): string | null {
  return findBundledPhoto(photoId)?.url ?? null;
}

/**
 * Case-insensitive search over titles and tags. An empty query returns every photo, so the panel
 * has something to show before anyone types.
 */
export function searchBundledPhotos(query: string): readonly BundledPhoto[] {
  const term = query.trim().toLowerCase();
  if (term.length === 0) return BUNDLED_PHOTOS;
  return BUNDLED_PHOTOS.filter(
    (photo) =>
      photo.title.toLowerCase().includes(term) ||
      photo.tags.some((tag) => tag.toLowerCase().includes(term)),
  );
}
