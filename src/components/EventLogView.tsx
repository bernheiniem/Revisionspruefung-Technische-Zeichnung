import React, { useMemo, useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { DomainEvent } from '../types/domain';
import { parseJsonlToEvents, serializeEventsToJsonl } from '../lib/eventStore';
import { exportEventLogAsJsonl } from '../lib/exportReports';

interface EventLogViewProps {
  events: DomainEvent[];
  onImportEvents: (events: DomainEvent[], mode: 'replace' | 'merge') => void;
  onResetToSeed: () => void;
}

export const EventLogView: React.FC<EventLogViewProps> = ({
  events,
  onImportEvents,
  onResetToSeed,
}) => {
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null);
  const [showRawJsonl, setShowRawJsonl] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const eventTypes = useMemo(() => {
    return Array.from(new Set(events.map((e) => e.type))).sort();
  }, [events]);

  const filtered = useMemo(() => {
    const list = typeFilter === 'all' ? events : events.filter((e) => e.type === typeFilter);
    return [...list].reverse();
  }, [events, typeFilter]);

  const rawJsonlText = useMemo(() => {
    // Truncate long base64 data URLs inside the visual preview only, while file export keeps full payload
    return events
      .map((e) =>
        JSON.stringify(e, (key, val) => {
          if (
            typeof val === 'string' &&
            val.startsWith('data:image/') &&
            val.length > 120 &&
            (key === 'previewDataUrl' || key === 'diffOverlayDataUrl')
          ) {
            return `${val.slice(0, 48)}...[base64:${val.length} chars]`;
          }
          return val;
        })
      )
      .join('\n');
  }, [events]);

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { events: parsed, errors } = parseJsonlToEvents(text);
      if (parsed.length === 0) {
        setFeedback({
          kind: 'err',
          message: errors[0] || 'Keine gültigen JSONL-Events in der Datei gefunden.',
        });
        return;
      }
      onImportEvents(parsed, importMode);
      setFeedback({
        kind: 'ok',
        message: `${parsed.length} Events aus "${file.name}" erfolgreich importiert (${
          importMode === 'replace' ? 'Zustand ersetzt' : 'zusammengeführt'
        })${errors.length > 0 ? `. ${errors.length} fehlerhafte Zeilen übersprungen.` : '.'}`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        message: err instanceof Error ? err.message : 'Fehler beim Lesen der JSONL-Datei.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Programmdaten &amp; Event-Log (JSONL)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Alle Zustände werden deterministisch über ein unveränderliches JSONL Event-Sourcing-Protokoll verwaltet. Sie können die vollständigen Programmdaten exportieren und jederzeit wieder importieren.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportEventLogAsJsonl(events)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            JSONL exportieren ({events.length})
          </button>
          <button
            type="button"
            onClick={onResetToSeed}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            Standarddaten laden
          </button>
        </div>
      </div>

      {/* Import Box */}
      <div className="border border-slate-200 bg-white rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">JSONL-Event-Log importieren</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Wählen Sie eine zuvor exportierte <span className="font-mono">.jsonl</span>-Datei, um Berichte, Agenten und Skills wiederherzustellen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className={`px-2.5 py-1 text-xs font-medium rounded ${
                importMode === 'replace' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Ersetzen
            </button>
            <button
              type="button"
              onClick={() => setImportMode('merge')}
              className={`px-2.5 py-1 text-xs font-medium rounded ${
                importMode === 'merge' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Zusammenführen
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".jsonl,.ndjson,.json,.txt"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            .jsonl Datei wählen
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Event-Typ:</label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 bg-white rounded-md font-mono"
          >
            <option value="all">Alle ({events.length})</option>
            {eventTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowRawJsonl((v) => !v)}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
        >
          {showRawJsonl ? 'Tabellenansicht' : 'Rohe JSONL-Zeilen anzeigen'}
        </button>
      </div>

      {showRawJsonl ? (
        <div className="border border-slate-200 bg-slate-900 text-slate-100 rounded-lg p-4 overflow-x-auto">
          <div className="text-xs text-slate-400 mb-2 font-mono">
            {serializeEventsToJsonl(events).length.toLocaleString('de-DE')} Bytes gesamt (Bilddaten in Vorschau gekürzt)
          </div>
          <pre className="text-xs font-mono leading-relaxed whitespace-pre">{rawJsonlText}</pre>
        </div>
      ) : (
        <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Zeitstempel</th>
                  <th className="py-2.5 px-4">Event-ID</th>
                  <th className="py-2.5 px-4">Typ</th>
                  <th className="py-2.5 px-4">Akteur</th>
                  <th className="py-2.5 px-4">Nutzdaten-Auszug</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((evt) => {
                  const summaryStr = JSON.stringify(evt.payload, (k, v) =>
                    k === 'previewDataUrl' || k === 'diffOverlayDataUrl' ? '[Bild]' : v
                  );
                  return (
                    <tr key={evt.eventId} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {new Date(evt.timestamp).toLocaleString('de-DE')}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {evt.eventId}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {evt.type}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">{evt.actor}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 max-w-md truncate">
                        {summaryStr}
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
