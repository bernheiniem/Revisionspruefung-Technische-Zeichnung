import React, { useMemo, useState } from 'react';
import {
  Bot,
  Database,
  FileDiff,
  FolderKanban,
  Menu,
  X,
} from 'lucide-react';
import {
  AgentConfig,
  ClassificationFinding,
  CustomModelConfig,
  DomainEvent,
  InspectionReport,
  ReviewStatus,
  SkillDefinition,
} from './types/domain';
import {
  buildSeedEvents,
  createEventId,
  deleteCustomModelApiKey,
  loadEventLogFromStorage,
  replayEvents,
  saveEventLogToStorage,
} from './lib/eventStore';
import { InspectionWorkspace } from './components/InspectionWorkspace';
import { ReportsDashboard } from './components/ReportsDashboard';
import { AgentsSkillsView } from './components/AgentsSkillsView';
import { EventLogView } from './components/EventLogView';
import { JsonPreviewModal } from './components/JsonPreviewModal';

type NavTab = 'workspace' | 'reports' | 'agents' | 'events';

export default function App() {
  const [events, setEvents] = useState<DomainEvent[]>(() => loadEventLogFromStorage());
  const [activeTab, setActiveTab] = useState<NavTab>('workspace');
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [jsonModalReport, setJsonModalReport] = useState<InspectionReport | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const state = useMemo(() => replayEvents(events), [events]);

  const activeReport = useMemo(
    () => state.reports.find((r) => r.id === activeReportId) ?? null,
    [state.reports, activeReportId]
  );

  const appendEvent = (event: DomainEvent) => {
    setEvents((prev) => {
      const next = [...prev, event];
      saveEventLogToStorage(next);
      return next;
    });
  };

  const handleCreateComparison = (payload: {
    reportId: string;
    title: string;
    projectCode: string;
    drawingA: InspectionReport['drawingA'];
    drawingB: InspectionReport['drawingB'];
    diffOverlayDataUrl: string;
    localDiff: InspectionReport['localDiff'];
  }) => {
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'COMPARISON_CREATED',
      actor: 'Lokale Analyse',
      payload,
    });
    setActiveReportId(payload.reportId);
  };

  const handleCompleteAiClassification = (
    reportId: string,
    payload: {
      agentSnapshot: InspectionReport['agentSnapshot'];
      skillsSnapshot: InspectionReport['skillsSnapshot'];
      aiSummary: string;
      overallRisk: 'low' | 'medium' | 'high' | 'critical';
      checkedStandards: string[];
      findings: ClassificationFinding[];
    }
  ) => {
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'AI_CLASSIFICATION_COMPLETED',
      actor: payload.agentSnapshot?.name ?? 'KI-Agent',
      payload: { reportId, ...payload },
    });
  };

  const handleAddManualFinding = (reportId: string, finding: ClassificationFinding) => {
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'FINDING_ADDED',
      actor: 'Prüfingenieur',
      payload: { reportId, finding },
    });
  };

  const handleReviewFinding = (
    reportId: string,
    findingId: string,
    reviewStatus: ReviewStatus,
    reviewerNote?: string
  ) => {
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'FINDING_REVIEWED',
      actor: 'Prüfingenieur',
      payload: { reportId, findingId, reviewStatus, reviewerNote },
    });
  };

  const handleDeleteReport = (reportId: string) => {
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'REPORT_DELETED',
      actor: 'Benutzer',
      payload: { reportId },
    });
    if (activeReportId === reportId) {
      setActiveReportId(null);
    }
  };

  const handleSaveCustomModel = (model: CustomModelConfig, _apiKey: string, isNew: boolean) => {
    if (isNew) {
      appendEvent({
        eventId: createEventId(),
        timestamp: new Date().toISOString(),
        type: 'MODEL_CREATED',
        actor: 'Benutzer',
        payload: model,
      });
    } else {
      appendEvent({
        eventId: createEventId(),
        timestamp: new Date().toISOString(),
        type: 'MODEL_UPDATED',
        actor: 'Benutzer',
        payload: { id: model.id, patch: model },
      });
    }
  };

  const handleDeleteCustomModel = (id: string) => {
    deleteCustomModelApiKey(id);
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'MODEL_DELETED',
      actor: 'Benutzer',
      payload: { id },
    });
  };

  const handleSaveAgent = (agent: AgentConfig, isNew: boolean) => {
    if (isNew) {
      appendEvent({
        eventId: createEventId(),
        timestamp: new Date().toISOString(),
        type: 'AGENT_CREATED',
        actor: 'Benutzer',
        payload: agent,
      });
    } else {
      appendEvent({
        eventId: createEventId(),
        timestamp: new Date().toISOString(),
        type: 'AGENT_UPDATED',
        actor: 'Benutzer',
        payload: { id: agent.id, patch: agent },
      });
    }
  };

  const handleDeleteAgent = (id: string) => {
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'AGENT_DELETED',
      actor: 'Benutzer',
      payload: { id },
    });
  };

  const handleSaveSkill = (skill: SkillDefinition, isNew: boolean) => {
    if (isNew) {
      appendEvent({
        eventId: createEventId(),
        timestamp: new Date().toISOString(),
        type: 'SKILL_CREATED',
        actor: 'Benutzer',
        payload: skill,
      });
    } else {
      appendEvent({
        eventId: createEventId(),
        timestamp: new Date().toISOString(),
        type: 'SKILL_UPDATED',
        actor: 'Benutzer',
        payload: { id: skill.id, patch: skill },
      });
    }
  };

  const handleDeleteSkill = (id: string) => {
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'SKILL_DELETED',
      actor: 'Benutzer',
      payload: { id },
    });
  };

  const handleToggleSkillActive = (id: string, active: boolean) => {
    appendEvent({
      eventId: createEventId(),
      timestamp: new Date().toISOString(),
      type: 'SKILL_UPDATED',
      actor: 'Benutzer',
      payload: { id, patch: { active } },
    });
  };

  const handleImportEvents = (imported: DomainEvent[], mode: 'replace' | 'merge') => {
    setEvents((prev) => {
      let next: DomainEvent[];
      if (mode === 'replace') {
        next = imported;
      } else {
        const seen = new Set(prev.map((e) => e.eventId));
        next = [...prev, ...imported.filter((e) => !seen.has(e.eventId))];
      }
      saveEventLogToStorage(next);
      return next;
    });
    setActiveReportId(null);
  };

  const handleResetToSeed = () => {
    const seed = buildSeedEvents();
    saveEventLogToStorage(seed);
    setEvents(seed);
    setActiveReportId(null);
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode; count?: number }> = [
    {
      id: 'workspace',
      label: 'Prüf-Arbeitsplatz',
      icon: <FileDiff className="w-4 h-4" />,
    },
    {
      id: 'reports',
      label: 'Berichtsverwaltung',
      icon: <FolderKanban className="w-4 h-4" />,
      count: state.reports.length,
    },
    {
      id: 'agents',
      label: 'Agenten & Skills',
      icon: <Bot className="w-4 h-4" />,
      count: state.skills.filter((s) => s.active).length,
    },
    {
      id: 'events',
      label: 'Event-Log (JSONL)',
      icon: <Database className="w-4 h-4" />,
      count: events.length,
    },
  ];

  const breadcrumbLabel =
    activeTab === 'workspace'
      ? activeReport
        ? `Prüf-Arbeitsplatz / ${activeReport.id}`
        : 'Prüf-Arbeitsplatz / Neuer Vergleich'
      : activeTab === 'reports'
      ? 'Berichtsverwaltung'
      : activeTab === 'agents'
      ? 'Konfiguration / Agenten & Skills'
      : 'Programmdaten / JSONL Event-Log';

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0F172A] text-slate-200 border-r border-slate-800">
        <div className="h-14 px-5 flex items-center border-b border-slate-800">
          <span className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            PlanDiff Studio
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-400 space-y-1">
          <div className="text-slate-300 font-medium">Lokale CAD-Engine</div>
          <div>DXF · PDF · PNG · SVG</div>
          <div className="font-mono text-[11px] text-slate-500">
            Event-Log: {events.length} Events
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-xs bg-[#0F172A] text-slate-200 flex flex-col h-full z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="text-base font-bold text-white">PlanDiff Studio</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg ${
                    activeTab === item.id
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="text-xs font-mono tabular-nums">{item.count}</span>
                  )}
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Top Context Header (Strict 1-row contract) */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded"
              aria-label="Navigation öffnen"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs font-medium text-slate-600 truncate">{breadcrumbLabel}</div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('events')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              JSONL Import / Export
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'workspace' && (
            <InspectionWorkspace
              activeReport={activeReport}
              customModels={state.customModels}
              agents={state.agents}
              skills={state.skills}
              onCreateComparison={handleCreateComparison}
              onCompleteAiClassification={handleCompleteAiClassification}
              onAddManualFinding={handleAddManualFinding}
              onReviewFinding={handleReviewFinding}
              onClearActiveReport={() => setActiveReportId(null)}
              onPreviewJson={(report) => setJsonModalReport(report)}
              onNavigateTab={(tab) => setActiveTab(tab)}
              events={events}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsDashboard
              reports={state.reports}
              activeReportId={activeReportId}
              onOpenReport={(id) => {
                setActiveReportId(id);
                setActiveTab('workspace');
              }}
              onNewComparison={() => {
                setActiveReportId(null);
                setActiveTab('workspace');
              }}
              onDeleteReport={handleDeleteReport}
              onPreviewJson={(report) => setJsonModalReport(report)}
            />
          )}

          {activeTab === 'agents' && (
            <AgentsSkillsView
              customModels={state.customModels}
              agents={state.agents}
              skills={state.skills}
              onSaveCustomModel={handleSaveCustomModel}
              onDeleteCustomModel={handleDeleteCustomModel}
              onSaveAgent={handleSaveAgent}
              onDeleteAgent={handleDeleteAgent}
              onSaveSkill={handleSaveSkill}
              onDeleteSkill={handleDeleteSkill}
              onToggleSkillActive={handleToggleSkillActive}
            />
          )}

          {activeTab === 'events' && (
            <EventLogView
              events={events}
              onImportEvents={handleImportEvents}
              onResetToSeed={handleResetToSeed}
            />
          )}
        </main>
      </div>

      {jsonModalReport && (
        <JsonPreviewModal
          report={jsonModalReport}
          onClose={() => setJsonModalReport(null)}
        />
      )}
    </div>
  );
}
