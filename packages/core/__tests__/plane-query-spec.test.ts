import { describe, expect, it } from 'vitest';
import {
  definePlane,
  fromHex,
  parse,
  type PlaneDefinition,
  type PlaneQuery,
  type PlaneQueryResult,
} from '../src/index.js';
import { runPlaneQueries } from '../src/plane/index.js';
import {
  createPlaneComputeScheduler,
  packPlaneQueryResults,
  unpackPlaneQueryResults,
  type PlaneComputeRequest,
} from '../src/compute/index.js';
import {
  getPlaneQuerySpec,
  PLANE_QUERY_KINDS,
  PLANE_QUERY_SPECS,
} from '../src/plane/query-specs/index.js';
import { displayP3, srgb } from '../src/index.js';

const ALL_KINDS = [
  'gamutBoundary',
  'gamutRegion',
  'contrastBoundary',
  'contrastRegion',
  'chromaBand',
  'fallbackPoint',
  'contrastPoint',
  'gradient',
] as const;

const DESCRIPTOR_NUMBER_KEYS = new Set(['hue', 'contrast', 'distance']);

/**
 * Rounds every float32-packed geometry value, leaving descriptor fields.
 * A `contrastPoint` result decodes from its float64 descriptor, unrounded.
 */
function float32Geometry<T>(value: T, key?: string): T {
  // The gamut descriptor travels as is, not through the Float32 buffers.
  if (key === 'gamut') return value;
  if (
    value &&
    typeof value === 'object' &&
    (value as { kind?: unknown }).kind === 'contrastPoint'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    return (
      key && DESCRIPTOR_NUMBER_KEYS.has(key) ? value : Math.fround(value)
    ) as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => float32Geometry(entry)) as T;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([entryKey, entry]) => [
        entryKey,
        float32Geometry(entry, entryKey),
      ]),
    ) as T;
  }
  return value;
}

function queriesForEveryKind(hue: number): PlaneQuery[] {
  return [
    { kind: 'gamutBoundary', gamut: displayP3, hue, steps: 24 },
    { kind: 'gamutRegion', gamut: srgb },
    {
      kind: 'contrastBoundary',
      reference: parse('#ffffff'),
      hue,
      threshold: 4.5,
    },
    {
      kind: 'contrastRegion',
      reference: parse('#111827'),
      hue,
      metric: 'apca',
    },
    { kind: 'chromaBand', hue, requestedChroma: 0.12, steps: 16 },
    {
      kind: 'fallbackPoint',
      color: { l: 0.72, c: 0.38, h: hue, alpha: 1 },
      gamut: displayP3,
    },
    {
      kind: 'contrastPoint',
      point: { x: 0.5, y: 0.5 },
      reference: parse('#ffffff'),
      threshold: 7,
      gamut: srgb,
    },
    {
      kind: 'gradient',
      from: parse('#2563eb'),
      to: parse('#ef4444'),
      steps: 9,
    },
  ];
}

const ROUND_TRIP_PLANES: Array<[string, PlaneDefinition]> = [
  [
    'oklch l/c',
    {
      model: 'oklch',
      x: { channel: 'l', range: [0, 1] },
      y: { channel: 'c', range: [0, 0.4] },
      fixed: { h: 250 },
    },
  ],
  [
    'rgb r/g',
    {
      model: 'rgb',
      x: { channel: 'r' },
      y: { channel: 'g' },
      fixed: { b: 180 },
    },
  ],
  ['hsl h/s', { model: 'hsl', x: { channel: 'h' }, y: { channel: 's' } }],
];

describe('plane query spec registry', () => {
  it('registers every query kind under its own key', () => {
    expect([...PLANE_QUERY_KINDS].sort()).toEqual([...ALL_KINDS].sort());
    for (const kind of ALL_KINDS) {
      expect(PLANE_QUERY_SPECS[kind].kind).toBe(kind);
      expect(getPlaneQuerySpec(kind)).toBe(PLANE_QUERY_SPECS[kind]);
    }
  });

  it('rejects unknown kinds', () => {
    expect(() =>
      getPlaneQuerySpec('mystery' as unknown as (typeof ALL_KINDS)[number]),
    ).toThrow(/Unsupported plane query kind: mystery/);
  });

  describe.each(ROUND_TRIP_PLANES)('pack/unpack on %s', (_name, plane) => {
    const resolvedPlane = definePlane(plane as PlaneDefinition<'oklch'>);
    const results = runPlaneQueries(resolvedPlane, queriesForEveryKind(30));

    it.each(ALL_KINDS)('round-trips %s', (kind) => {
      const result = results.find(
        (entry): entry is PlaneQueryResult => entry.kind === kind,
      );
      expect(result).toBeDefined();
      const [unpacked] = unpackPlaneQueryResults(
        packPlaneQueryResults([result!]),
      );
      expect(unpacked).toEqual(float32Geometry(result));
    });

    it('round-trips every kind in one batch', () => {
      const unpacked = unpackPlaneQueryResults(packPlaneQueryResults(results));
      expect(unpacked).toEqual(float32Geometry(results));
    });
  });
});

/**
 * Golden scheduler bucket keys and budgets captured from the pre-registry
 * scheduler (main @ d992bc1) so the registry refactor keeps telemetry
 * buckets stable. Contrast keys no longer carry a sampling mode since the
 * legacy contrast-region engine was removed.
 */
function goldenCases(): Array<{
  name: string;
  request: PlaneComputeRequest;
  budget: number;
  bucketKey: string;
}> {
  const reference = fromHex('#ffffff');
  const dark = fromHex('#1a1a2e');
  const red = fromHex('#ff0000');
  const blue = fromHex('#0000ff');
  const lc: PlaneDefinition = {
    model: 'oklch',
    x: { channel: 'l', range: [0, 1] },
    y: { channel: 'c', range: [0, 0.4] },
    fixed: { h: 250 },
  };
  return [
    {
      name: 'gamut boundary',
      request: {
        plane: lc,
        queries: [{ kind: 'gamutBoundary', gamut: displayP3, steps: 64 }],
      },
      budget: 64,
      bucketKey:
        'gamutBoundary|gamutRegion:none|contrast:none|priority:idle|quality:medium|profile:balanced|budget:xs',
    },
    {
      name: 'gamut region default scope',
      request: { plane: lc, queries: [{ kind: 'gamutRegion', gamut: srgb }] },
      budget: 4096,
      bucketKey:
        'gamutRegion|gamutRegion:srgb:viewport:oklch:l/c|contrast:none|priority:idle|quality:medium|profile:balanced|budget:lg',
    },
    {
      name: 'rgb full gamut region',
      request: {
        plane: { model: 'rgb', x: { channel: 'r' }, y: { channel: 'g' } },
        queries: [{ kind: 'gamutRegion', gamut: displayP3, scope: 'full' }],
      },
      budget: 6144,
      bucketKey:
        'gamutRegion|gamutRegion:display-p3:full:rgb:r/g|contrast:none|priority:idle|quality:medium|profile:balanced|budget:xl',
    },
    {
      name: 'contrast region wcag',
      request: {
        plane: lc,
        queries: [{ kind: 'contrastRegion', reference, metric: 'wcag' }],
      },
      budget: 128,
      bucketKey:
        'contrastRegion|gamutRegion:none|contrast:wcag|priority:idle|quality:medium|profile:balanced|budget:sm',
    },
    {
      name: 'contrast boundary shallow apca',
      request: {
        plane: lc,
        queries: [
          {
            kind: 'contrastBoundary',
            reference: dark,
            metric: 'apca',
            apcaPolarity: 'positive',
            maxDepth: 4,
          },
        ],
      },
      budget: 160,
      bucketKey:
        'contrastBoundary|gamutRegion:none|contrast:apca:positive:sample-text|priority:idle|quality:medium|profile:balanced|budget:sm',
    },
    {
      name: 'contrast region coarse drag',
      request: {
        plane: lc,
        priority: 'drag',
        quality: 'high',
        performanceProfile: 'performance',
        queries: [
          {
            kind: 'contrastRegion',
            reference,
            initialSamples: 8,
            maxDepth: 3,
          },
        ],
      },
      budget: 80,
      bucketKey:
        'contrastRegion|gamutRegion:none|contrast:wcag|priority:drag|quality:high|profile:performance|budget:sm',
    },
    {
      name: 'mixed light queries',
      request: {
        plane: lc,
        queries: [
          { kind: 'chromaBand', requestedChroma: 0.1, steps: 24 },
          { kind: 'fallbackPoint', color: red, gamut: srgb },
          { kind: 'gradient', from: red, to: blue, steps: 8 },
        ],
      },
      budget: 33,
      bucketKey:
        'chromaBand+fallbackPoint+gradient|gamutRegion:none|contrast:none|priority:idle|quality:medium|profile:balanced|budget:xs',
    },
    {
      name: 'hsl region plus apca contrast',
      request: {
        plane: { model: 'hsl', x: { channel: 'h' }, y: { channel: 's' } },
        queries: [
          { kind: 'gamutRegion' },
          {
            kind: 'contrastRegion',
            reference,
            metric: 'apca',
            apcaRole: 'sample-background',
            errorTolerance: 0.0005,
            maxDepth: 9,
          },
        ],
      },
      budget: 4326,
      bucketKey:
        'contrastRegion+gamutRegion|gamutRegion:srgb:viewport:hsl:h/s|contrast:apca:absolute:sample-background|priority:idle|quality:medium|profile:balanced|budget:xl',
    },
  ];
}

describe('scheduler golden telemetry keys', () => {
  it.each(goldenCases().map((entry) => [entry.name, entry] as const))(
    '%s',
    (_name, entry) => {
      const budget = entry.request.queries.reduce(
        (total, query) => total + getPlaneQuerySpec(query.kind).budget(query),
        0,
      );
      expect(Math.max(1, budget)).toBe(entry.budget);

      const scheduler = createPlaneComputeScheduler();
      const response = scheduler.run(entry.request);
      expect(response.schedule?.bucketKey).toBe(entry.bucketKey);
    },
  );
});

describe('scheduler budgets follow the traced work', () => {
  const plane = definePlane({ fixed: { h: 250 } });
  const red = fromHex('#ff0000');
  const blue = fromHex('#0000ff');

  function pointCount(query: PlaneQuery): number {
    const [result] = runPlaneQueries(plane, [query]);
    return 'points' in result ? result.points.length : 0;
  }

  it('uses each solver default when steps is omitted', () => {
    const cases: PlaneQuery[] = [
      { kind: 'gamutBoundary' },
      { kind: 'chromaBand', requestedChroma: 0.1 },
      { kind: 'gradient', from: red, to: blue },
    ];
    for (const query of cases) {
      const budget = getPlaneQuerySpec(query.kind).budget(query);
      // Uniform paths have steps + 1 points; a gradient has `steps`.
      expect(Math.abs(budget - pointCount(query))).toBeLessThanOrEqual(1);
    }
    expect(
      getPlaneQuerySpec('gamutBoundary').budget({ kind: 'gamutBoundary' }),
    ).toBe(100);
    expect(getPlaneQuerySpec('chromaBand').budget({ kind: 'chromaBand' })).toBe(
      12,
    );
    expect(
      getPlaneQuerySpec('gradient').budget({
        kind: 'gradient',
        from: red,
        to: blue,
      }),
    ).toBe(16);
    expect(
      getPlaneQuerySpec('gradient').budget({
        kind: 'gradient',
        from: red,
        to: blue,
        steps: 1,
      }),
    ).toBe(2);
  });

  it.each([2.5, -0.5, Number.NaN, Infinity, -Infinity])(
    'rejects invalid gradient budget steps %s before clamping',
    (steps) => {
      expect(() =>
        getPlaneQuerySpec('gradient').budget({
          kind: 'gradient',
          from: red,
          to: blue,
          steps,
        }),
      ).toThrow(RangeError);
    },
  );

  it('estimates adaptive sampling as probe searches instead of steps', () => {
    for (const adaptiveTolerance of [undefined, 0.004, 0.00025, 0.0000625]) {
      for (const kind of ['gamutBoundary', 'chromaBand'] as const) {
        const query = {
          kind,
          samplingMode: 'adaptive',
          adaptiveTolerance,
          steps: 500,
        } as PlaneQuery;
        const budget = getPlaneQuerySpec(kind).budget(query);
        const points = pointCount(query);
        expect(budget).toBeLessThan(500);
        // Three probe searches per visited segment: work outgrows points.
        expect(budget).toBeGreaterThan(points * 3);
        expect(budget).toBeLessThan(points * 7);
      }
    }
    // A shallow depth caps the estimate even at a tiny tolerance: 11
    // anchors plus three probes on each of the 10 depth-0 segments.
    expect(
      getPlaneQuerySpec('gamutBoundary').budget({
        kind: 'gamutBoundary',
        samplingMode: 'adaptive',
        adaptiveTolerance: 1e-9,
        adaptiveMaxDepth: 1,
      }),
    ).toBe(41);
  });

  it('buckets adaptive queries by their search work', () => {
    const lc: PlaneDefinition = {
      model: 'oklch',
      x: { channel: 'l', range: [0, 1] },
      y: { channel: 'c', range: [0, 0.4] },
      fixed: { h: 250 },
    };
    const cases: Array<{ query: PlaneQuery; budget: number; bucket: string }> =
      [
        {
          query: { kind: 'gamutBoundary', samplingMode: 'adaptive' },
          budget: 77,
          bucket: 'sm',
        },
        {
          query: {
            kind: 'chromaBand',
            requestedChroma: 0.1,
            samplingMode: 'adaptive',
          },
          budget: 77,
          bucket: 'sm',
        },
        {
          query: {
            kind: 'gamutBoundary',
            samplingMode: 'adaptive',
            adaptiveTolerance: 0.0000625,
          },
          budget: 329,
          bucket: 'md',
        },
        {
          query: {
            kind: 'chromaBand',
            requestedChroma: 0.1,
            samplingMode: 'adaptive',
            adaptiveTolerance: 0.0000625,
          },
          budget: 329,
          bucket: 'md',
        },
      ];
    for (const { query, budget, bucket } of cases) {
      expect(getPlaneQuerySpec(query.kind).budget(query)).toBe(budget);
      const response = createPlaneComputeScheduler().run({
        plane: lc,
        queries: [query],
      });
      expect(response.schedule?.bucketKey).toBe(
        `${query.kind}|gamutRegion:none|contrast:none|priority:idle|quality:medium|profile:balanced|budget:${bucket}`,
      );
    }
  });
});

describe('achromatic NaN hue inputs', () => {
  const gray = { l: 0.5, c: 0, h: Number.NaN, alpha: 1 };
  const red = { l: 0.6, c: 0.2, h: 30, alpha: 1 };

  it.each(ROUND_TRIP_PLANES)(
    'packs fallbackPoint and gradient results on %s',
    (_name, plane) => {
      const results = runPlaneQueries(plane, [
        { kind: 'fallbackPoint', color: gray, gamut: srgb },
        {
          kind: 'fallbackPoint',
          color: { ...red, h: Number.NaN },
          gamut: displayP3,
        },
        { kind: 'gradient', from: gray, to: red, steps: 5 },
        { kind: 'gradient', from: red, to: gray, steps: 5 },
      ]);
      const [fallback, , gradient, reversed] = results;
      if (fallback.kind !== 'fallbackPoint') throw new Error('kind');
      expect(fallback.point.color.h).toBe(0);
      if (gradient.kind !== 'gradient' || reversed.kind !== 'gradient') {
        throw new Error('kind');
      }
      // The achromatic end adopts the chromatic end's hue, as before.
      expect(gradient.points[0].color.h).toBeCloseTo(30, 10);
      expect(gradient.points[2].color.h).toBeCloseTo(30, 10);
      expect(reversed.points[2].color.h).toBeCloseTo(30, 10);

      const unpacked = unpackPlaneQueryResults(packPlaneQueryResults(results));
      expect(unpacked).toEqual(float32Geometry(results));
    },
  );
});
