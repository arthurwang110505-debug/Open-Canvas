import { applyPalette, GIFEncoder, quantize } from 'gifenc';

import type { VideoFrameSize } from './video';

/**
 * GIF export: the same planned animation frames as the video path, encoded into a looping
 * GIF entirely in the browser.
 *
 * The frame loop lives in `video.ts` and is shared; only the encoder differs. Encoding is
 * pure JavaScript (`gifenc`), so unlike video there is no `MediaRecorder` capability to
 * detect — any browser that can rasterize a PNG can produce a GIF. What GIFs *do* need is
 * restraint: every frame is a palette image and files are traded between humans, so frames
 * are capped smaller than video and offered at fewer frames per second.
 */

/** Frame rates offered for GIF. 15 is smooth; 10 halves the file for longer designs. */
export const GIF_FPS_OPTIONS = [10, 15] as const;
export type GifFps = (typeof GIF_FPS_OPTIONS)[number];
export const DEFAULT_GIF_FPS: GifFps = 15;

/** Longest edge of a GIF frame — chat and docs want small files more than sharp ones. */
export const GIF_LONG_EDGE = 640;

/**
 * The pixel size of a GIF frame: the document scaled so its longest edge fits
 * `GIF_LONG_EDGE`, with even dimensions (mirrors `videoFrameSize` for the same reasons the
 * rasterizer likes predictable sizes).
 */
export function gifFrameSize(size: { width: number; height: number }): VideoFrameSize {
  const longest = Math.max(size.width, size.height);
  const scale = longest > GIF_LONG_EDGE ? GIF_LONG_EDGE / longest : 1;
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
  return { width: even(size.width), height: even(size.height), scale };
}

export interface GifEncodeOptions {
  width: number;
  height: number;
  /** Milliseconds each frame stays on screen; the plan derives it from the chosen fps. */
  delayMs: number;
}

/** A GIF under construction: hand frames in as RGBA rows, take the bytes out when done. */
export interface GifStream {
  /** Adds one `width × height` RGBA frame, quantised immediately to keep memory flat. */
  addFrame(rgba: Uint8ClampedArray): void;
  /** Closes the stream and returns the finished GIF89a bytes. */
  finish(): Uint8Array<ArrayBuffer>;
}

/**
 * Starts a GIF encode. Each frame gets its own quantised palette: frames of an animation
 * often change colour completely (a page flip), and a shared palette would spend its 256
 * entries on colours no single frame uses.
 */
export function createGifEncoder(options: GifEncodeOptions): GifStream {
  const { width, height, delayMs } = options;
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    throw new Error('A GIF frame needs a positive, finite size.');
  }
  if (!Number.isFinite(delayMs) || delayMs <= 0) {
    throw new Error('A GIF frame needs a positive delay.');
  }
  const expected = width * height * 4;
  const gif = GIFEncoder();
  let frameCount = 0;

  return {
    addFrame(rgba) {
      if (rgba.length !== expected) {
        throw new Error(
          `A GIF frame has ${rgba.length.toString()} bytes; expected ${expected.toString()}.`,
        );
      }
      const palette = quantize(rgba, 256);
      const index = applyPalette(rgba, palette);
      gif.writeFrame(index, width, height, {
        palette,
        delay: delayMs,
        // Only the first frame emits the loop block; 0 means "forever".
        ...(frameCount === 0 ? { repeat: 0 } : {}),
      });
      frameCount += 1;
    },
    finish() {
      if (frameCount === 0) throw new Error('A GIF needs at least one frame.');
      gif.finish();
      return gif.bytes();
    },
  };
}

/**
 * Encodes RGBA frames into a GIF89a byte stream that loops forever — a convenience over
 * `createGifEncoder` for callers that already hold every frame.
 */
export function encodeGif(
  frames: readonly Uint8ClampedArray[],
  options: GifEncodeOptions,
): Uint8Array<ArrayBuffer> {
  const stream = createGifEncoder(options);
  for (const rgba of frames) stream.addFrame(rgba);
  return stream.finish();
}
