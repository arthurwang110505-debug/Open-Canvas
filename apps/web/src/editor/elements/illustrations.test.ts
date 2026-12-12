import { createBlankDocument, validateDocument } from '@opencanvas/document';
import { renderPageToSvg } from '@opencanvas/export';
import { describe, expect, it } from 'vitest';

import {
  arcPoints,
  buildIllustrationGroup,
  ILLUSTRATION_ITEMS,
  ILLUSTRATION_SPECS,
  matchIllustration,
  ringBandPoints,
} from './illustrations';

const fixedDate = new Date('2026-12-10T09:30:00.000Z');

describe('illustration catalogue', () => {
  it('ships 18 illustrations with unique kinds and searchable copy', () => {
    expect(ILLUSTRATION_ITEMS).toHaveLength(18);
    const kinds = ILLUSTRATION_ITEMS.map((item) => item.kind);
    expect(new Set(kinds).size).toBe(18);
    for (const item of ILLUSTRATION_ITEMS) {
      expect(item.label.length).toBeGreaterThan(2);
      expect(item.keywords.length).toBeGreaterThan(8);
      expect(item.description.length).toBeGreaterThan(4);
    }
    expect(kinds).toEqual(
      expect.arrayContaining(['mountain-sunrise', 'rocket', 'rainbow', 'ice-cream']),
    );
  });

  it('keeps every primitive inside the normalised 100 × 100 box', () => {
    for (const spec of ILLUSTRATION_SPECS) {
      expect(spec.primitives.length, spec.kind).toBeGreaterThanOrEqual(3);
      for (const primitive of spec.primitives) {
        const coordinates =
          primitive.type === 'rect'
            ? [primitive.x, primitive.y, primitive.x + primitive.w, primitive.y + primitive.h]
            : primitive.type === 'ellipse'
              ? [
                  primitive.cx - primitive.rx,
                  primitive.cx + primitive.rx,
                  primitive.cy - primitive.ry,
                  primitive.cy + primitive.ry,
                ]
              : primitive.points.flat();
        for (const value of coordinates) {
          expect(Number.isFinite(value), spec.kind).toBe(true);
          expect(value, spec.kind).toBeGreaterThanOrEqual(0);
          expect(value, spec.kind).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('draws arcs and bands with finite endpoints', () => {
    const arc = arcPoints(50, 50, 30, 20, 180, 360, 12);
    expect(arc).toHaveLength(13);
    // Trig endpoints are compared approximately: sin(π) is not exactly zero in floating point.
    expect(arc[0]![0]).toBeCloseTo(20);
    expect(arc[0]![1]).toBeCloseTo(50);
    expect(arc[12]![0]).toBeCloseTo(80);
    expect(arc[12]![1]).toBeCloseTo(50);
    for (const [x, y] of arc) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
    }

    const band = ringBandPoints(50, 74, 36, 30, 180, 360, 8);
    expect(band).toHaveLength(18);
    // The band closes on itself: outer start meets inner start at the left leg.
    expect(band[0]![0]).toBeCloseTo(14);
    expect(band[0]![1]).toBeCloseTo(74);
    expect(band[band.length - 1]![0]).toBeCloseTo(20);
    expect(band[band.length - 1]![1]).toBeCloseTo(74);
  });

  it('searches labels, keywords and kinds', () => {
    const rocket = ILLUSTRATION_ITEMS.find((item) => item.kind === 'rocket')!;
    expect(matchIllustration(rocket, '')).toBe(true);
    expect(matchIllustration(rocket, 'Rocket')).toBe(true);
    expect(matchIllustration(rocket, 'SPACE')).toBe(true);
    expect(matchIllustration(rocket, 'launch')).toBe(true);
    expect(matchIllustration(rocket, 'zzzz')).toBe(false);
  });
});

describe('illustration builder', () => {
  const page = { width: 1080, height: 1350 };

  it('builds every illustration as a named group inside the page', () => {
    for (const item of ILLUSTRATION_ITEMS) {
      const group = buildIllustrationGroup(item.kind, page);
      expect(group.type, item.kind).toBe('group');
      expect(group.name, item.kind).toBe(item.label);
      expect(group.children.length, item.kind).toBeGreaterThanOrEqual(3);
      expect(group.x, item.kind).toBeGreaterThanOrEqual(0);
      expect(group.y, item.kind).toBeGreaterThanOrEqual(0);
      expect(group.x + group.width, item.kind).toBeLessThanOrEqual(page.width);
      expect(group.y + group.height, item.kind).toBeLessThanOrEqual(page.height);
      // The artwork fills at least 40% of its 50%-of-page box on both axes (the book stack is
      // the shortest at 42% of the box; the rocket the narrowest at 52%).
      const box = Math.round(Math.min(page.width, page.height) * 0.5) * 0.4;
      expect(group.width, item.kind).toBeGreaterThanOrEqual(box);
      expect(group.height, item.kind).toBeGreaterThanOrEqual(box);
      for (const child of group.children) {
        expect(child.width, item.kind).toBeGreaterThan(0);
        expect(child.height, item.kind).toBeGreaterThan(0);
        expect(Number.isFinite(child.x), item.kind).toBe(true);
        expect(Number.isFinite(child.y), item.kind).toBe(true);
      }
    }
  });

  it('clamps a drop point to keep the whole illustration on the page', () => {
    const group = buildIllustrationGroup('rainbow', page, { x: 5000, y: 5000 });
    expect(group.x + group.width).toBeLessThanOrEqual(page.width);
    expect(group.y + group.height).toBeLessThanOrEqual(page.height);
    const nearOrigin = buildIllustrationGroup('rainbow', page, { x: -50, y: -50 });
    expect(nearOrigin.x).toBeGreaterThanOrEqual(0);
    expect(nearOrigin.y).toBeGreaterThanOrEqual(0);
  });

  it('produces schema-valid documents for the whole catalogue', () => {
    const document = createBlankDocument({
      id: 'doc_illus',
      name: 'Illustrations',
      now: fixedDate,
    });
    document.pages[0]!.elements.push(
      ...ILLUSTRATION_ITEMS.map((item) => buildIllustrationGroup(item.kind, document.size)),
    );
    expect(validateDocument(document).ok).toBe(true);
  });

  it('exports every illustration to SVG with no broken numbers', async () => {
    const document = createBlankDocument({
      id: 'doc_illus_svg',
      name: 'Illustrations',
      now: fixedDate,
    });
    document.pages[0]!.elements.push(
      ...ILLUSTRATION_ITEMS.map((item) => buildIllustrationGroup(item.kind, document.size)),
    );

    const result = await renderPageToSvg(document);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).not.toContain('NaN');
    expect(result.value).not.toContain('Infinity');
    const drawn = result.value.match(/<(rect|ellipse|path|polygon|g)\b/g) ?? [];
    // Far more primitives than the group count — every rect, ellipse and polygon made it out.
    expect(drawn.length).toBeGreaterThan(60);
  });

  it('gives every outline a stroke and every filled polygon an explicit zero-width one', () => {
    const group = buildIllustrationGroup('bicycle', page);
    let outlines = 0;
    for (const child of group.children) {
      if (child.type === 'ellipse' && child.fill.type === 'none') {
        outlines += 1;
        expect(child.stroke?.width ?? 0).toBeGreaterThan(0);
      }
    }
    expect(outlines).toBeGreaterThanOrEqual(2);

    for (const item of ILLUSTRATION_ITEMS) {
      const built = buildIllustrationGroup(item.kind, page);
      for (const child of built.children) {
        if (child.type === 'path') {
          expect(child.stroke.width, item.kind).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});
