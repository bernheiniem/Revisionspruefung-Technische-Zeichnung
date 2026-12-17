import React, { useMemo, useState } from 'react';
import {
  FileCode2,
  FileDown,
  FolderOpen,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { InspectionReport, ReportLifecycleStatus } from '../types/domain';
import { exportReportAsJson, exportReportAsPdf } from '../lib/exportReports';

interface ReportsDashboardProps {
  reports: InspectionReport[];
  activeReportId: string | null;
  onOpenReport: (reportId: string) => void;
  onNewComparison: () => void;
  onDeleteReport: (reportId: string) => void;
  onPreviewJson: (report: InspectionReport) => void;
}

const STATUS_LABELS: Record<ReportLifecycleStatus, string> = {
  local_analyzed: 'Lokal analysiert',
  ai_classified: 'KI klassifiziert',
  in_review: 'In Prüfung',
  approved: 'Freigegeben',
};

const RISK_LABELS: Record<string, string> = {
  low: 'Niedrig',
  medium: 'Mittel',
  high: 'Hoch',
  critical: 'Kritisch',
};

export const ReportsDashboard: React.FC<ReportsDashboardProps> = ({
  reports,
  activeReportId,
  onOpenReport,
  onNewComparison,
  onDeleteReport,
  onPreviewJson,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReportLifecycleStatus>('all');
  const [exportingId, setExportingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.projectCode.toLowerCase().includes(q) ||
        r.drawingA.fileName.toLowerCase().includes(q) ||
        r.drawingB.fileName.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [reports, query, statusFilter]);

  const counts = useMemo(() => {
    return {
      total: reports.length,
      approved: reports.filter((r) => r.status === 'approved').length,
      inReview: reports.filter((r) => r.status === 'in_review' || r.status === 'ai_classified').length,
      findingsTotal: reports.reduce((acc, r) => acc + r.findings.length, 0),
    };
  }, [reports]);

  const handlePdf = async (report: InspectionReport) => {
    setExportingId(report.id);
    try {
      await exportReportAsPdf(report);
    } finally {
      setExportingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Berichtsverwaltung</h1>
          <p className="text-sm text-slate-600 mt-1">
            Alle lokalen Zeichnungsanalysen, KI-Klassifizierungen und freigegebenen Prüfberichte im Überblick.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewComparison}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Neuer Zeichnungsvergleich
        </button>
      </div>

      {/* Flat Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Prüfberichte gesamt</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {counts.total}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Freigegeben</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {counts.approved}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Offen / In Prüfung</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {counts.inReview}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs font-medium text-slate-500">Klassifizierte Befunde</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {counts.findingsTotal}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Suche nach Titel, Projekt, Dateiname oder ID..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Alle' },
              { id: 'local_analyzed', label: 'Lokal analysiert' },
              { id: 'ai_classified', label: 'KI klassifiziert' },
              { id: 'in_review', label: 'In Prüfung' },
              { id: 'approved', label: 'Freigegeben' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === f.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reports Data Table / Empty State */}
      {filtered.length === 0 ? (
        <div className="border border-slate-200 bg-white rounded-lg p-12 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            {reports.length === 0
              ? 'Noch keine Prüfberichte vorhanden'
              : 'Keine Berichte für diese Filterkriterien'}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {reports.length === 0
              ? 'Starten Sie einen lokalen Zeichnungsvergleich mit zwei DXF-, PDF- oder Bilddateien, um Ihren ersten Prüfbericht zu erzeugen.'
              : 'Passen Sie Suchbegriff oder Statusfilter an.'}
          </p>
          {reports.length === 0 && (
            <button
              type="button"
              onClick={onNewComparison}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              Ersten Vergleich starten
            </button>
          )}
        </div>
      ) : (
        <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Prüfbericht &amp; Dateien</th>
                  <th className="py-3 px-4">Status &amp; Risiko</th>
                  <th className="py-3 px-4 text-right">Abweichung</th>
                  <th className="py-3 px-4 text-right">Befunde (Best. / Ges.)</th>
                  <th className="py-3 px-4">Aktualisiert</th>
                  <th className="py-3 px-4 text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((report) => {
                  const confirmed = report.findings.filter(
                    (f) => f.reviewStatus === 'confirmed'
                  ).length;
                  const isActive = report.id === activeReportId;
                  return (
                    <tr
                      key={report.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isActive ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={report.diffOverlayDataUrl}
                            alt={report.title}
                            className="w-16 h-11 object-cover border border-slate-200 rounded bg-white shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenReport(report.id)}
                              className="font-semibold text-slate-900 hover:text-blue-700 text-left truncate block max-w-xs"
                            >
                              {report.title}
                            </button>
                            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="font-mono">{report.id}</span>
                              {report.projectCode && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{report.projectCode}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[220px]">
                                {report.drawingA.fileName} vs. {report.drawingB.fileName}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-medium text-slate-900">
                          {STATUS_LABELS[report.status]}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {report.overallRisk
                            ? `Risiko: ${RISK_LABELS[report.overallRisk] ?? report.overallRisk}`
                            : 'Noch ohne KI-Bewertung'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800">
                        {report.localDiff.changePercent.toFixed(2)}%
                        <div className="text-[11px] text-slate-500">
                          {report.localDiff.regions.length} Regionen
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800">
                        {confirmed} / {report.findings.length}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {new Date(report.updatedAt).toLocaleString('de-DE', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenReport(report.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded transition-colors whitespace-nowrap"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Öffnen
                          </button>
                          <button
                            type="button"
                            onClick={() => onPreviewJson(report)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded transition-colors whitespace-nowrap"
                            title="Strukturiertes JSON anzeigen"
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                            JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => exportReportAsJson(report)}
                            className="px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded transition-colors whitespace-nowrap"
                            title="JSON herunterladen"
                          >
                            .json
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePdf(report)}
                            disabled={exportingId === report.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
                            title="PDF-Bericht exportieren"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            {exportingId === report.id ? 'PDF...' : 'PDF'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteReport(report.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors"
                            title="Bericht löschen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
