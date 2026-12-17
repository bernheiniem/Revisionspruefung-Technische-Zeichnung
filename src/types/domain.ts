export type DrawingFormat = 'dxf' | 'pdf' | 'image';

export interface DxfMetadata {
  entityCount: number;
  layers: string[];
  entityBreakdown: Record<string, number>;
  texts: string[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

export interface DrawingAsset {
  fileName: string;
  format: DrawingFormat;
  width: number;
  height: number;
  pageCount?: number;
  selectedPage?: number;
  previewDataUrl: string; // Compact image dataUrl for rendering & JSONL persistence
  dxfMeta?: DxfMetadata;
}

export type DiffChangeKind = 'added' | 'removed' | 'modified';

export interface DiffRegion {
  id: string; // e.g. "R1", "R2"
  label: string;
  kind: DiffChangeKind;
  bbox: [number, number, number, number]; // Normalized [x, y, w, h] in 0..1000
  pixelCount: number;
  areaPercent: number;
}

export interface LocalDiffSummary {
  totalPixels: number;
  changedPixels: number;
  addedPixels: number;
  removedPixels: number;
  modifiedPixels: number;
  changePercent: number;
  sensitivity: number; // 1..100
  dilationRadius: number;
  regions: DiffRegion[];
  dxfVectorDiff?: {
    addedLayers: string[];
    removedLayers: string[];
    addedTexts: string[];
    removedTexts: string[];
    entityCountDelta: number;
  };
}

export type CustomModelProvider = 'openai-compatible' | 'ollama';

export interface CustomModelConfig {
  id: string;
  name: string;
  provider: CustomModelProvider;
  baseUrl: string;
  modelName: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentConfig {
  id: string;
  name: string;
  role: string;
  model: string; // 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite' | 'custom:<id>'
  systemPrompt: string;
  focusAreas: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SkillDefinition {
  id: string;
  name: string;
  category: 'Toleranzen' | 'Geometrie' | 'Normen & Unterlagen' | 'CAD-Struktur' | 'Fertigung';
  applicableDocuments: string; // e.g., "DIN ISO 2768-mK, Werknorm WN-402"
  instructions: string;
  checklist: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FindingCategory =
  | 'Toleranz'
  | 'Geometrie'
  | 'Bemaßung'
  | 'Normen & Unterlagen'
  | 'Layer/CAD'
  | 'Sonstiges';

export type FindingSeverity = 'kritisch' | 'wesentlich' | 'gering' | 'hinweis';

export type ReviewStatus = 'pending' | 'confirmed' | 'rejected';

export interface ClassificationFinding {
  id: string;
  regionRef: string; // e.g., "R1" or "Manuell"
  source: 'ai' | 'manual';
  title: string;
  category: FindingCategory;
  severity: FindingSeverity;
  description: string;
  toleranceImpact: string;
  geometryImpact: string;
  standardReference: string;
  recommendation: string;
  bbox?: [number, number, number, number]; // Normalized 0..1000
  reviewStatus: ReviewStatus;
  reviewerNote?: string;
  reviewedAt?: string;
}

export type ReportLifecycleStatus =
  | 'local_analyzed'
  | 'ai_classified'
  | 'in_review'
  | 'approved';

export interface InspectionReport {
  id: string;
  title: string;
  projectCode: string;
  createdAt: string;
  updatedAt: string;
  drawingA: DrawingAsset;
  drawingB: DrawingAsset;
  diffOverlayDataUrl: string;
  localDiff: LocalDiffSummary;
  agentSnapshot?: {
    id: string;
    name: string;
    model: string;
    systemPrompt: string;
  };
  skillsSnapshot: Array<{
    id: string;
    name: string;
    category: string;
    applicableDocuments: string;
  }>;
  aiSummary?: string;
  overallRisk?: 'low' | 'medium' | 'high' | 'critical';
  checkedStandards?: string[];
  findings: ClassificationFinding[];
  status: ReportLifecycleStatus;
  archived?: boolean;
}

// --- Event Sourcing Types (JSONL) ---

export type DomainEventType =
  | 'MODEL_CREATED'
  | 'MODEL_UPDATED'
  | 'MODEL_DELETED'
  | 'AGENT_CREATED'
  | 'AGENT_UPDATED'
  | 'AGENT_DELETED'
  | 'SKILL_CREATED'
  | 'SKILL_UPDATED'
  | 'SKILL_DELETED'
  | 'COMPARISON_CREATED'
  | 'AI_CLASSIFICATION_COMPLETED'
  | 'FINDING_ADDED'
  | 'FINDING_UPDATED'
  | 'FINDING_REVIEWED'
  | 'REPORT_UPDATED'
  | 'REPORT_DELETED';

export interface BaseEvent<T extends DomainEventType, P> {
  eventId: string;
  timestamp: string;
  type: T;
  actor: string;
  payload: P;
}

export type DomainEvent =
  | BaseEvent<'MODEL_CREATED', CustomModelConfig>
  | BaseEvent<'MODEL_UPDATED', { id: string; patch: Partial<CustomModelConfig> }>
  | BaseEvent<'MODEL_DELETED', { id: string }>
  | BaseEvent<'AGENT_CREATED', AgentConfig>
  | BaseEvent<'AGENT_UPDATED', { id: string; patch: Partial<AgentConfig> }>
  | BaseEvent<'AGENT_DELETED', { id: string }>
  | BaseEvent<'SKILL_CREATED', SkillDefinition>
  | BaseEvent<'SKILL_UPDATED', { id: string; patch: Partial<SkillDefinition> }>
  | BaseEvent<'SKILL_DELETED', { id: string }>
  | BaseEvent<
      'COMPARISON_CREATED',
      {
        reportId: string;
        title: string;
        projectCode: string;
        drawingA: DrawingAsset;
        drawingB: DrawingAsset;
        diffOverlayDataUrl: string;
        localDiff: LocalDiffSummary;
      }
    >
  | BaseEvent<
      'AI_CLASSIFICATION_COMPLETED',
      {
        reportId: string;
        agentSnapshot: InspectionReport['agentSnapshot'];
        skillsSnapshot: InspectionReport['skillsSnapshot'];
        aiSummary: string;
        overallRisk: 'low' | 'medium' | 'high' | 'critical';
        checkedStandards: string[];
        findings: ClassificationFinding[];
      }
    >
  | BaseEvent<'FINDING_ADDED', { reportId: string; finding: ClassificationFinding }>
  | BaseEvent<
      'FINDING_UPDATED',
      { reportId: string; findingId: string; patch: Partial<ClassificationFinding> }
    >
  | BaseEvent<
      'FINDING_REVIEWED',
      {
        reportId: string;
        findingId: string;
        reviewStatus: ReviewStatus;
        reviewerNote?: string;
        severity?: FindingSeverity;
        category?: FindingCategory;
      }
    >
  | BaseEvent<
      'REPORT_UPDATED',
      { reportId: string; patch: Partial<Pick<InspectionReport, 'title' | 'projectCode' | 'status' | 'archived'>> }
    >
  | BaseEvent<'REPORT_DELETED', { reportId: string }>;

export interface AppProjectionState {
  customModels: CustomModelConfig[];
  agents: AgentConfig[];
  skills: SkillDefinition[];
  reports: InspectionReport[];
}
