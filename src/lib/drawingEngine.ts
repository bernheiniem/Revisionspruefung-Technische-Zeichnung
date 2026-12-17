import DxfParser, { type IDxf } from 'dxf-parser';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  DiffChangeKind,
  DiffRegion,
  DrawingAsset,
  DrawingFormat,
  DxfMetadata,
  LocalDiffSummary,
} from '../types/domain';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const WORKSPACE_WIDTH = 1400;
export const WORKSPACE_HEIGHT = 1000;

export interface ParsedDrawing {
  file: File;
  format: DrawingFormat;
  canvas: HTMLCanvasElement;
  asset: DrawingAsset;
  dxfData?: IDxf;
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function detectFormat(fileName: string): DrawingFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.dxf')) return 'dxf';
  if (lower.endsWith('.pdf')) return 'pdf';
  return 'image';
}

function expandBounds(b: Bounds, x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x < b.minX) b.minX = x;
  if (y < b.minY) b.minY = y;
  if (x > b.maxX) b.maxX = x;
  if (y > b.maxY) b.maxY = y;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function collectEntityBounds(entity: any, b: Bounds, blocks?: Record<string, any>, offset = { x: 0, y: 0 }): void {
  if (!entity) return;
  const ox = offset.x;
  const oy = offset.y;

  if (Array.isArray(entity.vertices)) {
    for (const v of entity.vertices) {
      if (typeof v?.x === 'number' && typeof v?.y === 'number') {
        expandBounds(b, v.x + ox, v.y + oy);
      }
    }
  }
  if (entity.startPoint) expandBounds(b, entity.startPoint.x + ox, entity.startPoint.y + oy);
  if (entity.endPoint) expandBounds(b, entity.endPoint.x + ox, entity.endPoint.y + oy);
  if (entity.center && typeof entity.radius === 'number') {
    expandBounds(b, entity.center.x + ox - entity.radius, entity.center.y + oy - entity.radius);
    expandBounds(b, entity.center.x + ox + entity.radius, entity.center.y + oy + entity.radius);
  }
  if (entity.position) expandBounds(b, entity.position.x + ox, entity.position.y + oy);
  if (entity.start) expandBounds(b, entity.start.x + ox, entity.start.y + oy);
  if (entity.end) expandBounds(b, entity.end.x + ox, entity.end.y + oy);
  if (Array.isArray(entity.controlPoints)) {
    for (const p of entity.controlPoints) {
      expandBounds(b, p.x + ox, p.y + oy);
    }
  }
  if (entity.type === 'INSERT' && entity.name && blocks && blocks[entity.name]) {
    const pos = entity.position ?? { x: 0, y: 0 };
    for (const sub of blocks[entity.name].entities ?? []) {
      collectEntityBounds(sub, b, blocks, { x: ox + pos.x, y: oy + pos.y });
    }
  }
}

export function extractDxfMetadata(dxf: IDxf): DxfMetadata {
  const layersSet = new Set<string>(Object.keys(dxf.tables?.layer?.layers ?? {}));
  const breakdown: Record<string, number> = {};
  const texts: string[] = [];
  const bounds: Bounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };

  for (const ent of dxf.entities ?? []) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const e = ent as any;
    if (e.layer) layersSet.add(String(e.layer));
    const typeName = String(e.type || 'UNKNOWN');
    breakdown[typeName] = (breakdown[typeName] ?? 0) + 1;

    if ((typeName === 'TEXT' || typeName === 'MTEXT') && typeof e.text === 'string') {
      const cleaned = e.text.replace(/\\[A-Za-z0-9]+;?/g, '').replace(/[{}]/g, '').trim();
      if (cleaned) texts.push(cleaned);
    }
    if (typeName === 'DIMENSION' && typeof e.text === 'string' && e.text.trim()) {
      texts.push(e.text.trim());
    }

    collectEntityBounds(e, bounds, dxf.blocks);
  }

  const validBounds =
    Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX) && bounds.maxX > bounds.minX
      ? bounds
      : null;

  return {
    entityCount: dxf.entities?.length ?? 0,
    layers: Array.from(layersSet).sort(),
    entityBreakdown: breakdown,
    texts: Array.from(new Set(texts)).slice(0, 60),
    bounds: validBounds,
  };
}

export function mergeBounds(a: Bounds | null | undefined, b: Bounds | null | undefined): Bounds {
  if (a && b) {
    return {
      minX: Math.min(a.minX, b.minX),
      minY: Math.min(a.minY, b.minY),
      maxX: Math.max(a.maxX, b.maxX),
      maxY: Math.max(a.maxY, b.maxY),
    };
  }
  return a ?? b ?? { minX: 0, minY: 0, maxX: 100, maxY: 100 };
}

export function renderDxfToCanvas(dxf: IDxf, overrideBounds?: Bounds): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WORKSPACE_WIDTH;
  canvas.height = WORKSPACE_HEIGHT;
  const ctx = canvas.getContext('2d')!;

  // Clean technical drawing paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const meta = extractDxfMetadata(dxf);
  const b = overrideBounds ?? meta.bounds ?? { minX: 0, minY: 0, maxX: 100, maxY: 100 };

  const dx = Math.max(1e-5, b.maxX - b.minX);
  const dy = Math.max(1e-5, b.maxY - b.minY);
  const pad = 70;
  const scale = Math.min((canvas.width - pad * 2) / dx, (canvas.height - pad * 2) / dy);
  const offsetX = (canvas.width - dx * scale) / 2 - b.minX * scale;
  const offsetY = (canvas.height - dy * scale) / 2 + b.maxY * scale;

  const toX = (x: number) => x * scale + offsetX;
  const toY = (y: number) => -y * scale + offsetY;

  ctx.strokeStyle = '#0F172A';
  ctx.fillStyle = '#0F172A';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const drawEntity = (ent: any, ox = 0, oy = 0) => {
    if (!ent) return;
    ctx.save();
    const layerLower = String(ent.layer || '').toLowerCase();
    const isCenter = layerLower.includes('center') || layerLower.includes('mitte') || layerLower.includes('achse');
    const isDim = layerLower.includes('dim') || layerLower.includes('bemas') || ent.type === 'DIMENSION';
    const isHidden = layerLower.includes('hidden') || layerLower.includes('verdeckt');

    if (isCenter) {
      ctx.setLineDash([12, 4, 3, 4]);
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = '#334155';
    } else if (isHidden) {
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#475569';
    } else if (isDim) {
      ctx.setLineDash([]);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = '#1E293B';
    } else {
      ctx.setLineDash([]);
      ctx.lineWidth = 2.1;
      ctx.strokeStyle = '#0F172A';
    }

    switch (ent.type) {
      case 'LINE': {
        const verts = ent.vertices;
        if (verts && verts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(toX(verts[0].x + ox), toY(verts[0].y + oy));
          ctx.lineTo(toX(verts[1].x + ox), toY(verts[1].y + oy));
          ctx.stroke();
        } else if (ent.startPoint && ent.endPoint) {
          ctx.beginPath();
          ctx.moveTo(toX(ent.startPoint.x + ox), toY(ent.startPoint.y + oy));
          ctx.lineTo(toX(ent.endPoint.x + ox), toY(ent.endPoint.y + oy));
          ctx.stroke();
        }
        break;
      }
      case 'LWPOLYLINE':
      case 'POLYLINE': {
        const verts = ent.vertices ?? [];
        if (verts.length > 0) {
          ctx.beginPath();
          ctx.moveTo(toX(verts[0].x + ox), toY(verts[0].y + oy));
          for (let i = 1; i < verts.length; i++) {
            ctx.lineTo(toX(verts[i].x + ox), toY(verts[i].y + oy));
          }
          if (ent.shape || ent.closed) ctx.closePath();
          ctx.stroke();
        }
        break;
      }
      case 'CIRCLE': {
        if (ent.center && typeof ent.radius === 'number') {
          ctx.beginPath();
          ctx.arc(toX(ent.center.x + ox), toY(ent.center.y + oy), ent.radius * scale, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }
      case 'ARC': {
        if (ent.center && typeof ent.radius === 'number') {
          // DXF angles are CCW in degrees in Y-up coordinate space -> Canvas Y-down flips sign
          const startRad = -(ent.endAngle ?? 0);
          const endRad = -(ent.startAngle ?? 0);
          ctx.beginPath();
          ctx.arc(
            toX(ent.center.x + ox),
            toY(ent.center.y + oy),
            ent.radius * scale,
            startRad,
            endRad
          );
          ctx.stroke();
        }
        break;
      }
      case 'ELLIPSE': {
        if (ent.center && ent.majorAxisEndPoint) {
          const rx = Math.hypot(ent.majorAxisEndPoint.x, ent.majorAxisEndPoint.y) * scale;
          const ry = rx * (ent.axisRatio ?? 1);
          const rot = -Math.atan2(ent.majorAxisEndPoint.y, ent.majorAxisEndPoint.x);
          ctx.beginPath();
          ctx.ellipse(toX(ent.center.x + ox), toY(ent.center.y + oy), rx, ry, rot, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }
      case 'SPLINE': {
        const pts = ent.controlPoints ?? ent.fitPoints ?? [];
        if (pts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(toX(pts[0].x + ox), toY(pts[0].y + oy));
          for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(toX(pts[i].x + ox), toY(pts[i].y + oy));
          }
          ctx.stroke();
        }
        break;
      }
      case 'TEXT':
      case 'MTEXT': {
        const pos = ent.startPoint ?? ent.position;
        const rawText = String(ent.text ?? '')
          .replace(/\\[A-Za-z0-9]+;?/g, '')
          .replace(/[{}]/g, '')
          .trim();
        if (pos && rawText) {
          const h = Math.max(11, Math.min(26, (ent.textHeight ?? ent.height ?? 3.5) * scale));
          ctx.font = `500 ${h}px "IBM Plex Mono", monospace`;
          ctx.fillStyle = '#0F172A';
          ctx.fillText(rawText, toX(pos.x + ox), toY(pos.y + oy));
        }
        break;
      }
      case 'DIMENSION': {
        if (ent.anchorPoint && ent.middleOfText) {
          ctx.beginPath();
          ctx.moveTo(toX(ent.anchorPoint.x + ox), toY(ent.anchorPoint.y + oy));
          ctx.lineTo(toX(ent.middleOfText.x + ox), toY(ent.middleOfText.y + oy));
          ctx.stroke();
        }
        if (ent.middleOfText && ent.text) {
          ctx.font = '500 13px "IBM Plex Mono", monospace';
          ctx.fillStyle = '#0F172A';
          ctx.fillText(String(ent.text), toX(ent.middleOfText.x + ox), toY(ent.middleOfText.y + oy));
        }
        break;
      }
      case 'INSERT': {
        if (ent.name && dxf.blocks && dxf.blocks[ent.name]) {
          const pos = ent.position ?? { x: 0, y: 0 };
          for (const sub of dxf.blocks[ent.name].entities ?? []) {
            drawEntity(sub, ox + pos.x, oy + pos.y);
          }
        }
        break;
      }
      default:
        break;
    }
    ctx.restore();
  };

  for (const ent of dxf.entities ?? []) {
    drawEntity(ent);
  }

  return canvas;
}

async function renderPdfToCanvas(
  file: File,
  pageNumber = 1
): Promise<{ canvas: HTMLCanvasElement; pageCount: number }> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const clampedPage = Math.max(1, Math.min(pageNumber, pdf.numPages));
  const page = await pdf.getPage(clampedPage);

  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(
    (WORKSPACE_WIDTH - 40) / baseViewport.width,
    (WORKSPACE_HEIGHT - 40) / baseViewport.height
  );
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = WORKSPACE_WIDTH;
  canvas.height = WORKSPACE_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = Math.round(viewport.width);
  tempCanvas.height = Math.round(viewport.height);
  const tempCtx = tempCanvas.getContext('2d')!;
  tempCtx.fillStyle = '#FFFFFF';
  tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

  await page.render({ canvasContext: tempCtx, viewport, canvas: tempCanvas }).promise;

  const dx = Math.round((WORKSPACE_WIDTH - tempCanvas.width) / 2);
  const dy = Math.round((WORKSPACE_HEIGHT - tempCanvas.height) / 2);
  ctx.drawImage(tempCanvas, dx, dy);

  return { canvas, pageCount: pdf.numPages };
}

async function renderImageToCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Bilddatei "${file.name}" konnte nicht geladen werden.`));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = WORKSPACE_WIDTH;
    canvas.height = WORKSPACE_HEIGHT;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const scale = Math.min((WORKSPACE_WIDTH - 40) / img.width, (WORKSPACE_HEIGHT - 40) / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = (WORKSPACE_WIDTH - drawW) / 2;
    const dy = (WORKSPACE_HEIGHT - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);

    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasToCompactDataUrl(source: HTMLCanvasElement, maxWidth = 1100): string {
  const scale = Math.min(1, maxWidth / source.width);
  const c = document.createElement('canvas');
  c.width = Math.round(source.width * scale);
  c.height = Math.round(source.height * scale);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/png', 0.9);
}

export async function parseDrawingFile(file: File, pdfPage = 1): Promise<ParsedDrawing> {
  const format = detectFormat(file.name);

  if (format === 'dxf') {
    const text = await file.text();
    const parser = new DxfParser();
    const dxf = parser.parseSync(text);
    if (!dxf) {
      throw new Error(`DXF-Datei "${file.name}" enthält keine gültige DXF-Struktur.`);
    }
    const dxfMeta = extractDxfMetadata(dxf);
    const canvas = renderDxfToCanvas(dxf);
    return {
      file,
      format,
      canvas,
      dxfData: dxf,
      asset: {
        fileName: file.name,
        format,
        width: canvas.width,
        height: canvas.height,
        previewDataUrl: canvasToCompactDataUrl(canvas),
        dxfMeta,
      },
    };
  }

  if (format === 'pdf') {
    const { canvas, pageCount } = await renderPdfToCanvas(file, pdfPage);
    return {
      file,
      format,
      canvas,
      asset: {
        fileName: file.name,
        format,
        width: canvas.width,
        height: canvas.height,
        pageCount,
        selectedPage: pdfPage,
        previewDataUrl: canvasToCompactDataUrl(canvas),
      },
    };
  }

  const canvas = await renderImageToCanvas(file);
  return {
    file,
    format,
    canvas,
    asset: {
      fileName: file.name,
      format,
      width: canvas.width,
      height: canvas.height,
      previewDataUrl: canvasToCompactDataUrl(canvas),
    },
  };
}

export interface LocalDiffOptions {
  sensitivity: number; // 1..100 (higher = more sensitive, lower luminance delta needed)
  dilationRadius: number; // 0..6 pixels to thicken diff lines for readability
  offsetX: number; // -50..50 px shift of B relative to A
  offsetY: number; // -50..50 px shift of B relative to A
}

export interface LocalDiffOutput {
  diffCanvas: HTMLCanvasElement;
  diffOverlayDataUrl: string;
  summary: LocalDiffSummary;
}

export function runLocalDrawingDiff(
  parsedA: ParsedDrawing,
  parsedB: ParsedDrawing,
  options: LocalDiffOptions
): LocalDiffOutput {
  // If both are DXFs, re-render on shared coordinate bounds so scale/origin match perfectly!
  let canvasA = parsedA.canvas;
  let canvasB = parsedB.canvas;
  let dxfVectorDiff: LocalDiffSummary['dxfVectorDiff'];

  if (parsedA.dxfData && parsedB.dxfData) {
    const metaA = parsedA.asset.dxfMeta;
    const metaB = parsedB.asset.dxfMeta;
    const sharedBounds = mergeBounds(metaA?.bounds, metaB?.bounds);
    canvasA = renderDxfToCanvas(parsedA.dxfData, sharedBounds);
    canvasB = renderDxfToCanvas(parsedB.dxfData, sharedBounds);

    const layersA = new Set(metaA?.layers ?? []);
    const layersB = new Set(metaB?.layers ?? []);
    const textsA = new Set(metaA?.texts ?? []);
    const textsB = new Set(metaB?.texts ?? []);

    dxfVectorDiff = {
      addedLayers: Array.from(layersB).filter((l) => !layersA.has(l)),
      removedLayers: Array.from(layersA).filter((l) => !layersB.has(l)),
      addedTexts: Array.from(textsB).filter((t) => !textsA.has(t)),
      removedTexts: Array.from(textsA).filter((t) => !textsB.has(t)),
      entityCountDelta: (metaB?.entityCount ?? 0) - (metaA?.entityCount ?? 0),
    };
  }

  const w = WORKSPACE_WIDTH;
  const h = WORKSPACE_HEIGHT;
  const ctxA = canvasA.getContext('2d')!;
  const ctxB = canvasB.getContext('2d')!;

  const dataA = ctxA.getImageData(0, 0, w, h).data;
  const dataB = ctxB.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImage = outCtx.createImageData(w, h);
  const out = outImage.data;

  // Threshold: sensitivity 100 -> delta 12; sensitivity 50 -> delta 45; sensitivity 1 -> delta 120
  const threshold = Math.max(10, Math.round(125 - options.sensitivity * 1.1));
  const inkCutoff = 232; // Below this luminance = drawing ink (not white paper)

  // Classification buffer: 0 = unchanged/paper, 1 = removed (only A), 2 = added (only B), 3 = modified ink
  const diffMask = new Uint8Array(w * h);
  let removedPixels = 0;
  let addedPixels = 0;
  let modifiedPixels = 0;

  const ox = Math.round(options.offsetX);
  const oy = Math.round(options.offsetY);

  for (let y = 0; y < h; y++) {
    const by = y - oy;
    const bRowValid = by >= 0 && by < h;
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      const lumA = 0.299 * dataA[p] + 0.587 * dataA[p + 1] + 0.114 * dataA[p + 2];

      let lumB = 255;
      const bx = x - ox;
      if (bRowValid && bx >= 0 && bx < w) {
        const bp = (by * w + bx) * 4;
        lumB = 0.299 * dataB[bp] + 0.587 * dataB[bp + 1] + 0.114 * dataB[bp + 2];
      }

      const hasInkA = lumA < inkCutoff;
      const hasInkB = lumB < inkCutoff;
      const delta = Math.abs(lumA - lumB);

      if (delta >= threshold && (hasInkA || hasInkB)) {
        if (hasInkA && !hasInkB) {
          diffMask[idx] = 1; // Removed (only in A)
          removedPixels++;
        } else if (!hasInkA && hasInkB) {
          diffMask[idx] = 2; // Added (only in B)
          addedPixels++;
        } else {
          diffMask[idx] = 3; // Both have ink but intensity/hue changed significantly
          modifiedPixels++;
        }
      } else if (hasInkA && hasInkB) {
        // Common unchanged geometry -> muted slate ghost
        const gray = Math.round(145 + lumA * 0.28);
        out[p] = gray;
        out[p + 1] = gray + 4;
        out[p + 2] = Math.min(255, gray + 12);
        out[p + 3] = 255;
      } else {
        // Clean paper white
        out[p] = 255;
        out[p + 1] = 255;
        out[p + 2] = 255;
        out[p + 3] = 255;
      }
    }
  }

  // Optional dilation for crisp visual visibility of thin 1px CAD lines
  const rad = Math.max(0, Math.min(4, Math.round(options.dilationRadius)));
  const paintMask = rad > 0 ? new Uint8Array(diffMask) : diffMask;

  if (rad > 0) {
    for (let y = rad; y < h - rad; y++) {
      for (let x = rad; x < w - rad; x++) {
        const val = diffMask[y * w + x];
        if (val === 0) continue;
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dx = -rad; dx <= rad; dx++) {
            const nIdx = (y + dy) * w + (x + dx);
            if (paintMask[nIdx] === 0) {
              paintMask[nIdx] = val;
            }
          }
        }
      }
    }
  }

  for (let i = 0; i < w * h; i++) {
    const val = paintMask[i];
    if (val === 0) continue;
    const p = i * 4;
    if (val === 1) {
      // Removed (Ref A): Crimson Red #DC2626
      out[p] = 220;
      out[p + 1] = 38;
      out[p + 2] = 38;
      out[p + 3] = 255;
    } else if (val === 2) {
      // Added (Rev B): Engineering Sky Blue #0284C7
      out[p] = 2;
      out[p + 1] = 132;
      out[p + 2] = 199;
      out[p + 3] = 255;
    } else {
      // Modified / Shifted: Amber #D97706
      out[p] = 217;
      out[p + 1] = 119;
      out[p + 2] = 6;
      out[p + 3] = 255;
    }
  }

  outCtx.putImageData(outImage, 0, 0);

  // Spatial Grid Clustering to identify contiguous diff regions (R1, R2, ...)
  const cellSize = 14;
  const cols = Math.ceil(w / cellSize);
  const rows = Math.ceil(h / cellSize);
  const gridRemoved = new Uint32Array(cols * rows);
  const gridAdded = new Uint32Array(cols * rows);
  const gridModified = new Uint32Array(cols * rows);

  for (let y = 0; y < h; y++) {
    const gy = Math.floor(y / cellSize);
    for (let x = 0; x < w; x++) {
      const m = diffMask[y * w + x];
      if (m === 0) continue;
      const gi = gy * cols + Math.floor(x / cellSize);
      if (m === 1) gridRemoved[gi]++;
      else if (m === 2) gridAdded[gi]++;
      else gridModified[gi]++;
    }
  }

  const visited = new Uint8Array(cols * rows);
  const rawRegions: Array<{
    minGx: number;
    maxGx: number;
    minGy: number;
    maxGy: number;
    rem: number;
    add: number;
    mod: number;
  }> = [];

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const start = gy * cols + gx;
      if (visited[start]) continue;
      const total = gridRemoved[start] + gridAdded[start] + gridModified[start];
      if (total < 4) continue;

      const queue = [start];
      visited[start] = 1;
      let minGx = gx,
        maxGx = gx,
        minGy = gy,
        maxGy = gy;
      let rem = 0,
        add = 0,
        mod = 0;

      while (queue.length > 0) {
        const curr = queue.pop()!;
        const cx = curr % cols;
        const cy = Math.floor(curr / cols);
        rem += gridRemoved[curr];
        add += gridAdded[curr];
        mod += gridModified[curr];
        if (cx < minGx) minGx = cx;
        if (cx > maxGx) maxGx = cx;
        if (cy < minGy) minGy = cy;
        if (cy > maxGy) maxGy = cy;

        // 2-cell neighborhood radius so adjacent dashed/broken CAD contours group cleanly
        for (let ny = Math.max(0, cy - 2); ny <= Math.min(rows - 1, cy + 2); ny++) {
          for (let nx = Math.max(0, cx - 2); nx <= Math.min(cols - 1, cx + 2); nx++) {
            const ni = ny * cols + nx;
            if (!visited[ni] && gridRemoved[ni] + gridAdded[ni] + gridModified[ni] >= 2) {
              visited[ni] = 1;
              queue.push(ni);
            }
          }
        }
      }

      if (rem + add + mod >= 25) {
        rawRegions.push({ minGx, maxGx, minGy, maxGy, rem, add, mod });
      }
    }
  }

  rawRegions.sort((a, b) => b.rem + b.add + b.mod - (a.rem + a.add + a.mod));
  const topRegions = rawRegions.slice(0, 14);
  const totalPixels = w * h;

  const regions: DiffRegion[] = topRegions.map((r, i) => {
    const pxX = Math.max(0, r.minGx * cellSize - 6);
    const pxY = Math.max(0, r.minGy * cellSize - 6);
    const pxW = Math.min(w - pxX, (r.maxGx - r.minGx + 1) * cellSize + 12);
    const pxH = Math.min(h - pxY, (r.maxGy - r.minGy + 1) * cellSize + 12);

    const normBox: [number, number, number, number] = [
      Math.round((pxX / w) * 1000),
      Math.round((pxY / h) * 1000),
      Math.round((pxW / w) * 1000),
      Math.round((pxH / h) * 1000),
    ];

    let kind: DiffChangeKind = 'modified';
    if (r.add > r.rem * 1.8 && r.add > r.mod) kind = 'added';
    else if (r.rem > r.add * 1.8 && r.rem > r.mod) kind = 'removed';

    const pxCount = r.rem + r.add + r.mod;
    return {
      id: `R${i + 1}`,
      label:
        kind === 'added'
          ? `Region R${i + 1} (Neu in B)`
          : kind === 'removed'
          ? `Region R${i + 1} (Entfernt aus A)`
          : `Region R${i + 1} (Geändert)`,
      kind,
      bbox: normBox,
      pixelCount: pxCount,
      areaPercent: Number(((pxCount / totalPixels) * 100).toFixed(3)),
    };
  });

  const changedPixels = removedPixels + addedPixels + modifiedPixels;

  return {
    diffCanvas: outCanvas,
    diffOverlayDataUrl: canvasToCompactDataUrl(outCanvas),
    summary: {
      totalPixels,
      changedPixels,
      addedPixels,
      removedPixels,
      modifiedPixels,
      changePercent: Number(((changedPixels / totalPixels) * 100).toFixed(2)),
      sensitivity: options.sensitivity,
      dilationRadius: options.dilationRadius,
      regions,
      dxfVectorDiff,
    },
  };
}

export async function renderAnnotatedDiffForAi(
  diffOverlayDataUrl: string,
  regions: DiffRegion[]
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Diff-Bild konnte nicht geladen werden.'));
    el.src = diffOverlayDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);

  for (const r of regions) {
    const [nx, ny, nw, nh] = r.bbox;
    const x = (nx / 1000) * canvas.width;
    const y = (ny / 1000) * canvas.height;
    const w = (nw / 1000) * canvas.width;
    const h = (nh / 1000) * canvas.height;

    const color = r.kind === 'removed' ? '#DC2626' : r.kind === 'added' ? '#0284C7' : '#D97706';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x, y, w, h);

    ctx.setLineDash([]);
    ctx.fillStyle = color;
    const tagW = 34;
    const tagH = 20;
    const tagY = Math.max(0, y - tagH);
    ctx.fillRect(x, tagY, tagW, tagH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.fillText(r.id, x + 6, tagY + 14);
  }

  return canvas.toDataURL('image/png', 0.9);
}
