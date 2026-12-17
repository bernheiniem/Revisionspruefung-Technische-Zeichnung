function buildDxf(entities: string[]): string {
  return [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1009',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '0',
    'LAYER',
    '2',
    'KONTUR',
    '70',
    '0',
    '62',
    '7',
    '6',
    'CONTINUOUS',
    '0',
    'LAYER',
    '2',
    'MITTELLINIE',
    '70',
    '0',
    '62',
    '1',
    '6',
    'CENTER',
    '0',
    'LAYER',
    '2',
    'BEMASSUNG',
    '70',
    '0',
    '62',
    '3',
    '6',
    'CONTINUOUS',
    '0',
    'ENDTAB',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    ...entities,
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ].join('\n');
}

function dxfLine(layer: string, x1: number, y1: number, x2: number, y2: number): string {
  return ['0', 'LINE', '8', layer, '10', String(x1), '20', String(y1), '11', String(x2), '21', String(y2)].join('\n');
}

function dxfCircle(layer: string, cx: number, cy: number, r: number): string {
  return ['0', 'CIRCLE', '8', layer, '10', String(cx), '20', String(cy), '40', String(r)].join('\n');
}

function dxfText(layer: string, x: number, y: number, h: number, text: string): string {
  return ['0', 'TEXT', '8', layer, '10', String(x), '20', String(y), '40', String(h), '1', text].join('\n');
}

export function createSampleDxfPair(): { fileA: File; fileB: File } {
  // Base flange plate 200 x 140 mm
  const commonOutline = [
    dxfLine('KONTUR', 0, 0, 200, 0),
    dxfLine('KONTUR', 200, 0, 200, 140),
    dxfLine('KONTUR', 200, 140, 0, 140),
    dxfLine('KONTUR', 0, 140, 0, 0),
    // Centerlines
    dxfLine('MITTELLINIE', -10, 70, 210, 70),
    dxfLine('MITTELLINIE', 100, -10, 100, 150),
    // 3 common mounting holes
    dxfCircle('KONTUR', 25, 25, 7),
    dxfCircle('KONTUR', 175, 25, 7),
    dxfCircle('KONTUR', 25, 115, 7),
    // Title block & general notes
    dxfLine('BEMASSUNG', 0, -28, 200, -28),
    dxfLine('BEMASSUNG', 0, 0, 0, -28),
    dxfLine('BEMASSUNG', 200, 0, 200, -28),
    dxfText('BEMASSUNG', 6, -12, 4, 'TEIL: FLANSCHPLATTE FP-402  |  DIN ISO 2768-mK'),
    dxfText('BEMASSUNG', 75, 146, 4.5, '200.0 +-0.2'),
  ];

  const entitiesA = [
    ...commonOutline,
    // Center bore D=40 H7
    dxfCircle('KONTUR', 100, 70, 20),
    dxfText('BEMASSUNG', 124, 86, 4, 'D40 H7'),
    // 4th corner hole at (175, 115) r=7
    dxfCircle('KONTUR', 175, 115, 7),
    // Rectangular pocket left
    dxfLine('KONTUR', 45, 50, 70, 50),
    dxfLine('KONTUR', 70, 50, 70, 90),
    dxfLine('KONTUR', 70, 90, 45, 90),
    dxfLine('KONTUR', 45, 90, 45, 50),
    dxfText('BEMASSUNG', 6, -22, 3.8, 'REV A  |  STAND: 2026-09  |  STAHL 1.0570'),
  ];

  const entitiesB = [
    ...commonOutline,
    // Modified center bore enlarged to D=48 H7!
    dxfCircle('KONTUR', 100, 70, 24),
    dxfText('BEMASSUNG', 127, 88, 4, 'D48 H7 (+0.025/0)'),
    // 4th corner hole shifted inward from (175,115) to (165,115) & enlarged to r=9
    dxfCircle('KONTUR', 165, 115, 9),
    dxfText('BEMASSUNG', 148, 130, 3.5, '4x D18 / POS 0.1 A'),
    // Pocket removed & replaced by two alignment dowel bores + slot
    dxfCircle('KONTUR', 55, 70, 6),
    dxfCircle('KONTUR', 145, 70, 6),
    // Added corner chamfer top-right
    dxfLine('KONTUR', 182, 140, 200, 122),
    dxfText('BEMASSUNG', 6, -22, 3.8, 'REV B  |  STAND: 2026-12  |  STAHL 1.0570'),
  ];

  const fileA = new File([buildDxf(entitiesA)], 'FP-402_Flanschplatte_RevA.dxf', {
    type: 'application/dxf',
  });
  const fileB = new File([buildDxf(entitiesB)], 'FP-402_Flanschplatte_RevB.dxf', {
    type: 'application/dxf',
  });

  return { fileA, fileB };
}
