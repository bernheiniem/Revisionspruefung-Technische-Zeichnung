import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Crosshair,
  Download,
  FileCode2,
  FileDown,
  FilePlus2,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Sliders,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  AgentConfig,
  ClassificationFinding,
  CustomModelConfig,
  DomainEvent,
  InspectionReport,
  ReviewStatus,
  SkillDefinition,
} from '../types/domain';
import {
  ParsedDrawing,
  parseDrawingFile,
  renderAnnotatedDiffForAi,
  runLocalDrawingDiff,
} from '../lib/drawingEngine';
import { createSampleDxfPair } from '../lib/sampleDrawings';
import { createEntityId, getCustomModelApiKey } from '../lib/eventStore';
import {
  exportLocalDiffJson,
  exportLocalDiffPng,
  exportReportAsJson,
  exportReportAsPdf,
} from '../lib/exportReports';
import { DrawingViewport } from './DrawingViewport';
import { ManualFindingModal } from './ManualFindingModal';

interface InspectionWorkspaceProps {
  activeReport: InspectionReport | null;
  customModels: CustomModelConfig[];
  agents: AgentConfig[];
  skills: SkillDefinition[];
  onCreateComparison: (payload: {
    reportId: string;
    title: string;
    projectCode: string;
    drawingA: InspectionReport['drawingA'];
    drawingB: InspectionReport['drawingB'];
    diffOverlayDataUrl: string;
    localDiff: InspectionReport['localDiff'];
  }) => void;
  onCompleteAiClassification: (
    reportId: string,
    payload: {
      agentSnapshot: InspectionReport['agentSnapshot'];
      skillsSnapshot: InspectionReport['skillsSnapshot'];
      aiSummary: string;
      overallRisk: 'low' | 'medium' | 'high' | 'critical';
      checkedStandards: string[];
      findings: ClassificationFinding[];
    }
  ) => void;
  onAddManualFinding: (reportId: string, finding: ClassificationFinding) => void;
  onReviewFinding: (
    reportId: string,
    findingId: string,
    reviewStatus: ReviewStatus,
    reviewerNote?: string
  ) => void;
  onClearActiveReport: () => void;
  onPreviewJson: (report: InspectionReport) => void;
  onNavigateTab: (tab: 'agents' | 'reports' | 'events') => void;
  events: DomainEvent[];
}

export const InspectionWorkspace: React.FC<InspectionWorkspaceProps> = ({
  activeReport,
  customModels,
  agents,
  skills,
  onCreateComparison,
  onCompleteAiClassification,
  onAddManualFinding,
  onReviewFinding,
  onClearActiveReport,
  onPreviewJson,
  onNavigateTab,
}) => {
  // Step 1: Local File Inputs
  const [parsedA, setParsedA] = useState<ParsedDrawing | null>(null);
  const [parsedB, setParsedB] = useState<ParsedDrawing | null>(null);
  const [parsingA, setParsingA] = useState(false);
  const [parsingB, setParsingB] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [title, setTitle] = useState('Zeichnungsvergleich');
  const [projectCode, setProjectCode] = useState('PRJ-2026-01');

  // Step 2: Local Diff Parameters
  const [sensitivity, setSensitivity] = useState(55);
  const [dilationRadius, setDilationRadius] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [localBusy, setLocalBusy] = useState(false);

  // Step 3: AI Agent + Skills
  const [selectedAgentId, setSelectedAgentId] = useState<string>(agents[0]?.id ?? '');
  const [selectedModelRef, setSelectedModelRef] = useState<string>(
    agents[0]?.model ?? 'gemini-4-hydrogen'
  );
  const [customSystemPrompt, setCustomSystemPrompt] = useState<string>(agents[0]?.systemPrompt ?? '');
  const [assignedSkillIds, setAssignedSkillIds] = useState<string[]>(() =>
    skills.filter((s) => s.active).map((s) => s.id)
  );
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Step 4: Review & Manual Findings
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [findingFilter, setFindingFilter] = useState<'all' | ReviewStatus>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [drawMode, setDrawMode] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [drawnBbox, setDrawnBbox] = useState<[number, number, number, number] | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const inputARef = useRef<HTMLInputElement>(null);
  const inputBRef = useRef<HTMLInputElement>(null);

  // Sync selected agent prompt when agent list or selection changes
  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) ?? agents[0],
    [agents, selectedAgentId]
  );

  useEffect(() => {
    if (selectedAgent) {
      setSelectedAgentId(selectedAgent.id);
      setSelectedModelRef(selectedAgent.model);
      setCustomSystemPrompt(selectedAgent.systemPrompt);
    }
  }, [selectedAgent?.id]);

  // Keep assigned skills synchronized if new skills were added
  useEffect(() => {
    setAssignedSkillIds((prev) => {
      const valid = prev.filter((id) => skills.some((s) => s.id === id));
      if (valid.length === 0) {
        return skills.filter((s) => s.active).map((s) => s.id);
      }
      return valid;
    });
  }, [skills]);

  const handleFileSelected = async (side: 'A' | 'B', file: File, page = 1) => {
    setParseError(null);
    if (side === 'A') setParsingA(true);
    else setParsingB(true);

    try {
      const parsed = await parseDrawingFile(file, page);
      if (side === 'A') {
        setParsedA(parsed);
        if (title === 'Zeichnungsvergleich') {
          setTitle(`Vergleich: ${file.name.replace(/\.[^.]+$/, '')}`);
        }
      } else {
        setParsedB(parsed);
      }
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : `Fehler beim Laden von Zeichnung ${side}.`
      );
    } finally {
      if (side === 'A') setParsingA(false);
      else setParsingB(false);
    }
  };

  const handleLoadSampleDxf = async () => {
    setParseError(null);
    const { fileA, fileB } = createSampleDxfPair();
    setTitle('Flanschplatte FP-402 (Rev. A -> Rev. B)');
    setProjectCode('FP-402-CAD');
    await Promise.all([handleFileSelected('A', fileA), handleFileSelected('B', fileB)]);
  };

  const handleRunLocalAnalysis = () => {
    if (!parsedA || !parsedB) return;
    setLocalBusy(true);
    setParseError(null);
    setAiError(null);

    try {
      const result = runLocalDrawingDiff(parsedA, parsedB, {
        sensitivity,
        dilationRadius,
        offsetX,
        offsetY,
      });

      const reportId = activeReport?.id ?? createEntityId('rep');
      onCreateComparison({
        reportId,
        title: title.trim() || `${parsedA.asset.fileName} vs. ${parsedB.asset.fileName}`,
        projectCode: projectCode.trim() || 'Standard',
        drawingA: parsedA.asset,
        drawingB: parsedB.asset,
        diffOverlayDataUrl: result.diffOverlayDataUrl,
        localDiff: result.summary,
      });
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Lokale Bildanalyse fehlgeschlagen.');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleRunAiInspection = async () => {
    if (!activeReport || !selectedAgent) return;
    setAiBusy(true);
    setAiError(null);

    try {
      const chosenSkills = skills.filter((s) => assignedSkillIds.includes(s.id));
      const annotatedDiffBase64 = await renderAnnotatedDiffForAi(
        activeReport.diffOverlayDataUrl,
        activeReport.localDiff.regions
      );

      let customModelPayload:
        | { provider: string; baseUrl: string; modelName: string; apiKey: string }
        | undefined;
      let modelDisplayName = selectedModelRef;

      if (selectedModelRef.startsWith('custom:')) {
        const cid = selectedModelRef.slice('custom:'.length);
        const foundModel = customModels.find((m) => m.id === cid);
        if (!foundModel) {
          throw new Error(
            'Das ausgewählte benutzerdefinierte KI-Modell wurde nicht gefunden. Bitte wählen Sie ein anderes Modell.'
          );
        }
        customModelPayload = {
          provider: foundModel.provider,
          baseUrl: foundModel.baseUrl,
          modelName: foundModel.modelName,
          apiKey: getCustomModelApiKey(foundModel.id),
        };
        modelDisplayName = `${foundModel.name} (${foundModel.modelName})`;
      }

      const response = await fetch('/api/inspect-drawing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeReport.title,
          drawingAName: activeReport.drawingA.fileName,
          drawingBName: activeReport.drawingB.fileName,
          drawingABase64: activeReport.drawingA.previewDataUrl,
          drawingBBase64: activeReport.drawingB.previewDataUrl,
          diffOverlayBase64: annotatedDiffBase64,
          model: selectedModelRef,
          customModel: customModelPayload,
          systemPrompt: customSystemPrompt.trim() || selectedAgent.systemPrompt,
          skills: chosenSkills.map((s) => ({
            id: s.id,
            name: s.name,
            category: s.category,
            applicableDocuments: s.applicableDocuments,
            instructions: s.instructions,
            checklist: s.checklist,
          })),
          localDiffSummary: {
            changePercent: activeReport.localDiff.changePercent,
            addedPixels: activeReport.localDiff.addedPixels,
            removedPixels: activeReport.localDiff.removedPixels,
            modifiedPixels: activeReport.localDiff.modifiedPixels,
            regions: activeReport.localDiff.regions,
            dxfVectorDiff: activeReport.localDiff.dxfVectorDiff,
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Serverfehler (${response.status})`);
      }

      const rawFindings = Array.isArray(data.findings) ? data.findings : [];
      const mappedFindings: ClassificationFinding[] = rawFindings.map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (f: any) => {
          const matchedRegion = activeReport.localDiff.regions.find(
            (r) => r.id.toLowerCase() === String(f.regionRef || '').toLowerCase()
          );
          const validBox =
            Array.isArray(f.bbox) && f.bbox.length === 4
              ? (f.bbox.map((n: unknown) => Math.max(0, Math.min(1000, Number(n) || 0))) as [
                  number,
                  number,
                  number,
                  number,
                ])
              : matchedRegion?.bbox;

          return {
            id: createEntityId('fnd'),
            regionRef: String(f.regionRef || 'Global'),
            source: 'ai',
            title: String(f.title || 'Unbenannte Abweichung'),
            category: f.category || 'Sonstiges',
            severity: f.severity || 'wesentlich',
            description: String(f.description || ''),
            toleranceImpact: String(f.toleranceImpact || 'Keine direkte Auswirkung'),
            geometryImpact: String(f.geometryImpact || 'Keine direkte Auswirkung'),
            standardReference: String(f.standardReference || 'Allgemeine Prüfung'),
            recommendation: String(f.recommendation || 'Prüfen'),
            bbox: validBox,
            reviewStatus: 'pending',
          };
        }
      );

      onCompleteAiClassification(activeReport.id, {
        agentSnapshot: {
          id: selectedAgent.id,
          name: selectedAgent.name,
          model: modelDisplayName,
          systemPrompt: customSystemPrompt.trim() || selectedAgent.systemPrompt,
        },
        skillsSnapshot: chosenSkills.map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          applicableDocuments: s.applicableDocuments,
        })),
        aiSummary: String(data.aiSummary || ''),
        overallRisk: data.overallRisk || 'medium',
        checkedStandards: Array.isArray(data.checkedStandards) ? data.checkedStandards : [],
        findings: mappedFindings,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Fehler bei der KI-Klassifizierung.');
    } finally {
      setAiBusy(false);
    }
  };

  const toggleSkill = (id: string) => {
    setAssignedSkillIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const currentStep = useMemo(() => {
    if (!activeReport) return 1;
    if (activeReport.status === 'approved') return 5;
    if (activeReport.findings.length > 0) return 4;
    return 3;
  }, [activeReport]);

  const filteredFindings = useMemo(() => {
    if (!activeReport) return [];
    return activeReport.findings.filter((f) => {
      if (findingFilter !== 'all' && f.reviewStatus !== findingFilter) return false;
      if (selectedRegionId && f.regionRef !== selectedRegionId) return false;
      return true;
    });
  }, [activeReport, findingFilter, selectedRegionId]);

  const handleExportPdf = async () => {
    if (!activeReport) return;
    setPdfBusy(true);
    try {
      await exportReportAsPdf(activeReport);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Workflow Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {activeReport ? activeReport.title : '2D-Zeichnungsvergleich & Prüfung'}
          </h1>
          <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
            <span>
              {activeReport
                ? `Bericht ${activeReport.id} · Projekt ${activeReport.projectCode}`
                : 'Unterstützte Formate: DXF (Vektor), PDF (Mehrseitig), PNG, JPG, SVG'}
            </span>
            {activeReport && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {activeReport.drawingA.fileName} vs. {activeReport.drawingB.fileName}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!activeReport && (
            <button
              type="button"
              onClick={handleLoadSampleDxf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 text-blue-700" />
              Muster-CAD (DXF) laden
            </button>
          )}
          {activeReport && (
            <>
              <button
                type="button"
                onClick={() => {
                  onClearActiveReport();
                  setParsedA(null);
                  setParsedB(null);
                  setSelectedRegionId(null);
                  setSelectedFindingId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Neuer Vergleich
              </button>
              <button
                type="button"
                onClick={() => onPreviewJson(activeReport)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                JSON ansehen
              </button>
              <button
                type="button"
                onClick={() => exportReportAsJson(activeReport)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                JSON
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={pdfBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                {pdfBusy ? 'Erstelle PDF...' : 'PDF-Bericht exportieren'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* 5-Step Guided Workflow Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border border-slate-200 bg-white rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
        {[
          { step: 1, title: '1. Zeichnungen', desc: 'DXF / PDF / Bild wählen' },
          { step: 2, title: '2. Lokale Analyse', desc: 'Pixel- & Vektor-Diff' },
          { step: 3, title: '3. KI & Skills', desc: 'Norm- & Toleranzbewertung' },
          { step: 4, title: '4. Ingenieur-Review', desc: 'Bestätigen / Ergänzen' },
          { step: 5, title: '5. Export', desc: 'JSON & PDF-Prüfbericht' },
        ].map((item) => {
          const done = currentStep > item.step || (activeReport?.status === 'approved' && item.step === 5);
          const active = currentStep === item.step;
          return (
            <div
              key={item.step}
              className={`px-3.5 py-2.5 ${
                active ? 'bg-blue-50/70' : done ? 'bg-emerald-50/40' : 'bg-white'
              }`}
            >
              <div
                className={`font-semibold ${
                  active ? 'text-blue-800' : done ? 'text-emerald-800' : 'text-slate-600'
                }`}
              >
                {item.title}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">{item.desc}</div>
            </div>
          );
        })}
      </div>

      {parseError && (
        <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{parseError}</span>
        </div>
      )}

      {/* STEP 1 & 2 INPUT PANEL (Shown when no activeReport yet, or expandable when creating new) */}
      {!activeReport && (
        <div className="space-y-5">
          {/* Metadata Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border border-slate-200 bg-white rounded-lg p-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prüfbericht-Titel
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="z. B. Gehäuse-Deckel Rev. B Prüfung"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Projekt- / Zeichnungsnummer
              </label>
              <input
                type="text"
                value={projectCode}
                onChange={(e) => setProjectCode(e.target.value)}
                placeholder="z. B. PRJ-2026-01"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Two Drawing Dropzones */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(['A', 'B'] as const).map((side) => {
              const parsed = side === 'A' ? parsedA : parsedB;
              const isParsing = side === 'A' ? parsingA : parsingB;
              const inputRef = side === 'A' ? inputARef : inputBRef;
              const heading =
                side === 'A'
                  ? 'Referenzzeichnung A (Alt / Basis)'
                  : 'Revisionszeichnung B (Neu / Vergleich)';

              return (
                <div
                  key={side}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleFileSelected(side, file);
                  }}
                  className="border border-slate-200 bg-white rounded-lg p-5 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">{heading}</h2>
                      <p className="text-xs text-slate-500">
                        Wird lokal auf Ihrem Gerät gerendert (.dxf, .pdf, .png, .jpg, .svg)
                      </p>
                    </div>
                    <input
                      ref={inputRef}
                      type="file"
                      accept=".dxf,.pdf,.png,.jpg,.jpeg,.webp,.svg"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFileSelected(side, file);
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Datei wählen
                    </button>
                  </div>

                  {isParsing ? (
                    <div className="h-56 bg-slate-50 border border-dashed border-slate-300 rounded flex items-center justify-center text-xs text-slate-500">
                      Zeichnung wird lokal gerendert...
                    </div>
                  ) : parsed ? (
                    <div className="space-y-3">
                      <div className="h-56 bg-slate-50 border border-slate-200 rounded overflow-hidden flex items-center justify-center p-2">
                        <img
                          src={parsed.asset.previewDataUrl}
                          alt={parsed.asset.fileName}
                          className="max-h-full max-w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span className="font-mono font-medium text-slate-900 truncate max-w-[260px]">
                          {parsed.asset.fileName}
                        </span>
                        <span className="font-mono tabular-nums">
                          {parsed.asset.format.toUpperCase()} · {parsed.asset.width}×{parsed.asset.height}
                        </span>
                      </div>

                      {parsed.asset.format === 'pdf' && (parsed.asset.pageCount ?? 1) > 1 && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-slate-600">PDF-Seite:</span>
                          <select
                            value={parsed.asset.selectedPage ?? 1}
                            onChange={(e) =>
                              handleFileSelected(side, parsed.file, Number(e.target.value))
                            }
                            className="px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                          >
                            {Array.from({ length: parsed.asset.pageCount ?? 1 }, (_, i) => i + 1).map(
                              (p) => (
                                <option key={p} value={p}>
                                  Seite {p} von {parsed.asset.pageCount}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      )}

                      {parsed.asset.dxfMeta && (
                        <div className="text-[11px] text-slate-500 font-mono bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                          DXF-Vektoren: {parsed.asset.dxfMeta.entityCount} Entitäten · Layer:{' '}
                          {parsed.asset.dxfMeta.layers.join(', ') || '0'}
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="h-56 bg-slate-50 hover:bg-slate-100/80 border border-dashed border-slate-300 rounded flex flex-col items-center justify-center gap-2 text-slate-500 transition-colors"
                    >
                      <FilePlus2 className="w-7 h-7 text-slate-400" />
                      <span className="text-xs font-medium text-slate-700">
                        DXF-, PDF- oder Bilddatei hier ablegen
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Oder klicken zum Durchsuchen
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Step 2 Controls: Local Diff Settings & Launch */}
          <div className="border border-slate-200 bg-white rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Sliders className="w-4 h-4 text-slate-500" />
                Lokale Analyseparameter
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-700">
                <span>Empfindlichkeit:</span>
                <input
                  type="range"
                  min={15}
                  max={95}
                  value={sensitivity}
                  onChange={(e) => setSensitivity(Number(e.target.value))}
                  className="w-24 accent-blue-700"
                />
                <span className="font-mono tabular-nums w-7">{sensitivity}</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-slate-700">
                <span>Linienstärke-Boost:</span>
                <select
                  value={dilationRadius}
                  onChange={(e) => setDilationRadius(Number(e.target.value))}
                  className="px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                >
                  <option value={0}>0 px (Exakt)</option>
                  <option value={1}>1 px (Standard)</option>
                  <option value={2}>2 px (Deutlich)</option>
                  <option value={3}>3 px (Stark)</option>
                </select>
              </label>

              <div className="flex items-center gap-2 text-xs text-slate-700">
                <span>Versatz X/Y (px):</span>
                <input
                  type="number"
                  min={-50}
                  max={50}
                  value={offsetX}
                  onChange={(e) => setOffsetX(Number(e.target.value))}
                  className="w-14 px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                />
                <input
                  type="number"
                  min={-50}
                  max={50}
                  value={offsetY}
                  onChange={(e) => setOffsetY(Number(e.target.value))}
                  className="w-14 px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={!parsedA || !parsedB || localBusy}
              onClick={handleRunLocalAnalysis}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              {localBusy ? 'Analysiere lokal...' : 'Lokale Bildanalyse starten'}
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE REPORT INSPECTION STAGE (Steps 2 -> 3 -> 4 -> 5) */}
      {activeReport && (
        <div className="space-y-6">
          {/* Local Analysis Metrics + Local Export Bar */}
          <div className="border border-slate-200 bg-white rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-6 text-xs">
              <div>
                <div className="text-slate-500">Gesamt-Abweichung</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {activeReport.localDiff.changePercent.toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="text-slate-500">Entfernt (A · Rot)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-red-600">
                  {activeReport.localDiff.removedPixels.toLocaleString('de-DE')} px
                </div>
              </div>
              <div>
                <div className="text-slate-500">Neu (B · Blau)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-sky-600">
                  {activeReport.localDiff.addedPixels.toLocaleString('de-DE')} px
                </div>
              </div>
              <div>
                <div className="text-slate-500">Geändert (Orange)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-amber-600">
                  {activeReport.localDiff.modifiedPixels.toLocaleString('de-DE')} px
                </div>
              </div>
              <div>
                <div className="text-slate-500">Erkannte Regionen</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {activeReport.localDiff.regions.length}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportLocalDiffPng(activeReport)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Lokales Diff (.png)
              </button>
              <button
                type="button"
                onClick={() => exportLocalDiffJson(activeReport)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Diff-Daten (.json)
              </button>
            </div>
          </div>

          {/* DXF Vector Delta Notice if DXF files were compared */}
          {activeReport.localDiff.dxfVectorDiff && (
            <div className="border border-slate-200 bg-white rounded-lg p-4 text-xs space-y-1.5">
              <div className="font-semibold text-slate-900">
                DXF-Vektor-Abgleich (Lokal aus CAD-Entitäten ermittelt)
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-600 font-mono">
                <span>
                  Entitäten-Delta:{' '}
                  {activeReport.localDiff.dxfVectorDiff.entityCountDelta >= 0 ? '+' : ''}
                  {activeReport.localDiff.dxfVectorDiff.entityCountDelta}
                </span>
                <span>
                  Neue Texte/Maße in B:{' '}
                  {activeReport.localDiff.dxfVectorDiff.addedTexts.join(' | ') || 'keine'}
                </span>
                <span>
                  Entfernte Texte/Maße aus A:{' '}
                  {activeReport.localDiff.dxfVectorDiff.removedTexts.join(' | ') || 'keine'}
                </span>
              </div>
            </div>
          )}

          {/* Main Split: Viewport (Left 7 cols) + AI Agent/Skills & Findings (Right 5 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Interactive 2D Viewport + Region Chips */}
            <div className="xl:col-span-7 space-y-4">
              <DrawingViewport
                drawingAUrl={activeReport.drawingA.previewDataUrl}
                drawingBUrl={activeReport.drawingB.previewDataUrl}
                diffUrl={activeReport.diffOverlayDataUrl}
                drawingAName={activeReport.drawingA.fileName}
                drawingBName={activeReport.drawingB.fileName}
                regions={activeReport.localDiff.regions}
                findings={activeReport.findings}
                selectedRegionId={selectedRegionId}
                selectedFindingId={selectedFindingId}
                onSelectRegion={(id) => {
                  setSelectedRegionId(id);
                  setSelectedFindingId(null);
                }}
                onSelectFinding={(id) => setSelectedFindingId(id)}
                drawMode={drawMode}
                onRegionDrawn={(bbox) => {
                  setDrawMode(false);
                  setDrawnBbox(bbox);
                  setManualModalOpen(true);
                }}
              />

              {/* Region Filter Strip */}
              {activeReport.localDiff.regions.length > 0 && (
                <div className="border border-slate-200 bg-white rounded-lg p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Identifizierte Differenz-Regionen (Klick zum Filtern)
                    </span>
                    {selectedRegionId && (
                      <button
                        type="button"
                        onClick={() => setSelectedRegionId(null)}
                        className="text-xs text-blue-700 hover:underline"
                      >
                        Alle Regionen anzeigen
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeReport.localDiff.regions.map((r) => {
                      const active = selectedRegionId === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedRegionId(active ? null : r.id)}
                          className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {r.id} ·{' '}
                          {r.kind === 'removed' ? 'Entf.' : r.kind === 'added' ? 'Neu' : 'Geänd.'} (
                          {r.areaPercent}%)
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Step 3 (Agent + Skill Config) & Step 4 (Findings Review) */}
            <div className="xl:col-span-5 space-y-5">
              {/* Step 3 Card: Agent & Skills Assignment */}
              <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-blue-700" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      KI-Prüfagent &amp; Skills zuweisen
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('agents')}
                    className="text-xs text-blue-700 hover:underline"
                  >
                    Agenten &amp; Skills verwalten
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Prüfagent auswählen
                    </label>
                    <select
                      value={selectedAgent?.id ?? ''}
                      onChange={(e) => {
                        const next = agents.find((a) => a.id === e.target.value);
                        if (next) {
                          setSelectedAgentId(next.id);
                          setSelectedModelRef(next.model);
                          setCustomSystemPrompt(next.systemPrompt);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md bg-white"
                    >
                      {agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      KI-Modell / Endpunkt
                    </label>
                    <select
                      value={selectedModelRef}
                      onChange={(e) => setSelectedModelRef(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md bg-white"
                    >
                      <optgroup label="Integrierte Gemini-Modelle">
                        <option value="gemini-4-hydrogen">Gemini 4 Flash / Hydrogen</option>
                        <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite</option>
                      </optgroup>
                      {customModels.length > 0 && (
                        <optgroup label="Eigene KI-Modelle">
                          {customModels.map((m) => (
                            <option key={m.id} value={`custom:${m.id}`}>
                              {m.name} ({m.modelName})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    System Prompt (für diesen Prüflauf anpassbar)
                  </label>
                  <textarea
                    rows={3}
                    value={customSystemPrompt}
                    onChange={(e) => setCustomSystemPrompt(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Zugewiesene Skills &amp; geltende Unterlagen ({assignedSkillIds.length})
                  </label>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {skills.map((skill) => {
                      const checked = assignedSkillIds.includes(skill.id);
                      return (
                        <label
                          key={skill.id}
                          className={`flex items-start gap-2.5 p-2 rounded border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-blue-50/60 border-blue-200 text-slate-900'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSkill(skill.id)}
                            className="mt-0.5 accent-blue-700"
                          />
                          <div className="min-w-0">
                            <div className="font-medium">{skill.name}</div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {skill.category} · {skill.applicableDocuments}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {aiError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-900">
                    {aiError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={aiBusy || !selectedAgent}
                  onClick={handleRunAiInspection}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Bot className="w-4 h-4" />
                  {aiBusy
                    ? 'KI bewertet Abweichungen...'
                    : activeReport.findings.some((f) => f.source === 'ai')
                    ? 'KI-Bewertung mit aktuellen Skills wiederholen'
                    : 'Abweichungen mit KI-Agent klassifizieren'}
                </button>
              </div>

              {/* AI Executive Summary if present */}
              {activeReport.aiSummary && (
                <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">KI-Gesamtbewertung</span>
                    <span className="font-mono text-slate-600">
                      Risiko: {activeReport.overallRisk?.toUpperCase() ?? 'MITTEL'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{activeReport.aiSummary}</p>
                  {activeReport.checkedStandards && activeReport.checkedStandards.length > 0 && (
                    <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                      Geprüfte Unterlagen: {activeReport.checkedStandards.join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {/* Step 4: Findings Verification & Manual Additions */}
              <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
                <div className="p-4 border-b border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Klassifizierte Abweichungen ({activeReport.findings.length})
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Prüfen, bestätigen, verwerfen oder manuell ergänzen
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDrawMode((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors ${
                          drawMode
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                        title="Bereich auf Zeichnung markieren"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        Auf Plan markieren
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrawnBbox(null);
                          setManualModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Manuell
                      </button>
                    </div>
                  </div>

                  {/* Filter Segmented Control */}
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md text-xs">
                    {(
                      [
                        { id: 'all', label: 'Alle' },
                        { id: 'pending', label: 'Offen' },
                        { id: 'confirmed', label: 'Bestätigt' },
                        { id: 'rejected', label: 'Verworfen' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFindingFilter(tab.id)}
                        className={`flex-1 py-1 font-medium rounded transition-colors ${
                          findingFilter === tab.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredFindings.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    {activeReport.findings.length === 0
                      ? 'Starten Sie die KI-Klassifizierung oder fügen Sie eine manuelle Klassifizierung hinzu.'
                      : 'Keine Befunde für diesen Filter.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
                    {filteredFindings.map((f) => {
                      const isSelected = selectedFindingId === f.id;
                      const noteValue =
                        noteDrafts[f.id] !== undefined ? noteDrafts[f.id] : f.reviewerNote ?? '';

                      return (
                        <div
                          key={f.id}
                          onClick={() => setSelectedFindingId(f.id)}
                          className={`p-4 space-y-2.5 cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50/40'
                              : f.reviewStatus === 'rejected'
                              ? 'bg-slate-50/70 opacity-75'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="font-mono font-semibold text-slate-900">
                                  {f.regionRef}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{f.category}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    f.severity === 'kritisch'
                                      ? 'text-red-700 font-semibold'
                                      : f.severity === 'wesentlich'
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-slate-600'
                                  }
                                >
                                  {f.severity}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{f.source === 'manual' ? 'Manuell' : 'KI'}</span>
                              </div>
                              <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                                {f.title}
                              </h3>
                            </div>

                            <span
                              className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                                f.reviewStatus === 'confirmed'
                                  ? 'text-emerald-700'
                                  : f.reviewStatus === 'rejected'
                                  ? 'text-slate-400'
                                  : 'text-amber-700'
                              }`}
                            >
                              {f.reviewStatus === 'confirmed'
                                ? 'Bestätigt'
                                : f.reviewStatus === 'rejected'
                                ? 'Verworfen'
                                : 'Offen'}
                            </span>
                          </div>

                          <p className="text-xs text-slate-700 leading-relaxed">{f.description}</p>

                          <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2.5">
                            <div>
                              <span className="font-semibold text-slate-800">Toleranz: </span>
                              {f.toleranceImpact}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-800">Geometrie: </span>
                              {f.geometryImpact}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-800">Unterlage/Norm: </span>
                              {f.standardReference}
                            </div>
                            <div>
                              <span className="font-semibold text-slate-800">Empfehlung: </span>
                              {f.recommendation}
                            </div>
                          </div>

                          <div
                            className="flex flex-col gap-2 pt-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="text"
                              value={noteValue}
                              onChange={(e) =>
                                setNoteDrafts((prev) => ({ ...prev, [f.id]: e.target.value }))
                              }
                              placeholder="Prüfer-Notiz (optional)..."
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                            />

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onReviewFinding(activeReport.id, f.id, 'confirmed', noteValue)
                                }
                                className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors ${
                                  f.reviewStatus === 'confirmed'
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                                Bestätigen
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onReviewFinding(activeReport.id, f.id, 'rejected', noteValue)
                                }
                                className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors ${
                                  f.reviewStatus === 'rejected'
                                    ? 'bg-slate-700 text-white border-slate-700'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                <X className="w-3.5 h-3.5" />
                                Verwerfen
                              </button>
                              {f.reviewStatus !== 'pending' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onReviewFinding(activeReport.id, f.id, 'pending', noteValue)
                                  }
                                  className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800"
                                  title="Zurück auf Offen"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeReport.status === 'approved' && (
                  <div className="px-4 py-3 bg-emerald-50 border-t border-emerald-200 flex items-center justify-between text-xs text-emerald-900">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Alle Befunde geprüft — Bericht bereit für Export
                    </span>
                    <button
                      type="button"
                      onClick={handleExportPdf}
                      className="font-semibold underline hover:text-emerald-950"
                    >
                      PDF herunterladen
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {manualModalOpen && activeReport && (
        <ManualFindingModal
          regions={activeReport.localDiff.regions}
          initialBbox={drawnBbox}
          onClose={() => {
            setManualModalOpen(false);
            setDrawnBbox(null);
          }}
          onAdd={(finding) => {
            onAddManualFinding(activeReport.id, finding);
            setManualModalOpen(false);
            setDrawnBbox(null);
          }}
        />
      )}
    </div>
  );
};
