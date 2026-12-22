// Axonometric camera: slightly to the left of the printer, looking down on it.
const YAW = (13 * Math.PI) / 180;
const PITCH = (43 * Math.PI) / 180;
export const SCALE = 21;

// Screen vectors of one unit along each axis (x: right, y: away, z: up).
export const X = [SCALE * Math.cos(YAW), -SCALE * Math.sin(YAW) * Math.sin(PITCH)];
export const Y = [-SCALE * Math.sin(YAW), -SCALE * Math.cos(YAW) * Math.sin(PITCH)];
export const Z = [0, -SCALE * Math.cos(PITCH)];

export const project = (x, y, z) => [
  x * X[0] + y * Y[0] + z * Z[0],
  x * X[1] + y * Y[1] + z * Z[1],
];

/** Drops insignificant digits: this is most of the file size. */
export const num = (value, digits = 1) => String(+value.toFixed(digits)).replace(/^(-?)0\./, '$1.');

export const polygon = (points) => `M${points.map((p) => p.map((v) => num(v)).join(' ')).join('L')}z`;

/** A plane spanned by two screen vectors, as an SVG matrix plus the way back into it. */
export function plane(e1, e2) {
  const determinant = e1[0] * e2[1] - e1[1] * e2[0];
  return {
    matrix: `matrix(${[...e1, ...e2].map((v) => num(v, 4)).join()},0,0)`,
    local: ([sx, sy]) => [
      (sx * e2[1] - sy * e2[0]) / determinant,
      (sy * e1[0] - sx * e1[1]) / determinant,
    ],
  };
}

/** Convex outline of a set of screen points, used for round parts. */
export function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const chain = [];
    for (const p of list) {
      while (chain.length > 1) {
        const [a, b] = chain.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        chain.pop();
      }
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
