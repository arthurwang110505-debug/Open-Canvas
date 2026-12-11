/**
 * Clipboard writes for the download dialog's Copy actions, with honest capability checks.
 *
 * Copying is a different promise from downloading: the operating system's clipboard must
 * accept the payload *right now*. So every helper says exactly what went wrong when it
 * cannot — missing API versus a refused write — and points at Download, which always works.
 */

/** Whether an image blob can be offered to the clipboard (`ClipboardItem` + `write`). */
export function imageClipboardAvailable(): boolean {
  return (
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard !== undefined &&
    typeof navigator.clipboard.write === 'function'
  );
}

/** Whether plain text can be written (`writeText`, or `write` with text items). */
export function textClipboardAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    navigator.clipboard !== undefined &&
    (typeof navigator.clipboard.writeText === 'function' ||
      typeof navigator.clipboard.write === 'function')
  );
}

/**
 * Puts a PNG on the clipboard as an image, so it pastes into slides, chat, and image
 * fields — not as a file reference that only this page understands.
 */
export async function copyImageBlob(blob: Blob): Promise<void> {
  if (!imageClipboardAvailable()) {
    throw new Error('This browser cannot copy images to the clipboard. Use Download instead.');
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  } catch (cause) {
    const detail = cause instanceof Error && cause.message ? ` (${cause.message})` : '';
    throw new Error(
      `The browser refused to copy the image${detail}. It may need this tab to stay focused — or use Download instead.`,
      { cause },
    );
  }
}

/**
 * Puts SVG markup on the clipboard as text, so it pastes into Figma, Illustrator, code
 * editors, and anywhere else that reads SVG source. Both plain text and HTML flavors are
 * offered because design tools look for different ones.
 */
export async function copySvgMarkup(svg: string): Promise<void> {
  if (!textClipboardAvailable()) {
    throw new Error('This browser cannot copy text to the clipboard. Use Download instead.');
  }
  try {
    if (typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard.write === 'function') {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([svg], { type: 'text/plain' }),
          'text/html': new Blob([svg], { type: 'text/html' }),
        }),
      ]);
      return;
    }
    if (typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(svg);
      return;
    }
    throw new Error('no clipboard write method');
  } catch (cause) {
    const detail = cause instanceof Error && cause.message ? ` (${cause.message})` : '';
    throw new Error(
      `The browser refused to copy the SVG${detail}. It may need this tab to stay focused — or use Download instead.`,
      { cause },
    );
  }
}
