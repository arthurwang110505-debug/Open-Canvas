import { createGifEncoder, type VideoFrameRecorder, type VideoRecording } from '@opencanvas/export';

/**
 * The GIF half of the browser export services: a `VideoFrameRecorder` that decodes the
 * frame loop's PNG data URLs and encodes them with `gifenc` instead of `MediaRecorder`.
 *
 * Because the encoding is plain JavaScript there is no capability to detect — this exists
 * in every browser that can draw to a canvas. Frames are quantised as they arrive, so a
 * twenty second design holds palette indices, not full RGBA copies.
 */
export function createBrowserGifRecorder(spec: {
  fps: number;
  width: number;
  height: number;
  frameCount: number;
  duration: number;
}): VideoFrameRecorder {
  const encoder = createGifEncoder({
    width: spec.width,
    height: spec.height,
    delayMs: Math.round(1000 / spec.fps),
  });
  let frames = 0;

  const decodeToRgba = async (dataUrl: string): Promise<Uint8ClampedArray> => {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot read back rendered frames.');
    // The rasterizer sizes to the same scale; drawing into the spec-sized canvas absorbs
    // any rounding difference so every frame matches the encoder's dimensions exactly.
    context.drawImage(image, 0, 0, spec.width, spec.height);
    return context.getImageData(0, 0, spec.width, spec.height).data;
  };

  return {
    async addFrame(dataUrl) {
      encoder.addFrame(await decodeToRgba(dataUrl));
      frames += 1;
    },
    finish(): Promise<VideoRecording> {
      if (frames === 0) {
        return Promise.reject(new Error('The animation produced no frames to encode.'));
      }
      const bytes = encoder.finish();
      return Promise.resolve({
        blob: new Blob([bytes], { type: 'image/gif' }),
        mimeType: 'image/gif',
        extension: 'gif',
      });
    },
    cancel() {
      // Nothing external to release: the stream is simply dropped without `finish()`.
      frames = 0;
    },
  };
}
