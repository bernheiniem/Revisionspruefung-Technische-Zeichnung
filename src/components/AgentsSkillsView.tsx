import React, { useState } from 'react';
import { Check, Edit3, Eye, EyeOff, Plus, Server, Trash2, X } from 'lucide-react';
import {
  AgentConfig,
  CustomModelConfig,
  CustomModelProvider,
  SkillDefinition,
} from '../types/domain';
import {
  createEntityId,
  getCustomModelApiKey,
  setCustomModelApiKey,
} from '../lib/eventStore';

interface AgentsSkillsViewProps {
  customModels: CustomModelConfig[];
  agents: AgentConfig[];
  skills: SkillDefinition[];
  onSaveCustomModel: (model: CustomModelConfig, apiKey: string, isNew: boolean) => void;
  onDeleteCustomModel: (id: string) => void;
  onSaveAgent: (agent: AgentConfig, isNew: boolean) => void;
  onDeleteAgent: (id: string) => void;
  onSaveSkill: (skill: SkillDefinition, isNew: boolean) => void;
  onDeleteSkill: (id: string) => void;
  onToggleSkillActive: (id: string, active: boolean) => void;
}

const SKILL_CATEGORIES: SkillDefinition['category'][] = [
  'Toleranzen',
  'Geometrie',
  'Normen & Unterlagen',
  'CAD-Struktur',
  'Fertigung',
];

export const AgentsSkillsView: React.FC<AgentsSkillsViewProps> = ({
  customModels,
  agents,
  skills,
  onSaveCustomModel,
  onDeleteCustomModel,
  onSaveAgent,
  onDeleteAgent,
  onSaveSkill,
  onDeleteSkill,
  onToggleSkillActive,
}) => {
  const [editingModel, setEditingModel] = useState<CustomModelConfig | null>(null);
  const [editingModelKey, setEditingModelKey] = useState('');
  const [showModelKey, setShowModelKey] = useState(false);
  const [isNewModel, setIsNewModel] = useState(false);
  const [testResult, setTestResult] = useState<{
    id: string;
    ok: boolean;
    message: string;
  } | null>(null);
  const [testingModelId, setTestingModelId] = useState<string | null>(null);

  const [editingAgent, setEditingAgent] = useState<AgentConfig | null>(null);
  const [isNewAgent, setIsNewAgent] = useState(false);
  const [focusAreasText, setFocusAreasText] = useState('');

  const [editingSkill, setEditingSkill] = useState<SkillDefinition | null>(null);
  const [isNewSkill, setIsNewSkill] = useState(false);
  const [checklistText, setChecklistText] = useState('');

  const startNewModel = () => {
    const now = new Date().toISOString();
    setEditingModel({
      id: createEntityId('mdl'),
      name: '',
      provider: 'openai-compatible',
      baseUrl: 'https://api.openai.com/v1/chat/completions',
      modelName: 'gpt-4o',
      createdAt: now,
      updatedAt: now,
    });
    setEditingModelKey('');
    setShowModelKey(false);
    setIsNewModel(true);
    setTestResult(null);
  };

  const startEditModel = (m: CustomModelConfig) => {
    setEditingModel({ ...m });
    setEditingModelKey(getCustomModelApiKey(m.id));
    setShowModelKey(false);
    setIsNewModel(false);
    setTestResult(null);
  };

  const submitModel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingModel || !editingModel.name.trim() || !editingModel.baseUrl.trim() || !editingModel.modelName.trim()) {
      return;
    }
    const saved: CustomModelConfig = {
      ...editingModel,
      name: editingModel.name.trim(),
      baseUrl: editingModel.baseUrl.trim(),
      modelName: editingModel.modelName.trim(),
      updatedAt: new Date().toISOString(),
    };
    setCustomModelApiKey(saved.id, editingModelKey);
    onSaveCustomModel(saved, editingModelKey, isNewModel);
    setEditingModel(null);
  };

  const handleTestConnection = async (
    id: string,
    provider: CustomModelProvider,
    baseUrl: string,
    modelName: string,
    apiKey: string
  ) => {
    setTestingModelId(id);
    setTestResult(null);
    try {
      const resp = await fetch('/api/test-custom-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, baseUrl, modelName, apiKey }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setTestResult({ id, ok: false, message: data.error || 'Verbindung fehlgeschlagen.' });
      } else {
        setTestResult({ id, ok: true, message: data.message || 'Verbindung erfolgreich.' });
      }
    } catch (err) {
      setTestResult({
        id,
        ok: false,
        message: err instanceof Error ? err.message : 'Netzwerkfehler beim Verbindungstest.',
      });
    } finally {
      setTestingModelId(null);
    }
  };

  const resolveModelLabel = (modelRef: string): string => {
    if (modelRef === 'gemini-4-hydrogen') return 'Gemini 4 Flash / Hydrogen';
    if (modelRef === 'gemini-3.5-flash-lite') return 'Gemini 3.5 Flash Lite';
    if (modelRef.startsWith('custom:')) {
      const cid = modelRef.slice('custom:'.length);
      const found = customModels.find((m) => m.id === cid);
      return found ? `${found.name} (${found.modelName})` : modelRef;
    }
    return modelRef;
  };

  const startNewAgent = () => {
    const now = new Date().toISOString();
    setEditingAgent({
      id: createEntityId('agt'),
      name: '',
      role: 'Technischer Prüf-Agent',
      model: 'gemini-4-hydrogen',
      systemPrompt:
        'Du bist ein präziser KI-Prüfingenieur für technische 2D-Zeichnungen. Bewerte Abweichungen anhand der aktiven Skills und geltenden Normunterlagen.',
      focusAreas: ['Maßtoleranzen', 'Geometrie'],
      createdAt: now,
      updatedAt: now,
    });
    setFocusAreasText('Maßtoleranzen, Geometrie');
    setIsNewAgent(true);
  };

  const startEditAgent = (a: AgentConfig) => {
    setEditingAgent({ ...a });
    setFocusAreasText(a.focusAreas.join(', '));
    setIsNewAgent(false);
  };

  const submitAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgent || !editingAgent.name.trim()) return;
    const focusAreas = focusAreasText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onSaveAgent(
      {
        ...editingAgent,
        focusAreas,
        updatedAt: new Date().toISOString(),
      },
      isNewAgent
    );
    setEditingAgent(null);
  };

  const startNewSkill = () => {
    const now = new Date().toISOString();
    setEditingSkill({
      id: createEntityId('skl'),
      name: '',
      category: 'Normen & Unterlagen',
      applicableDocuments: '',
      instructions: '',
      checklist: [''],
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    setChecklistText('');
    setIsNewSkill(true);
  };

  const startEditSkill = (s: SkillDefinition) => {
    setEditingSkill({ ...s });
    setChecklistText(s.checklist.join('\n'));
    setIsNewSkill(false);
  };

  const submitSkill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSkill || !editingSkill.name.trim()) return;
    const checklist = checklistText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    onSaveSkill(
      {
        ...editingSkill,
        checklist,
        updatedAt: new Date().toISOString(),
      },
      isNewSkill
    );
    setEditingSkill(null);
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          KI-Modelle, Agenten &amp; Fach-Skills
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Hinterlegen Sie eigene KI-Endpunkte (URL, API Key, Modellname), passen Sie System-Prompts Ihrer Prüfagenten an und definieren Sie wiederverwendbare Norm-Skills.
        </p>
      </div>

      {/* Section 1: Custom AI Models */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              01. Eigene KI-Modelle &amp; Endpunkte
            </h2>
            <p className="text-xs text-slate-500">
              OpenAI-kompatible Endpunkte (OpenAI, OpenRouter, Azure, vLLM, LM Studio) oder lokales Ollama. API Keys bleiben lokal im Browser und werden nicht in JSONL-Exports geschrieben.
            </p>
          </div>
          <button
            type="button"
            onClick={startNewModel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Eigenes Modell anlegen
          </button>
        </div>

        {editingModel && (
          <form
            onSubmit={submitModel}
            className="border border-blue-200 bg-white rounded-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {isNewModel
                  ? 'Eigenes KI-Modell hinterlegen'
                  : `Modell bearbeiten: ${editingModel.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingModel(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Anzeigename
                </label>
                <input
                  type="text"
                  required
                  value={editingModel.name}
                  onChange={(e) => setEditingModel({ ...editingModel, name: e.target.value })}
                  placeholder="z. B. Firmen-LLM GPT-4o oder Ollama Qwen-VL"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Protokoll / Anbieter
                </label>
                <select
                  value={editingModel.provider}
                  onChange={(e) => {
                    const prov = e.target.value as CustomModelProvider;
                    setEditingModel({
                      ...editingModel,
                      provider: prov,
                      baseUrl:
                        prov === 'ollama' &&
                        editingModel.baseUrl === 'https://api.openai.com/v1/chat/completions'
                          ? 'http://localhost:11434/api/chat'
                          : prov === 'openai-compatible' &&
                            editingModel.baseUrl === 'http://localhost:11434/api/chat'
                          ? 'https://api.openai.com/v1/chat/completions'
                          : editingModel.baseUrl,
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="openai-compatible">
                    OpenAI-kompatibel (Chat Completions + Vision)
                  </option>
                  <option value="ollama">Ollama Nativ (/api/chat)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Endpunkt-URL
                </label>
                <input
                  type="url"
                  required
                  value={editingModel.baseUrl}
                  onChange={(e) => setEditingModel({ ...editingModel, baseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1/chat/completions"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Modell-Name / ID (API-Parameter)
                </label>
                <input
                  type="text"
                  required
                  value={editingModel.modelName}
                  onChange={(e) => setEditingModel({ ...editingModel, modelName: e.target.value })}
                  placeholder="z. B. gpt-4o, claude-3-5-sonnet, qwen2.5-vl:7b"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                API Key (optional bei lokalem Ollama)
              </label>
              <div className="relative">
                <input
                  type={showModelKey ? 'text' : 'password'}
                  value={editingModelKey}
                  onChange={(e) => setEditingModelKey(e.target.value)}
                  placeholder="sk-... (wird ausschließlich lokal gespeichert)"
                  autoComplete="off"
                  className="w-full pl-3 pr-10 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowModelKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  title={showModelKey ? 'Verbergen' : 'Anzeigen'}
                >
                  {showModelKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {testResult && testResult.id === editingModel.id && (
              <div
                className={`px-3 py-2 rounded border text-xs ${
                  testResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {testResult.message}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={testingModelId === editingModel.id}
                onClick={() =>
                  handleTestConnection(
                    editingModel.id,
                    editingModel.provider,
                    editingModel.baseUrl,
                    editingModel.modelName,
                    editingModelKey
                  )
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                {testingModelId === editingModel.id ? 'Teste Verbindung...' : 'Verbindung testen'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingModel(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                >
                  <Check className="w-3.5 h-3.5" />
                  Modell speichern
                </button>
              </div>
            </div>
          </form>
        )}

        {customModels.length === 0 && !editingModel ? (
          <div className="border border-slate-200 bg-white rounded-lg p-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
            <div className="flex items-center gap-3">
              <Server className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Noch keine eigenen KI-Modelle hinterlegt. Standardmäßig stehen integrierte Gemini-Modelle bereit.
              </span>
            </div>
            <button
              type="button"
              onClick={startNewModel}
              className="text-blue-700 font-medium hover:underline whitespace-nowrap"
            >
              + Jetzt eigenes Modell hinzufügen
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {customModels.map((m) => {
              const hasKey = Boolean(getCustomModelApiKey(m.id));
              return (
                <div
                  key={m.id}
                  className="border border-slate-200 bg-white rounded-lg p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 truncate">{m.name}</h3>
                      <div className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                        {m.modelName} · {m.provider === 'ollama' ? 'Ollama' : 'OpenAI-kompatibel'}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-1 truncate">
                        {m.baseUrl}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditModel(m)}
                        className="p-1.5 text-slate-500 hover:text-blue-700 rounded hover:bg-slate-50"
                        title="Modell bearbeiten"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCustomModel(m.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-slate-50"
                        title="Modell löschen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {testResult && testResult.id === m.id && (
                    <div
                      className={`px-2.5 py-1.5 rounded border text-[11px] ${
                        testResult.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-red-50 border-red-200 text-red-900'
                      }`}
                    >
                      {testResult.message}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">
                      API Key: {hasKey ? 'Hinterlegt (lokal)' : 'Nicht gesetzt'}
                    </span>
                    <button
                      type="button"
                      disabled={testingModelId === m.id}
                      onClick={() =>
                        handleTestConnection(
                          m.id,
                          m.provider,
                          m.baseUrl,
                          m.modelName,
                          getCustomModelApiKey(m.id)
                        )
                      }
                      className="text-blue-700 font-medium hover:underline"
                    >
                      {testingModelId === m.id ? 'Teste...' : 'Verbindung testen'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Agents */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">02. Konfigurierte KI-Prüfagenten</h2>
            <p className="text-xs text-slate-500">
              System-Prompt, Modellwahl und Schwerpunkte werden direkt an die Auswertung übergeben.
            </p>
          </div>
          <button
            type="button"
            onClick={startNewAgent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Neuer Agent
          </button>
        </div>

        {editingAgent && (
          <form
            onSubmit={submitAgent}
            className="border border-blue-200 bg-white rounded-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {isNewAgent ? 'Neuen Prüfagenten anlegen' : `Agent bearbeiten: ${editingAgent.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingAgent(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Name des Agenten</label>
                <input
                  type="text"
                  required
                  value={editingAgent.name}
                  onChange={(e) => setEditingAgent({ ...editingAgent, name: e.target.value })}
                  placeholder="z. B. Schweißbaugruppen-Prüfer"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Rolle / Fachgebiet</label>
                <input
                  type="text"
                  value={editingAgent.role}
                  onChange={(e) => setEditingAgent({ ...editingAgent, role: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">KI-Modell</label>
                <select
                  value={editingAgent.model}
                  onChange={(e) =>
                    setEditingAgent({
                      ...editingAgent,
                      model: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-600"
                >
                  <optgroup label="Integrierte Gemini-Modelle">
                    <option value="gemini-4-hydrogen">Gemini 4 Flash / Hydrogen (Empfohlen)</option>
                    <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Schnell)</option>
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
                Individueller System Prompt
              </label>
              <textarea
                rows={4}
                required
                value={editingAgent.systemPrompt}
                onChange={(e) => setEditingAgent({ ...editingAgent, systemPrompt: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prüfschwerpunkte (kommagetrennt)
              </label>
              <input
                type="text"
                value={focusAreasText}
                onChange={(e) => setFocusAreasText(e.target.value)}
                placeholder="z. B. Passungen, Schweißsymbole, ISO-Normen"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingAgent(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                <Check className="w-3.5 h-3.5" />
                Agent speichern
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map((agent) => (
            <div
              key={agent.id}
              className="border border-slate-200 bg-white rounded-lg p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{agent.name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span>{agent.role}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{resolveModelLabel(agent.model)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditAgent(agent)}
                      className="p-1.5 text-slate-500 hover:text-blue-700 rounded hover:bg-slate-50"
                      title="Agent bearbeiten"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {agents.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteAgent(agent.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-slate-50"
                        title="Agent löschen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-slate-700 leading-relaxed line-clamp-4">
                  {agent.systemPrompt}
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
                Schwerpunkte: {agent.focusAreas.join(' · ') || 'Allgemein'}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Domain Skills */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              03. Fach-Skills &amp; geltende Unterlagen
            </h2>
            <p className="text-xs text-slate-500">
              Aktive Skills werden als fachliche Prüfrichtlinien und Normreferenzen bei der KI-Klassifizierung mitgegeben.
            </p>
          </div>
          <button
            type="button"
            onClick={startNewSkill}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Neuer Skill
          </button>
        </div>

        {editingSkill && (
          <form
            onSubmit={submitSkill}
            className="border border-blue-200 bg-white rounded-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {isNewSkill ? 'Neuen Skill erstellen' : `Skill bearbeiten: ${editingSkill.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSkill(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Skill-Bezeichnung</label>
                <input
                  type="text"
                  required
                  value={editingSkill.name}
                  onChange={(e) => setEditingSkill({ ...editingSkill, name: e.target.value })}
                  placeholder="z. B. Schweißnahtprüfung DIN EN ISO 2553"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fachkategorie</label>
                <select
                  value={editingSkill.category}
                  onChange={(e) =>
                    setEditingSkill({
                      ...editingSkill,
                      category: e.target.value as SkillDefinition['category'],
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-600"
                >
                  {SKILL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Geltende Unterlagen, Normen &amp; Werknormen
              </label>
              <input
                type="text"
                required
                value={editingSkill.applicableDocuments}
                onChange={(e) =>
                  setEditingSkill({ ...editingSkill, applicableDocuments: e.target.value })
                }
                placeholder="z. B. DIN EN ISO 2553 · DIN EN ISO 5817-B · Werksstandard WS-22"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prüfanweisung für die KI
              </label>
              <textarea
                rows={3}
                required
                value={editingSkill.instructions}
                onChange={(e) => setEditingSkill({ ...editingSkill, instructions: e.target.value })}
                placeholder="Beschreiben Sie exakt, worauf der Agent bei Abweichungen achten soll..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prüfpunkte / Checkliste (ein Punkt pro Zeile)
              </label>
              <textarea
                rows={3}
                value={checklistText}
                onChange={(e) => setChecklistText(e.target.value)}
                placeholder={'Toleranzklasse prüfen\nBezugselemente abgleichen'}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSkill(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                <Check className="w-3.5 h-3.5" />
                Skill speichern
              </button>
            </div>
          </form>
        )}

        <div className="border border-slate-200 bg-white rounded-lg divide-y divide-slate-200">
          {skills.map((skill) => (
            <div key={skill.id} className="p-4 flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleSkillActive(skill.id, !skill.active)}
                    className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                      skill.active
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-slate-100 border-slate-200 text-slate-500'
                    }`}
                  >
                    {skill.active ? 'Aktiv' : 'Inaktiv'}
                  </button>
                  <h3 className="text-sm font-semibold text-slate-900">{skill.name}</h3>
                  <span className="text-xs text-slate-500">
                    {skill.category} · {skill.applicableDocuments}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{skill.instructions}</p>
                {skill.checklist.length > 0 && (
                  <ul className="text-xs text-slate-500 list-disc list-inside space-y-0.5 pt-1">
                    {skill.checklist.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => startEditSkill(skill)}
                  className="p-1.5 text-slate-500 hover:text-blue-700 rounded hover:bg-slate-50"
                  title="Skill bearbeiten"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSkill(skill.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-slate-50"
                  title="Skill löschen"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
