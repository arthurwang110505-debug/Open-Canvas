import {
  createBlankDocument,
  createRectElement,
  ok,
  type DesignDocument,
} from '@opencanvas/document';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_GIF_FPS, GIF_FPS_OPTIONS, GIF_LONG_EDGE, encodeGif, gifFrameSize } from './gif';
import { renderDocumentToVideo, type VideoFrameRecorder, type VideoRecordingSpec } from './video';

const fixedDate = new Date('2026-04-05T06:07:08.000Z');

/** A solid frame of `width × height` pixels in one colour, as RGBA rows. */
function solidFrame(width: number, height: number, rgb: [number, number, number]) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4 + 0] = rgb[0];
    rgba[i * 4 + 1] = rgb[1];
    rgba[i * 4 + 2] = rgb[2];
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

/**
 * Reads just enough of the byte stream to assert what a player would see: header, loop
 * extension, per-frame graphic control extensions (which carry the delay), and trailer.
 */
function parseGif(bytes: Uint8Array) {
  const text = String.fromCharCode(...bytes);
  const header = text.slice(0, 6);
  const trailer = bytes[bytes.length - 1];
  const loopsForever = text.includes('NETSCAPE2.0');
  const delays: number[] = [];
  for (let i = 0; i < bytes.length - 7; i += 1) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) {
      // GCE: packed, delay in centiseconds (little endian), transparent index, terminator.
      delays.push((bytes[i + 4] ?? 0) | ((bytes[i + 5] ?? 0) << 8));
      i += 7;
    }
  }
  return { header, trailer, loopsForever, delays };
}

describe('gifFrameSize', () => {
  it('keeps a small design at its own size', () => {
    expect(gifFrameSize({ width: 500, height: 300 })).toEqual({
      width: 500,
      height: 300,
      scale: 1,
    });
  });

  it(`caps the longest edge at ${GIF_LONG_EDGE.toString()} px and keeps the aspect ratio`, () => {
    const size = gifFrameSize({ width: 1600, height: 900 });
    expect(size.width).toBe(GIF_LONG_EDGE);
    expect(size.height).toBe(360);
    expect(size.scale).toBeCloseTo(GIF_LONG_EDGE / 1600, 5);
  });

  it('always produces even dimensions', () => {
    const size = gifFrameSize({ width: 1376, height: 767 });
    expect(size.width % 2).toBe(0);
    expect(size.height % 2).toBe(0);
  });
});

describe('encodeGif', () => {
  it('encodes a looping GIF89a with one graphic control extension per frame', () => {
    const bytes = encodeGif([solidFrame(4, 4, [255, 0, 0]), solidFrame(4, 4, [0, 0, 255])], {
      width: 4,
      height: 4,
      delayMs: 100,
    });
    const parsed = parseGif(bytes);
    expect(parsed.header).toBe('GIF89a');
    expect(parsed.trailer).toBe(0x3b);
    expect(parsed.loopsForever).toBe(true);
    expect(parsed.delays).toEqual([10, 10]); // 100 ms is 10 centiseconds
  });

  it('accepts a single frame, which is how a design without entrances exports', () => {
    const bytes = encodeGif([solidFrame(2, 2, [10, 20, 30])], {
      width: 2,
      height: 2,
      delayMs: 67,
    });
    expect(parseGif(bytes).delays).toHaveLength(1);
  });

  it('refuses frames it cannot encode instead of writing a corrupt file', () => {
    const good = solidFrame(4, 4, [1, 2, 3]);
    expect(() => encodeGif([], { width: 4, height: 4, delayMs: 100 })).toThrow(/at least one/);
    expect(() =>
      encodeGif([new Uint8ClampedArray(3)], { width: 4, height: 4, delayMs: 100 }),
    ).toThrow(/expected 64/);
    expect(() => encodeGif([good], { width: 4, height: 4, delayMs: 0 })).toThrow(/positive delay/);
    expect(() => encodeGif([good], { width: 0, height: 4, delayMs: 100 })).toThrow(
      /positive, finite/,
    );
  });

  it('offers GIF-friendly frame rates and a default inside them', () => {
    expect([...GIF_FPS_OPTIONS]).toEqual([10, 15]);
    expect(GIF_FPS_OPTIONS).toContain(DEFAULT_GIF_FPS);
  });
});

describe('renderDocumentToVideo with a custom frame size', () => {
  function documentWithAnimation(): DesignDocument {
    const document = createBlankDocument({ id: 'doc_gif', name: 'Loop', now: fixedDate });
    const rect = createRectElement({ id: 'r1', x: 10, y: 20, width: 100, height: 50 });
    document.pages[0]?.elements.push({
      ...rect,
      animation: { type: 'rise', duration: 1, delay: 0 },
    });
    return document;
  }

  it('rasters and records at the override size, which is how GIF caps its frames', async () => {
    const document = documentWithAnimation();
    const rasterize = vi.fn((..._args: unknown[]) =>
      Promise.resolve(ok('data:image/png;base64,AA==')),
    );
    let spec: VideoRecordingSpec | null = null;
    const createRecorder = (given: VideoRecordingSpec): VideoFrameRecorder => {
      spec = given;
      return {
        addFrame: () => undefined,
        finish: () =>
          Promise.resolve({
            blob: new Blob(['gif'], { type: 'image/gif' }),
            mimeType: 'image/gif',
            extension: 'gif' as const,
          }),
        cancel: () => undefined,
      };
    };

    const result = await renderDocumentToVideo(document, {
      fps: 15,
      rasterize,
      createRecorder,
      frameSize: () => ({ width: 640, height: 360, scale: 0.64 }),
    });

    expect(result.ok).toBe(true);
    expect(spec).toMatchObject({ width: 640, height: 360 });
    // The rasterizer is handed the scale that produces the capped frame.
    expect(rasterize.mock.calls[0]?.[2]).toBe(0.64);
  });
});
