import {
  AgentConfig,
  AppProjectionState,
  CustomModelConfig,
  DomainEvent,
  InspectionReport,
  SkillDefinition,
} from '../types/domain';

const STORAGE_KEY = 'plandiff_jsonl_event_log_v1';
const MODEL_KEYS_STORAGE_KEY = 'plandiff_custom_model_keys_v1';

export function createEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `evt_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createEntityId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function buildSeedEvents(): DomainEvent[] {
  const now = new Date().toISOString();

  const defaultAgents: AgentConfig[] = [
    {
      id: 'agt_maschinenbau',
      name: 'Qualitätsprüfer Maschinenbau',
      role: 'Technischer Zeichnungsprüfer für Toleranzen & Geometrie',
      model: 'gemini-4-hydrogen',
      systemPrompt:
        'Du bist ein leitender Prüfingenieur für technische 2D-Zeichnungen (DXF/PDF) im Maschinen- und Anlagenbau. Analysiere jede markierte Differenz (Rot = entfernt in Referenz A, Blau = neu in Revision B) präzise hinsichtlich geometrischer Auswirkung, Maß- und Lagetoleranzen sowie Normkonformität. Liefere klare, prüfbare Befunde auf Deutsch ohne Spekulation.',
      focusAreas: ['Maß- und Lagetoleranzen', 'Passungen & Bohrungsbilder', 'Geometrieänderungen', 'Normenkonformität'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'agt_blech_cad',
      name: 'CAD-Revision & Blech-Auditor',
      role: 'Spezialist für DXF-Layer, Konturen & Fertigungsgerechtheit',
      model: 'gemini-4-hydrogen',
      systemPrompt:
        'Du prüfst CAD-Revisionen (DXF/PDF) für Blech- und Frästeile. Achte besonders auf Schnittkonturen, Bohrungsdurchmesser, Biegekanten, Layer-Struktur, Bemaßungsänderungen und Vollständigkeit der Fertigungsunterlagen. Formuliere präzise Prüfempfehlungen für die Arbeitsvorbereitung.',
      focusAreas: ['Schnittkonturen', 'Layer & Bemaßung', 'Fertigungsrisiken', 'Freistiche & Kanten'],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const defaultSkills: SkillDefinition[] = [
    {
      id: 'skl_iso2768',
      name: 'Allgemeintoleranzen (DIN ISO 2768-mK)',
      category: 'Toleranzen',
      applicableDocuments: 'DIN ISO 2768-1 (m) · DIN ISO 2768-2 (K) · Werknorm WN-104',
      instructions:
        'Prüfe geänderte Längenmaße, Fasen, Radien und Rechtwinkligkeiten auf Einhaltung der Toleranzklasse mK. Markiere Änderungen an Funktionsmaßen ohne explizite Toleranzangabe als wesentlich.',
      checklist: [
        'Toleranzklasse mK im Schriftfeld oder Hinweisblock prüfen',
        'Geänderte Bohrungs- und Passungsmaße auf ISO-Passung (z. B. H7/g6) validieren',
        'Unbemaßte Radien und Fasen gegen 2768-1 Grenzabmaße abgleichen',
      ],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'skl_iso1101',
      name: 'Form- & Lagetoleranzen (DIN EN ISO 1101)',
      category: 'Geometrie',
      applicableDocuments: 'DIN EN ISO 1101 · ISO 5459 (Bezüge) · GPS-Matrix',
      instructions:
        'Bewerte Verschiebungen von Bohrungsbildern, Symmetrieachsen, Parallelität, Ebenheit und Bezugssystemen (A, B, C). Prüfe ob Positionsänderungen bestehende Bezüge verletzen.',
      checklist: [
        'Bezugselemente A/B/C auf Konsistenz zwischen Revision A und B prüfen',
        'Änderungen an Lochbildern auf Positions- und Koaxialitätstoleranzen bewerten',
        'Symmetrie- und Mittellinienänderungen auf Baugruppenkompatibilität prüfen',
      ],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'skl_cad_layer',
      name: 'DXF/PDF Zeichnungs- & Schriftfeldprüfung',
      category: 'CAD-Struktur',
      applicableDocuments: 'DIN EN ISO 7200 · DIN ISO 128 · CAD-Richtlinie R-09',
      instructions:
        'Analysiere Änderungen an Layer-Bezeichnungen, Linientypen (Volllinie, Strichpunkt, verdeckte Kanten), Bemaßungstexten, Revisionswolken und Schriftfeldeinträgen.',
      checklist: [
        'Sichtbare vs. verdeckte Kanten (Linientyp) auf Eindeutigkeit prüfen',
        'Textänderungen in Bemaßungen und technischen Hinweisen erfassen',
        'Revisionsindex und Änderungsmarkierungen im Schriftfeld abgleichen',
      ],
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'skl_fertigung',
      name: 'Fertigung & Kantenprüfung (ISO 13715)',
      category: 'Fertigung',
      applicableDocuments: 'DIN ISO 13715 (Werkstückkanten) · DIN 509 (Freistiche) · Prüfplan PP-22',
      instructions:
        'Beurteile geometrische Änderungen hinsichtlich Werkzeugzugänglichkeit, Inneneckenradien, Freistichen, Gratfreiheit und Montagefreundlichkeit.',
      checklist: [
        'Mindestwandstärken zwischen Bohrungen und Außenkontur prüfen',
        'Kantenangaben nach ISO 13715 bei Konturänderungen kontrollieren',
        'Kollisionsrisiko bei verschobenen Ausschnitten oder Nuten bewerten',
      ],
      active: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const events: DomainEvent[] = [
    ...defaultAgents.map((agent) => ({
      eventId: createEventId(),
      timestamp: now,
      type: 'AGENT_CREATED' as const,
      actor: 'System-Initialisierung',
      payload: agent,
    })),
    ...defaultSkills.map((skill) => ({
      eventId: createEventId(),
      timestamp: now,
      type: 'SKILL_CREATED' as const,
      actor: 'System-Initialisierung',
      payload: skill,
    })),
  ];

  return events;
}

export function replayEvents(events: DomainEvent[]): AppProjectionState {
  const modelsMap = new Map<string, CustomModelConfig>();
  const agentsMap = new Map<string, AgentConfig>();
  const skillsMap = new Map<string, SkillDefinition>();
  const reportsMap = new Map<string, InspectionReport>();

  for (const evt of events) {
    switch (evt.type) {
      case 'MODEL_CREATED': {
        modelsMap.set(evt.payload.id, { ...evt.payload });
        break;
      }
      case 'MODEL_UPDATED': {
        const existing = modelsMap.get(evt.payload.id);
        if (existing) {
          modelsMap.set(evt.payload.id, {
            ...existing,
            ...evt.payload.patch,
            updatedAt: evt.timestamp,
          });
        }
        break;
      }
      case 'MODEL_DELETED': {
        modelsMap.delete(evt.payload.id);
        break;
      }
      case 'AGENT_CREATED': {
        agentsMap.set(evt.payload.id, { ...evt.payload });
        break;
      }
      case 'AGENT_UPDATED': {
        const existing = agentsMap.get(evt.payload.id);
        if (existing) {
          agentsMap.set(evt.payload.id, {
            ...existing,
            ...evt.payload.patch,
            updatedAt: evt.timestamp,
          });
        }
        break;
      }
      case 'AGENT_DELETED': {
        agentsMap.delete(evt.payload.id);
        break;
      }
      case 'SKILL_CREATED': {
        skillsMap.set(evt.payload.id, { ...evt.payload });
        break;
      }
      case 'SKILL_UPDATED': {
        const existing = skillsMap.get(evt.payload.id);
        if (existing) {
          skillsMap.set(evt.payload.id, {
            ...existing,
            ...evt.payload.patch,
            updatedAt: evt.timestamp,
          });
        }
        break;
      }
      case 'SKILL_DELETED': {
        skillsMap.delete(evt.payload.id);
        break;
      }
      case 'COMPARISON_CREATED': {
        const p = evt.payload;
        reportsMap.set(p.reportId, {
          id: p.reportId,
          title: p.title,
          projectCode: p.projectCode,
          createdAt: evt.timestamp,
          updatedAt: evt.timestamp,
          drawingA: p.drawingA,
          drawingB: p.drawingB,
          diffOverlayDataUrl: p.diffOverlayDataUrl,
          localDiff: p.localDiff,
          skillsSnapshot: [],
          findings: [],
          status: 'local_analyzed',
        });
        break;
      }
      case 'AI_CLASSIFICATION_COMPLETED': {
        const existing = reportsMap.get(evt.payload.reportId);
        if (existing) {
          // Keep manual findings if re-classified, replace previous AI findings
          const manualFindings = existing.findings.filter((f) => f.source === 'manual');
          reportsMap.set(evt.payload.reportId, {
            ...existing,
            agentSnapshot: evt.payload.agentSnapshot,
            skillsSnapshot: evt.payload.skillsSnapshot,
            aiSummary: evt.payload.aiSummary,
            overallRisk: evt.payload.overallRisk,
            checkedStandards: evt.payload.checkedStandards,
            findings: [...evt.payload.findings, ...manualFindings],
            status: 'ai_classified',
            updatedAt: evt.timestamp,
          });
        }
        break;
      }
      case 'FINDING_ADDED': {
        const existing = reportsMap.get(evt.payload.reportId);
        if (existing) {
          reportsMap.set(evt.payload.reportId, {
            ...existing,
            findings: [...existing.findings, evt.payload.finding],
            status: existing.status === 'local_analyzed' ? 'in_review' : existing.status,
            updatedAt: evt.timestamp,
          });
        }
        break;
      }
      case 'FINDING_UPDATED': {
        const existing = reportsMap.get(evt.payload.reportId);
        if (existing) {
          reportsMap.set(evt.payload.reportId, {
            ...existing,
            findings: existing.findings.map((f) =>
              f.id === evt.payload.findingId ? { ...f, ...evt.payload.patch } : f
            ),
            updatedAt: evt.timestamp,
          });
        }
        break;
      }
      case 'FINDING_REVIEWED': {
        const existing = reportsMap.get(evt.payload.reportId);
        if (existing) {
          const updatedFindings = existing.findings.map((f) =>
            f.id === evt.payload.findingId
              ? {
                  ...f,
                  reviewStatus: evt.payload.reviewStatus,
                  reviewerNote:
                    evt.payload.reviewerNote !== undefined ? evt.payload.reviewerNote : f.reviewerNote,
                  severity: evt.payload.severity ?? f.severity,
                  category: evt.payload.category ?? f.category,
                  reviewedAt: evt.timestamp,
                }
              : f
          );
          const allReviewed =
            updatedFindings.length > 0 && updatedFindings.every((f) => f.reviewStatus !== 'pending');
          reportsMap.set(evt.payload.reportId, {
            ...existing,
            findings: updatedFindings,
            status: allReviewed ? 'approved' : 'in_review',
            updatedAt: evt.timestamp,
          });
        }
        break;
      }
      case 'REPORT_UPDATED': {
        const existing = reportsMap.get(evt.payload.reportId);
        if (existing) {
          reportsMap.set(evt.payload.reportId, {
            ...existing,
            ...evt.payload.patch,
            updatedAt: evt.timestamp,
          });
        }
        break;
      }
      case 'REPORT_DELETED': {
        reportsMap.delete(evt.payload.reportId);
        break;
      }
    }
  }

  return {
    customModels: Array.from(modelsMap.values()),
    agents: Array.from(agentsMap.values()),
    skills: Array.from(skillsMap.values()),
    reports: Array.from(reportsMap.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    ),
  };
}

export function serializeEventsToJsonl(events: DomainEvent[]): string {
  return events.map((e) => JSON.stringify(e)).join('\n') + (events.length > 0 ? '\n' : '');
}

export function parseJsonlToEvents(jsonlText: string): {
  events: DomainEvent[];
  errors: string[];
} {
  const lines = jsonlText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const events: DomainEvent[] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    try {
      const parsed = JSON.parse(line) as DomainEvent;
      if (!parsed || typeof parsed !== 'object' || !parsed.eventId || !parsed.type || !parsed.timestamp) {
        errors.push(`Zeile ${idx + 1}: Ungültiges Event-Format (eventId, type oder timestamp fehlt).`);
        return;
      }
      events.push(parsed);
    } catch (err) {
      errors.push(`Zeile ${idx + 1}: JSON-Syntaxfehler (${err instanceof Error ? err.message : 'Unbekannt'}).`);
    }
  });

  return { events, errors };
}

export function loadEventLogFromStorage(): DomainEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw || raw.trim().length === 0) {
      const seed = buildSeedEvents();
      saveEventLogToStorage(seed);
      return seed;
    }
    const { events } = parseJsonlToEvents(raw);
    if (events.length === 0) {
      const seed = buildSeedEvents();
      saveEventLogToStorage(seed);
      return seed;
    }
    return events;
  } catch {
    return buildSeedEvents();
  }
}

export function saveEventLogToStorage(events: DomainEvent[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, serializeEventsToJsonl(events));
  } catch (err) {
    console.warn('Fehler beim Speichern des JSONL Event-Logs in localStorage:', err);
  }
}

function readModelKeyMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(MODEL_KEYS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getCustomModelApiKey(modelId: string): string {
  return readModelKeyMap()[modelId] ?? '';
}

export function setCustomModelApiKey(modelId: string, apiKey: string): void {
  try {
    const map = readModelKeyMap();
    if (apiKey.trim()) {
      map[modelId] = apiKey.trim();
    } else {
      delete map[modelId];
    }
    localStorage.setItem(MODEL_KEYS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function deleteCustomModelApiKey(modelId: string): void {
  try {
    const map = readModelKeyMap();
    delete map[modelId];
    localStorage.setItem(MODEL_KEYS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

