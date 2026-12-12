import { createBlankDocument, validateDocument, type DesignDocument } from '@opencanvas/document';
import { TooltipProvider } from '@opencanvas/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { EditorPage } from './EditorPage';
import { activateSidebarTab, openPropertiesPanel } from './testHelpers';
import { buildChartGroup } from './elements/charts';
import { parseChartGroup, regenerateChartGroup } from './elements/chartData';
import { buildQrGroup, qrDarkRuns } from './elements/qr';
import { buildGridGroup } from './elements/grids';
import {
  arrowPoints,
  cloudPoints,
  diamondPoints,
  heartPoints,
  moonPoints,
  plusPoints,
  regularPolygonPoints,
  ribbonPoints,
  speechBubblePoints,
} from './elements/shapeGeometry';
import { SHAPE_ITEMS } from './elements/shapeItems';
import { CHART_ITEMS } from './elements/charts';
import { GRID_ITEMS } from './elements/grids';

const fixedDate = new Date('2026-10-21T09:30:00.000Z');

function renderEditor(document?: DesignDocument) {
  const doc = document ?? createBlankDocument({ id: 'doc_charts', name: 'Charts', now: fixedDate });
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <EditorPage document={doc} />
    </TooltipProvider>,
  );
  return { user };
}

describe('shape geometry (Sprint 4)', () => {
  it('ships 30 shapes with unique kinds', () => {
    expect(SHAPE_ITEMS).toHaveLength(30);
    const kinds = SHAPE_ITEMS.map((item) => item.kind);
    expect(new Set(kinds).size).toBe(30);
    expect(kinds).toContain('pentagon');
    expect(kinds).toContain('heart');
    expect(kinds).toContain('arrow-right');
    expect(kinds).toContain('ribbon');
    // Sprint 8 silhouettes.
    expect(kinds).toContain('cross');
    expect(kinds).toContain('chevron');
    expect(kinds).toContain('bolt');
    expect(kinds).toContain('shield');
    expect(kinds).toContain('flag');
    expect(kinds).toContain('parallelogram');
    expect(kinds).toContain('trapezoid');
    expect(kinds).toContain('burst');
  });

  it('generates the right point counts for polygons and arrows', () => {
    expect(regularPolygonPoints(50, 50, 50, 5)).toHaveLength(5);
    expect(regularPolygonPoints(50, 50, 50, 8)).toHaveLength(8);
    expect(diamondPoints(0, 0, 100)).toHaveLength(4);
    expect(arrowPoints('right', 0, 0, 100)).toHaveLength(7);
    expect(arrowPoints('both', 0, 0, 100)).toHaveLength(10);
    expect(plusPoints(0, 0, 100)).toHaveLength(12);
    expect(speechBubblePoints(0, 0, 100)).toHaveLength(7);
    expect(ribbonPoints(0, 0, 100)).toHaveLength(12);
  });

  it('generates smooth silhouettes for heart, moon and cloud', () => {
    expect(heartPoints(0, 0, 100).length).toBeGreaterThanOrEqual(24);
    expect(moonPoints(0, 0, 100).length).toBeGreaterThanOrEqual(20);
    expect(cloudPoints(0, 0, 100).length).toBeGreaterThanOrEqual(20);
    for (const points of [
      heartPoints(10, 20, 100),
      moonPoints(10, 20, 100),
      cloudPoints(10, 20, 100),
    ]) {
      for (const point of points) {
        expect(Number.isFinite(point.x)).toBe(true);
        expect(Number.isFinite(point.y)).toBe(true);
        expect(point.x).toBeGreaterThanOrEqual(10);
        expect(point.x).toBeLessThanOrEqual(110);
        expect(point.y).toBeGreaterThanOrEqual(20);
        expect(point.y).toBeLessThanOrEqual(120);
      }
    }
  });
});

describe('chart and grid builders (Sprint 4)', () => {
  it('ships 7 charts and 7 grids', () => {
    expect(CHART_ITEMS).toHaveLength(7);
    expect(GRID_ITEMS).toHaveLength(7);
    expect(CHART_ITEMS.map((item) => item.kind)).toEqual(
      expect.arrayContaining(['donut', 'area', 'scatter', 'radar']),
    );
    expect(GRID_ITEMS.map((item) => item.kind)).toEqual(
      expect.arrayContaining(['grid-2x3', 'grid-stack-2', 'grid-feature-3']),
    );
  });

  it('builds a bar chart group with bars, values and labels', () => {
    const group = buildChartGroup('bar', { width: 1080, height: 1080 });
    expect(group.type).toBe('group');
    expect(group.name).toBe('Bar chart');
    // 4 bars + 4 value labels + 4 category labels + 1 baseline.
    expect(group.children).toHaveLength(13);
    const rects = group.children.filter((child) => child.type === 'rect');
    expect(rects).toHaveLength(4);
    const texts = group.children.filter((child) => child.type === 'text');
    expect(texts).toHaveLength(8);
  });

  it('builds a pie chart group with slices and a legend', () => {
    const group = buildChartGroup('pie', { width: 1080, height: 1080 });
    expect(group.name).toBe('Pie chart');
    // 4 slices + 4 swatches + 4 legend labels.
    expect(group.children).toHaveLength(12);
    expect(group.children.filter((child) => child.type === 'path')).toHaveLength(4);
  });

  it('builds a line chart group with a trend line, dots and labels', () => {
    const group = buildChartGroup('line', { width: 1080, height: 1080 });
    expect(group.name).toBe('Line chart');
    // baseline + trend + 5 dots + 5 values + 5 labels.
    expect(group.children).toHaveLength(17);
    expect(group.children.filter((child) => child.type === 'ellipse')).toHaveLength(5);
  });

  it('builds photo grids with the right number of frames', () => {
    expect(buildGridGroup('grid-2x2', { width: 1080, height: 1080 }).children).toHaveLength(4);
    expect(buildGridGroup('grid-3x3', { width: 1080, height: 1080 }).children).toHaveLength(9);
    expect(buildGridGroup('grid-strip-3', { width: 1080, height: 1080 }).children).toHaveLength(3);
    expect(buildGridGroup('grid-duo', { width: 1080, height: 1080 }).children).toHaveLength(2);
    expect(buildGridGroup('grid-2x3', { width: 1080, height: 1080 }).children).toHaveLength(6);
    expect(buildGridGroup('grid-stack-2', { width: 1080, height: 1080 }).children).toHaveLength(2);
    expect(buildGridGroup('grid-feature-3', { width: 1080, height: 1080 }).children).toHaveLength(
      3,
    );
    for (const child of buildGridGroup('grid-2x2', { width: 1080, height: 1080 }).children) {
      expect(child.type).toBe('frame');
    }
  });

  it('inserts a donut chart from the panel and edits its data in Properties', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');
    await user.click(screen.getByRole('button', { name: 'Donut chart' }));

    let properties = openPropertiesPanel();
    expect(within(properties).getByText('Chart data')).toBeInTheDocument();

    const labelInput = within(properties).getByLabelText('Label for item 1');
    await user.clear(labelInput);
    await user.type(labelInput, 'Referral');
    await user.click(within(properties).getByRole('button', { name: 'Apply chart data' }));

    properties = openPropertiesPanel();
    expect(within(properties).getByLabelText('Label for item 1')).toHaveValue('Referral');
    // Applying data is one undo step, like every other chart edit.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    properties = openPropertiesPanel();
    expect(within(properties).getByLabelText('Label for item 1')).toHaveValue('Direct');
  });

  it('inserts an area chart and a feature grid from the panel', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');
    await user.click(screen.getByRole('button', { name: 'Area chart' }));
    await user.click(screen.getByRole('button', { name: 'Feature + 2' }));

    await activateSidebarTab(user, 'Layers');
    const layers = screen.getByRole('tabpanel', { name: 'Layers' });
    expect(within(layers).getByText('Area chart')).toBeInTheDocument();
    expect(within(layers).getAllByText('Photo grid').length).toBeGreaterThan(0);
  });

  it('produces schema-valid documents when charts and grids are inserted', () => {
    const document = createBlankDocument({ id: 'doc_valid', name: 'Valid', now: fixedDate });
    document.pages[0]!.elements.push(
      buildChartGroup('bar', document.size),
      buildGridGroup('grid-2x2', document.size),
    );
    expect(validateDocument(document).ok).toBe(true);
  });
});

describe('elements panel — charts and grids (Sprint 4)', () => {
  it('shows Charts and Grids sections and inserts them on click', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');

    expect(screen.getByRole('region', { name: 'Charts' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Grids' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bar chart' }));
    let properties = openPropertiesPanel();
    expect(
      within(properties).getByRole('heading', { level: 2, name: 'Group' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();

    // Opening Properties switches the drawer away from Elements; go back for the grid.
    await activateSidebarTab(user, 'Elements');
    await user.click(screen.getByRole('button', { name: '2 × 2 grid' }));
    properties = openPropertiesPanel();
    expect(
      within(properties).getByRole('heading', { level: 2, name: 'Group' }),
    ).toBeInTheDocument();
  });

  it('filters charts and grids with the category chips', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');

    await user.click(screen.getByRole('button', { name: 'Charts' }));
    expect(screen.getByRole('region', { name: 'Charts' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Shapes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Grids' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Grids' }));
    expect(screen.getByRole('region', { name: 'Grids' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Charts' })).not.toBeInTheDocument();
  });

  it('inserts a new Sprint 4 shape (heart) as a path', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');
    const shapes = screen.getByRole('region', { name: 'Shapes' });

    await user.click(within(shapes).getByRole('button', { name: 'Heart' }));
    const properties = openPropertiesPanel();
    // 30% of a 1080 square, centred — same placement as every other shape.
    expect(within(properties).getByLabelText('Width')).toHaveValue('324');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
  });
});

describe('scatter, radar and QR (schema v13)', () => {
  const makeDoc = (group: ReturnType<typeof buildChartGroup>) => {
    const document = createBlankDocument({ id: 'doc_new_kind', name: 'New kinds', now: fixedDate });
    document.pages[0]!.elements.push(group);
    return document;
  };

  it('builds a scatter chart with dots, axes, values and labels', () => {
    const group = buildChartGroup('scatter', { width: 1080, height: 1080 });
    expect(group.name).toBe('Scatter chart');
    const dots = group.children.filter((child) => child.type === 'ellipse');
    expect(dots).toHaveLength(5);
    const paths = group.children.filter((child) => child.type === 'path');
    expect(paths).toHaveLength(2); // the two axes
    expect(validateDocument(makeDoc(group)).ok).toBe(true);
  });

  it('builds a radar chart with rings, spokes and a data polygon', () => {
    const group = buildChartGroup('radar', { width: 1080, height: 1080 });
    expect(group.name).toBe('Radar chart');
    const paths = group.children.filter((child) => child.type === 'path');
    expect(paths).toHaveLength(10); // 4 rings + 5 spokes + 1 data polygon
    const texts = group.children.filter((child) => child.type === 'text');
    expect(texts).toHaveLength(10); // value + axis label per vertex
    expect(validateDocument(makeDoc(group)).ok).toBe(true);
  });

  it('parses and regenerates scatter and radar data', () => {
    for (const kind of ['scatter', 'radar'] as const) {
      const group = buildChartGroup(kind, { width: 1080, height: 1080 });
      const parsed = parseChartGroup(group);
      expect(parsed?.kind).toBe(kind);
      expect(parsed?.data).toHaveLength(5);
      const next = parsed!.data.map((d) => ({ ...d, value: d.value + 5 }));
      const rebuilt = regenerateChartGroup(group, next);
      expect(rebuilt.id).toBe(group.id);
      const reparsed = parseChartGroup(rebuilt);
      expect(reparsed?.data.map((d) => d.value)).toEqual(next.map((d) => d.value));
    }
  });

  it('encodes QR codes as merged dark-module runs', () => {
    const grid = qrDarkRuns('https://opencanvas.app');
    expect(grid).not.toBeNull();
    expect(grid!.modules).toBeGreaterThanOrEqual(21);
    expect(grid!.modules % 2).toBe(1);
    const covered = grid!.runs.reduce((sum, run) => sum + run.length, 0);
    expect(covered).toBeGreaterThan((grid!.modules * grid!.modules) / 8);
    expect(qrDarkRuns('   ')).toBeNull();
    expect(qrDarkRuns('x'.repeat(700))).toBeNull();
  });

  it('inserts a QR code group that validates against the schema', () => {
    const group = buildQrGroup('https://opencanvas.app', { width: 1080, height: 1080 });
    expect(group.name).toBe('QR code');
    expect(group.children.length).toBeGreaterThan(50);
    expect(group.children.every((child) => child.type === 'rect')).toBe(true);
    expect(validateDocument(makeDoc(group)).ok).toBe(true);
  });

  it('adds a QR code from the elements panel', async () => {
    const doc = createBlankDocument({ id: 'doc_qr', name: 'QR', now: fixedDate });
    const { user } = renderEditor(doc);
    await activateSidebarTab(user, 'Elements');
    await user.type(screen.getByLabelText('QR code content'), 'https://example.com/menu');
    await user.click(screen.getByRole('button', { name: 'Add QR code' }));

    await activateSidebarTab(user, 'Layers');
    const layers = screen.getByRole('tabpanel', { name: 'Layers' });
    expect(within(layers).getByText('QR code')).toBeInTheDocument();
  });
});
