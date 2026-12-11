import {
  getIllustrationSpec,
  type IllustrationKind,
  type IllustrationPrimitive,
} from './illustrations';

function renderPrimitive(primitive: IllustrationPrimitive, index: number) {
  if (primitive.type === 'rect') {
    return (
      <rect
        key={index}
        x={primitive.x}
        y={primitive.y}
        width={primitive.w}
        height={primitive.h}
        rx={primitive.r}
        fill={primitive.fill}
        stroke={primitive.stroke}
        strokeWidth={primitive.sw}
      />
    );
  }
  if (primitive.type === 'ellipse') {
    return (
      <ellipse
        key={index}
        cx={primitive.cx}
        cy={primitive.cy}
        rx={primitive.rx}
        ry={primitive.ry}
        fill={primitive.fill}
        stroke={primitive.stroke}
        strokeWidth={primitive.sw}
      />
    );
  }
  const points = primitive.points.map(([x, y]) => `${x},${y}`).join(' ');
  const isLine = !primitive.closed;
  return (
    <polygon
      key={index}
      points={points}
      fill={isLine ? 'none' : primitive.fill}
      stroke={primitive.stroke ?? (isLine ? primitive.fill : undefined)}
      strokeWidth={primitive.sw}
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  );
}

/**
 * The panel tile for an illustration: the same spec the canvas builds from, drawn as inline SVG.
 * The preview, the inserted group and the exported file share one geometry source, so a tile can
 * never promise artwork the canvas does not draw.
 */
export function IllustrationPreview({
  kind,
  className,
}: {
  kind: IllustrationKind;
  className?: string;
}) {
  const spec = getIllustrationSpec(kind);
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
      {spec.primitives.map(renderPrimitive)}
    </svg>
  );
}
