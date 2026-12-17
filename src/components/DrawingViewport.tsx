import React, { useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  Maximize2,
  Move,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ClassificationFinding, DiffRegion } from '../types/domain';

export type ViewportMode = 'diff' | 'split' | 'side-by-side' | 'only-a' | 'only-b';

interface DrawingViewportProps {
  drawingAUrl: string;
  drawingBUrl: string;
  diffUrl: string;
  drawingAName: string;
  drawingBName: string;
  regions: DiffRegion[];
  findings: ClassificationFinding[];
  selectedRegionId: string | null;
  selectedFindingId: string | null;
  onSelectRegion?: (regionId: string | null) => void;
  onSelectFinding?: (findingId: string | null) => void;
  drawMode?: boolean;
  onRegionDrawn?: (bbox: [number, number, number, number]) => void;
}

export const DrawingViewport: React.FC<DrawingViewportProps> = ({
  drawingAUrl,
  drawingBUrl,
  diffUrl,
  drawingAName,
  drawingBName,
  regions,
  findings,
  selectedRegionId,
  selectedFindingId,
  onSelectRegion,
  onSelectFinding,
  drawMode = false,
  onRegionDrawn,
}) => {
  const [mode, setMode] = useState<ViewportMode>('diff');
  const [showMarkers, setShowMarkers] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [splitPos, setSplitPos] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [drawStartNorm, setDrawStartNorm] = useState<[number, number] | null>(null);
  const [drawCurrNorm, setDrawCurrNorm] = useState<[number, number] | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const getNormalizedPoint = (clientX: number, clientY: number): [number, number] | null => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = Math.max(0, Math.min(1000, Math.round(((clientX - rect.left) / rect.width) * 1000)));
    const ny = Math.max(0, Math.min(1000, Math.round(((clientY - rect.top) / rect.height) * 1000)));
    return [nx, ny];
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (drawMode) {
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      if (pt) {
        setDrawStartNorm(pt);
        setDrawCurrNorm(pt);
      }
      return;
    }
    setDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (drawMode && drawStartNorm) {
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      if (pt) setDrawCurrNorm(pt);
      return;
    }
    if (!dragging) return;
    setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };

  const handleMouseUp = () => {
    if (drawMode && drawStartNorm && drawCurrNorm) {
      const x = Math.min(drawStartNorm[0], drawCurrNorm[0]);
      const y = Math.min(drawStartNorm[1], drawCurrNorm[1]);
      const w = Math.max(20, Math.abs(drawCurrNorm[0] - drawStartNorm[0]));
      const h = Math.max(20, Math.abs(drawCurrNorm[1] - drawStartNorm[1]));
      setDrawStartNorm(null);
      setDrawCurrNorm(null);
      onRegionDrawn?.([x, y, w, h]);
      return;
    }
    setDragging(false);
  };

  const activeDraftBox =
    drawStartNorm && drawCurrNorm
      ? [
          Math.min(drawStartNorm[0], drawCurrNorm[0]),
          Math.min(drawStartNorm[1], drawCurrNorm[1]),
          Math.abs(drawCurrNorm[0] - drawStartNorm[0]),
          Math.abs(drawCurrNorm[1] - drawStartNorm[1]),
        ]
      : null;

  const renderOverlayBoxes = () => {
    if (!showMarkers && !drawMode) return null;
    return (
      <div className="pointer-events-none absolute inset-0">
        {showMarkers &&
          regions.map((r) => {
            const isSelected = selectedRegionId === r.id;
            const colorClass =
              r.kind === 'removed'
                ? 'border-red-600 bg-red-500/10'
                : r.kind === 'added'
                ? 'border-sky-600 bg-sky-500/10'
                : 'border-amber-600 bg-amber-500/10';
            const tagBg =
              r.kind === 'removed'
                ? 'bg-red-600'
                : r.kind === 'added'
                ? 'bg-sky-600'
                : 'bg-amber-600';

            return (
              <button
                key={r.id}
                type="button"
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSelectRegion?.(isSelected ? null : r.id);
                }}
                style={{
                  left: `${r.bbox[0] / 10}%`,
                  top: `${r.bbox[1] / 10}%`,
                  width: `${r.bbox[2] / 10}%`,
                  height: `${r.bbox[3] / 10}%`,
                }}
                className={`pointer-events-auto absolute border-2 transition-all ${colorClass} ${
                  isSelected ? 'ring-2 ring-white shadow-md z-20' : 'opacity-85 hover:opacity-100 z-10'
                }`}
                title={`${r.label} (${r.areaPercent}%)`}
              >
                <span
                  className={`absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-white rounded-t ${tagBg}`}
                >
                  {r.id}
                </span>
              </button>
            );
          })}

        {showMarkers &&
          findings
            .filter((f) => f.bbox && f.bbox.length === 4 && (f.source === 'manual' || selectedFindingId === f.id))
            .map((f) => {
              const b = f.bbox!;
              const isSelected = selectedFindingId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onSelectFinding?.(f.id);
                  }}
                  style={{
                    left: `${b[0] / 10}%`,
                    top: `${b[1] / 10}%`,
                    width: `${b[2] / 10}%`,
                    height: `${b[3] / 10}%`,
                  }}
                  className={`pointer-events-auto absolute border-2 border-dashed ${
                    isSelected ? 'border-blue-700 bg-blue-600/15 z-30' : 'border-emerald-600 bg-emerald-500/10 z-20'
                  }`}
                  title={f.title}
                >
                  <span className="absolute -bottom-5 left-0 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-white bg-blue-700 rounded-b whitespace-nowrap">
                    {f.source === 'manual' ? 'Manuell' : f.regionRef}
                  </span>
                </button>
              );
            })}

        {activeDraftBox && (
          <div
            style={{
              left: `${activeDraftBox[0] / 10}%`,
              top: `${activeDraftBox[1] / 10}%`,
              width: `${activeDraftBox[2] / 10}%`,
              height: `${activeDraftBox[3] / 10}%`,
            }}
            className="absolute border-2 border-blue-600 bg-blue-500/20 z-40"
          />
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col border border-slate-200 bg-white rounded-lg overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 bg-slate-50">
        <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
          {(
            [
              { id: 'diff', label: 'Diff-Überlagerung' },
              { id: 'split', label: 'Schieberegler' },
              { id: 'side-by-side', label: 'Nebeneinander' },
              { id: 'only-a', label: 'Referenz A' },
              { id: 'only-b', label: 'Revision B' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                mode === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {drawMode && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 px-2 py-1 bg-blue-50 border border-blue-200 rounded">
              <Crosshair className="w-3.5 h-3.5" />
              Bereich auf Zeichnung aufziehen
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowMarkers((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded transition-colors whitespace-nowrap shrink-0 ${
              showMarkers
                ? 'bg-white border-slate-300 text-slate-800'
                : 'bg-slate-100 border-slate-200 text-slate-500'
            }`}
          >
            {showMarkers ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Regionen ({regions.length})
          </button>

          <div className="flex items-center border border-slate-200 bg-white rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              title="Verkleinern"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-mono tabular-nums text-slate-700 border-x border-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
              className="p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              title="Vergrößern"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetView}
              className="p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 border-l border-slate-200"
              title="Ansicht zurücksetzen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Split slider control if split mode */}
      {mode === 'split' && (
        <div className="flex items-center gap-3 px-4 py-2 bg-slate-100 border-b border-slate-200 text-xs text-slate-700">
          <span className="font-medium whitespace-nowrap">A: {drawingAName}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={splitPos}
            onChange={(e) => setSplitPos(Number(e.target.value))}
            className="flex-1 accent-blue-700"
          />
          <span className="font-mono tabular-nums w-10 text-right">{splitPos}%</span>
          <span className="font-medium whitespace-nowrap">B: {drawingBName}</span>
        </div>
      )}

      {/* Main CAD Inspection Canvas Area */}
      <div
        className={`relative cad-grid-bg h-[480px] overflow-hidden select-none flex items-center justify-center ${
          drawMode ? 'cursor-crosshair' : dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setDragging(false);
        }}
      >
        {mode === 'side-by-side' ? (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="grid grid-cols-2 gap-3 p-4 w-full h-full items-center"
          >
            <div className="relative bg-white rounded border border-slate-300 overflow-hidden shadow-sm">
              <div className="px-2 py-1 text-[11px] font-mono bg-slate-100 text-slate-700 border-b border-slate-200 truncate">
                A (Referenz): {drawingAName}
              </div>
              <img
                src={drawingAUrl}
                alt={drawingAName}
                className="w-full h-auto block pointer-events-none"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="relative bg-white rounded border border-slate-300 overflow-hidden shadow-sm">
              <div className="px-2 py-1 text-[11px] font-mono bg-slate-100 text-slate-700 border-b border-slate-200 truncate">
                B (Revision): {drawingBName}
              </div>
              <img
                src={drawingBUrl}
                alt={drawingBName}
                className="w-full h-auto block pointer-events-none"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        ) : (
          <div
            ref={stageRef}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="relative w-[92%] max-w-[720px] aspect-[14/10] bg-white shadow-lg border border-slate-300"
          >
            {mode === 'diff' && (
              <>
                <img
                  src={diffUrl}
                  alt="Farblich markiertes Differenzbild"
                  className="w-full h-full object-contain block pointer-events-none"
                  referrerPolicy="no-referrer"
                />
                {renderOverlayBoxes()}
              </>
            )}

            {mode === 'only-a' && (
              <>
                <img
                  src={drawingAUrl}
                  alt={drawingAName}
                  className="w-full h-full object-contain block pointer-events-none"
                  referrerPolicy="no-referrer"
                />
                {renderOverlayBoxes()}
              </>
            )}

            {mode === 'only-b' && (
              <>
                <img
                  src={drawingBUrl}
                  alt={drawingBName}
                  className="w-full h-full object-contain block pointer-events-none"
                  referrerPolicy="no-referrer"
                />
                {renderOverlayBoxes()}
              </>
            )}

            {mode === 'split' && (
              <div className="relative w-full h-full overflow-hidden">
                <img
                  src={drawingBUrl}
                  alt={drawingBName}
                  className="w-full h-full object-contain block pointer-events-none"
                  referrerPolicy="no-referrer"
                />
                <div
                  style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
                  className="absolute inset-0"
                >
                  <img
                    src={drawingAUrl}
                    alt={drawingAName}
                    className="w-full h-full object-contain block pointer-events-none"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div
                  style={{ left: `${splitPos}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-blue-600 pointer-events-none"
                />
                {renderOverlayBoxes()}
              </div>
            )}
          </div>
        )}

        <div className="pointer-events-none absolute bottom-2.5 right-3 flex items-center gap-1.5 text-[11px] text-slate-300 bg-slate-900/80 px-2.5 py-1 rounded">
          <Move className="w-3 h-3" />
          Ziehen zum Verschieben
        </div>
      </div>

      {/* Color Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2 bg-white border-t border-slate-200 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-red-600 inline-block" />
            Entfernt (nur Referenz A)
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-sky-600 inline-block" />
            Hinzugefügt (nur Revision B)
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-amber-600 inline-block" />
            Geändert / Überlagert
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-slate-400 inline-block" />
            Unveränderte Kontur
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500">
          Lokale Pixel- &amp; Vektoranalyse (auf Gerät)
        </span>
      </div>
    </div>
  );
};
