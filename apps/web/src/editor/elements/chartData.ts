import type { DesignElement, GroupElement, PathElement } from '@opencanvas/document';

import {
  buildAreaChartElements,
  buildBarChartElements,
  buildDonutChartElements,
  buildLineChartElements,
  buildPieChartElements,
  buildRadarChartElements,
  buildScatterChartElements,
  type ChartDatum,
  type ChartKind,
} from './charts';

/**
 * Chart data editing (Canva "Edit data").
 *
 * Charts are groups of primitives, so the data is recovered from the visible
 * labels (value labels hold the numbers, category/legend labels hold the names)
 * and the bar/slice/dot fills hold the colors. Regeneration rebuilds the group's
 * children at the group's current bounds, so moving/resizing a chart first and
 * then editing its data keeps its place and size. A chart whose children were
 * manually rearranged beyond recognition returns null and the panel explains
 * that data editing is unavailable.
 */

export interface ParsedChart {
  kind: ChartKind;
  data: ChartDatum[];
}

function isText(element: DesignElement): element is Extract<DesignElement, { type: 'text' }> {
  return element.type === 'text';
}

function solidFillColor(element: DesignElement): string | null {
  if ('fill' in element && element.fill.type === 'solid') return element.fill.color;
  return null;
}

function parseNumber(text: string): number | null {
  const trimmed = text.trim().replace(/,/g, '');
  if (trimmed.length === 0) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function parseBarChart(group: GroupElement): ChartDatum[] | null {
  const children = group.children;
  const rects = children.filter((child) => child.type === 'rect').sort((a, b) => a.x - b.x);
  const texts = children.filter(isText);
  if (rects.length < 2 || rects.length > 8) return null;
  if (texts.length !== rects.length * 2) return null;

  const baselineY = Math.max(...rects.map((rect) => rect.y + rect.height));
  const data: ChartDatum[] = [];
  for (const rect of rects) {
    const centerX = rect.x + rect.width / 2;
    const valueText = texts
      .filter((text) => text.y < rect.y)
      .sort(
        (a, b) => Math.abs(a.x + a.width / 2 - centerX) - Math.abs(b.x + b.width / 2 - centerX),
      )[0];
    const labelText = texts
      .filter((text) => text.y > baselineY)
      .sort(
        (a, b) => Math.abs(a.x + a.width / 2 - centerX) - Math.abs(b.x + b.width / 2 - centerX),
      )[0];
    if (!valueText || !labelText) return null;
    const value = parseNumber(valueText.text);
    if (value === null || value <= 0) return null;
    const color = solidFillColor(rect);
    if (!color) return null;
    data.push({ label: labelText.text.trim() || 'Item', value, color });
  }
  return data;
}

function parsePieChart(group: GroupElement): ChartDatum[] | null {
  const children = group.children;
  const texts = children.filter(isText).sort((a, b) => a.y - b.y);
  const swatches = children.filter((child) => child.type === 'rect').sort((a, b) => a.y - b.y);
  if (texts.length < 2 || texts.length > 8) return null;
  if (swatches.length !== texts.length) return null;

  const data: ChartDatum[] = [];
  for (let index = 0; index < texts.length; index += 1) {
    const text = texts[index]!;
    const swatch = swatches[index]!;
    // Legend reads "Label · 40%".
    const separator = text.text.lastIndexOf('·');
    if (separator < 0) return null;
    const label = text.text.slice(0, separator).trim();
    const percentText = text.text
      .slice(separator + 1)
      .trim()
      .replace('%', '')
      .trim();
    const percent = parseNumber(percentText);
    if (!label || percent === null || percent <= 0) return null;
    const color = solidFillColor(swatch);
    if (!color) return null;
    data.push({ label, value: percent, color });
  }
  return data;
}

function parseDonutChart(group: GroupElement): ChartDatum[] | null {
  const children = group.children;
  // The hole shows a total that is not a legend row, so only rows with a separator count.
  const texts = children
    .filter(isText)
    .filter((text) => text.text.includes('\u00b7'))
    .sort((a, b) => a.y - b.y);
  const swatches = children.filter((child) => child.type === 'rect').sort((a, b) => a.y - b.y);
  if (texts.length < 2 || texts.length > 8) return null;
  if (swatches.length !== texts.length) return null;

  const data: ChartDatum[] = [];
  for (let index = 0; index < texts.length; index += 1) {
    const text = texts[index]!;
    const swatch = swatches[index]!;
    const separator = text.text.lastIndexOf('\u00b7');
    const label = text.text.slice(0, separator).trim();
    const percent = parseNumber(
      text.text
        .slice(separator + 1)
        .trim()
        .replace('%', '')
        .trim(),
    );
    if (!label || percent === null || percent <= 0) return null;
    const color = solidFillColor(swatch);
    if (!color) return null;
    data.push({ label, value: percent, color });
  }
  return data;
}

function parseLineChart(group: GroupElement): ChartDatum[] | null {
  const children = group.children;
  const dots = children.filter((child) => child.type === 'ellipse').sort((a, b) => a.x - b.x);
  const texts = children.filter(isText);
  if (dots.length < 2 || dots.length > 8) return null;
  if (texts.length !== dots.length * 2) return null;

  const baselineY = Math.max(...dots.map((dot) => dot.y + dot.height)) + 1;
  const trend = children.find(
    (child) => child.type === 'path' && child.fill.type === 'none' && !child.closed,
  );
  const lineColor = trend?.type === 'path' ? trend.stroke.color : '#6d45e8';

  const data: ChartDatum[] = [];
  for (const dot of dots) {
    const centerX = dot.x + dot.width / 2;
    const centerY = dot.y + dot.height / 2;
    const valueText = texts
      .filter((text) => text.y < centerY)
      .sort(
        (a, b) => Math.abs(a.x + a.width / 2 - centerX) - Math.abs(b.x + b.width / 2 - centerX),
      )[0];
    const labelText = texts
      .filter((text) => text.y > baselineY)
      .sort(
        (a, b) => Math.abs(a.x + a.width / 2 - centerX) - Math.abs(b.x + b.width / 2 - centerX),
      )[0];
    if (!valueText || !labelText) return null;
    const value = parseNumber(valueText.text);
    if (value === null || value <= 0) return null;
    data.push({ label: labelText.text.trim() || 'Item', value, color: lineColor });
  }
  return data;
}

function parseScatterChart(group: GroupElement): ChartDatum[] | null {
  const children = group.children;
  const dots = children
    .filter((child) => child.type === 'ellipse')
    .sort((a, b) => a.x - b.x);
  const texts = children.filter(isText);
  if (dots.length < 2 || dots.length > 8) return null;
  if (texts.length !== dots.length * 2) return null;

  const baselineY = Math.max(...dots.map((dot) => dot.y + dot.height)) + 1;
  const data: ChartDatum[] = [];
  for (const dot of dots) {
    const centerX = dot.x + dot.width / 2;
    const centerY = dot.y + dot.height / 2;
    const valueText = texts
      .filter((text) => text.y < centerY)
      .sort(
        (a, b) => Math.abs(a.x + a.width / 2 - centerX) - Math.abs(b.x + b.width / 2 - centerX),
      )[0];
    const labelText = texts
      .filter((text) => text.y > baselineY)
      .sort(
        (a, b) => Math.abs(a.x + a.width / 2 - centerX) - Math.abs(b.x + b.width / 2 - centerX),
      )[0];
    if (!valueText || !labelText) return null;
    const value = parseNumber(valueText.text);
    if (value === null || value <= 0) return null;
    const color = dot.fill.type === 'solid' ? dot.fill.color : '#6d45e8';
    data.push({ label: labelText.text.trim() || 'Item', value, color });
  }
  return data;
}

function parseRadarChart(group: GroupElement): ChartDatum[] | null {
  const children = group.children;
  const texts = children.filter(isText);
  // The data polygon is the closed path with the thickest stroke; the lighter closed
  // paths are the concentric rings. Its points run in build order (= data order).
  const closed = children.filter(
    (child) => child.type === 'path' && child.closed,
  ) as PathElement[];
  const polygon = [...closed].sort((a, b) => b.stroke.width - a.stroke.width)[0];
  if (!polygon || polygon.points.length < 3) return null;
  const color = polygon.stroke.color;
  const remaining = [...texts];
  const data: ChartDatum[] = [];
  for (const point of polygon.points) {
    const px = polygon.x + point.x;
    const py = polygon.y + point.y;
    let valueIndex = -1;
    let labelIndex = -1;
    let bestValue = Number.POSITIVE_INFINITY;
    let bestLabel = Number.POSITIVE_INFINITY;
    remaining.forEach((text, index) => {
      const d = Math.hypot(text.x + text.width / 2 - px, text.y + text.height / 2 - py);
      const value = parseNumber(text.text);
      if (value !== null && value > 0) {
        if (d < bestValue) {
          bestValue = d;
          valueIndex = index;
        }
      } else if (d < bestLabel) {
        bestLabel = d;
        labelIndex = index;
      }
    });
    const valueText = valueIndex >= 0 ? remaining[valueIndex] : null;
    const labelText = labelIndex >= 0 ? remaining[labelIndex] : null;
    const value = valueText ? parseNumber(valueText.text) : null;
    if (!valueText || !labelText || value === null || value <= 0) return null;
    data.push({ label: labelText.text.trim() || 'Item', value, color });
    for (const index of [valueIndex, labelIndex].sort((a, b) => b - a)) {
      remaining.splice(index, 1);
    }
  }
  return data;
}

/** Recovers chart data from a group, or null when it is not a recognizable chart. */
export function parseChartGroup(group: GroupElement): ParsedChart | null {
  const name = group.name ?? '';
  const kind: ChartKind | null =
    name === 'Bar chart'
      ? 'bar'
      : name === 'Pie chart'
        ? 'pie'
        : name === 'Line chart'
          ? 'line'
          : name === 'Donut chart'
            ? 'donut'
            : name === 'Area chart'
              ? 'area'
              : name === 'Scatter chart'
                ? 'scatter'
                : name === 'Radar chart'
                  ? 'radar'
                  : null;
  if (!kind) return null;
  const data =
    kind === 'bar'
      ? parseBarChart(group)
      : kind === 'pie'
        ? parsePieChart(group)
        : kind === 'donut'
          ? parseDonutChart(group)
          : kind === 'scatter'
            ? parseScatterChart(group)
            : kind === 'radar'
              ? parseRadarChart(group)
              : // Area charts carry the same dots and labels as line charts.
                parseLineChart(group);
  return data ? { kind, data } : null;
}

/**
 * Rebuilds a chart group's children from edited data, keeping the group's id,
 * position and size. Children are built in group-relative coordinates.
 */
export function regenerateChartGroup(
  group: GroupElement,
  data: readonly ChartDatum[],
): GroupElement {
  const parsed = parseChartGroup(group);
  const byName: Record<string, ChartKind> = {
    'Bar chart': 'bar',
    'Pie chart': 'pie',
    'Line chart': 'line',
    'Donut chart': 'donut',
    'Area chart': 'area',
    'Scatter chart': 'scatter',
    'Radar chart': 'radar',
  };
  const kind = parsed?.kind ?? byName[group.name ?? ''] ?? 'bar';
  const origin = { x: 0, y: 0 };
  const children =
    kind === 'bar'
      ? buildBarChartElements(data, origin, group.width, group.height)
      : kind === 'pie'
        ? buildPieChartElements(data, origin, group.width, group.height)
        : kind === 'donut'
          ? buildDonutChartElements(data, origin, group.width, group.height)
          : kind === 'area'
            ? buildAreaChartElements(data, origin, group.width, group.height)
            : kind === 'scatter'
              ? buildScatterChartElements(data, origin, group.width, group.height)
              : kind === 'radar'
                ? buildRadarChartElements(data, origin, group.width, group.height)
                : buildLineChartElements(data, origin, group.width, group.height);
  return { ...group, children };
}
