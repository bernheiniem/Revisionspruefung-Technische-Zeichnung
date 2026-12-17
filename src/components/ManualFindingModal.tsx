import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  ClassificationFinding,
  DiffRegion,
  FindingCategory,
  FindingSeverity,
} from '../types/domain';
import { createEntityId } from '../lib/eventStore';

interface ManualFindingModalProps {
  regions: DiffRegion[];
  initialBbox?: [number, number, number, number] | null;
  onClose: () => void;
  onAdd: (finding: ClassificationFinding) => void;
}

const CATEGORIES: FindingCategory[] = [
  'Toleranz',
  'Geometrie',
  'Bemaßung',
  'Normen & Unterlagen',
  'Layer/CAD',
  'Sonstiges',
];

const SEVERITIES: FindingSeverity[] = ['kritisch', 'wesentlich', 'gering', 'hinweis'];

export const ManualFindingModal: React.FC<ManualFindingModalProps> = ({
  regions,
  initialBbox,
  onClose,
  onAdd,
}) => {
  const [regionRef, setRegionRef] = useState<string>(initialBbox ? 'Manuell' : regions[0]?.id ?? 'Manuell');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<FindingCategory>('Toleranz');
  const [severity, setSeverity] = useState<FindingSeverity>('wesentlich');
  const [description, setDescription] = useState('');
  const [toleranceImpact, setToleranceImpact] = useState('');
  const [geometryImpact, setGeometryImpact] = useState('');
  const [standardReference, setStandardReference] = useState('');
  const [recommendation, setRecommendation] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const matchedRegion = regions.find((r) => r.id === regionRef);
    const bbox = initialBbox ?? matchedRegion?.bbox;

    const finding: ClassificationFinding = {
      id: createEntityId('fnd'),
      regionRef,
      source: 'manual',
      title: title.trim(),
      category,
      severity,
      description: description.trim() || 'Manuell erfasste Abweichung.',
      toleranceImpact: toleranceImpact.trim() || 'Keine Angabe',
      geometryImpact: geometryImpact.trim() || 'Keine Angabe',
      standardReference: standardReference.trim() || 'Ingenieurprüfung',
      recommendation: recommendation.trim() || 'Prüfen und dokumentieren.',
      bbox,
      reviewStatus: 'confirmed',
      reviewedAt: new Date().toISOString(),
    };

    onAdd(finding);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Eigene Klassifizierung hinzufügen
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Manueller Befund wird direkt im Event-Log gespeichert und als bestätigt markiert.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {initialBbox && (
            <div className="px-3 py-2 bg-blue-50 border border-blue-200 rounded text-xs font-mono text-blue-800">
              Markierter Bereich auf Zeichnung: BBox [{initialBbox.join(', ')}]
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Region-Bezug</label>
              <select
                value={regionRef}
                onChange={(e) => setRegionRef(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
              >
                <option value="Manuell">Manuell / Global</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kategorie</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FindingCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Schweregrad</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as FindingSeverity)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white"
              >
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Kurztitel</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="z. B. Fehlende Lagetoleranz an Bohrung D18"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Beschreibung</label>
            <textarea
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Was hat sich zwischen Referenz A und Revision B verändert?"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Auswirkung auf Toleranzen
              </label>
              <input
                type="text"
                value={toleranceImpact}
                onChange={(e) => setToleranceImpact(e.target.value)}
                placeholder="z. B. Passung H7 nicht mehr eingehalten"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Auswirkung auf Geometrie
              </label>
              <input
                type="text"
                value={geometryImpact}
                onChange={(e) => setGeometryImpact(e.target.value)}
                placeholder="z. B. Lochkreis um 10 mm verschoben"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Norm / Geltende Unterlage
              </label>
              <input
                type="text"
                value={standardReference}
                onChange={(e) => setStandardReference(e.target.value)}
                placeholder="z. B. DIN ISO 2768-mK"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Empfehlung</label>
              <input
                type="text"
                value={recommendation}
                onChange={(e) => setRecommendation(e.target.value)}
                placeholder="z. B. Gegenstück prüfen und anpassen"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              Klassifizierung speichern
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
