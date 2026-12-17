import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_GEMINI_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);

interface SkillPayload {
  id: string;
  name: string;
  category: string;
  applicableDocuments: string;
  instructions: string;
  checklist: string[];
}

interface CustomModelPayload {
  provider: 'openai-compatible' | 'ollama';
  baseUrl: string;
  modelName: string;
  apiKey?: string;
}

interface InspectRequestBody {
  title: string;
  drawingAName: string;
  drawingBName: string;
  drawingABase64: string;
  drawingBBase64: string;
  diffOverlayBase64: string;
  model?: string;
  customModel?: CustomModelPayload;
  systemPrompt: string;
  skills: SkillPayload[];
  localDiffSummary: {
    changePercent: number;
    addedPixels: number;
    removedPixels: number;
    modifiedPixels: number;
    regions: Array<{
      id: string;
      label: string;
      kind: string;
      bbox: number[];
      areaPercent: number;
    }>;
    dxfVectorDiff?: {
      addedLayers: string[];
      removedLayers: string[];
      addedTexts: string[];
      removedTexts: string[];
      entityCountDelta: number;
    };
  };
}

function stripDataUrlPrefix(dataUrl: string): { mimeType: string; data: string } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/png', data: dataUrl };
}

function ensureDataUrl(dataUrlOrBase64: string): string {
  if (dataUrlOrBase64.startsWith('data:')) return dataUrlOrBase64;
  return `data:image/png;base64,${dataUrlOrBase64}`;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY ist auf dem Server nicht konfiguriert.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function validateCustomEndpointUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Ungültige Endpunkt-URL für das benutzerdefinierte KI-Modell.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Endpunkt-URL muss mit http:// oder https:// beginnen.');
  }
  return parsed;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Die Antwort des KI-Modells enthielt kein gültiges JSON.');
  }
}

function extractCleanErrorInfo(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    const rawStatus =
      typeof rec.status === 'number'
        ? rec.status
        : typeof rec.statusCode === 'number'
        ? rec.statusCode
        : 500;
    const rawMsg =
      typeof rec.message === 'string' && rec.message
        ? rec.message
        : 'Unbekannter Fehler bei der KI-Anfrage.';
    const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    return { status, message: rawMsg };
  }
  return { status: 500, message: String(err || 'Unbekannter Serverfehler.') };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callCustomModel(
  custom: CustomModelPayload,
  systemPrompt: string,
  promptText: string,
  diffDataUrl: string,
  imgADataUrl: string,
  imgBDataUrl: string
) {
  const url = validateCustomEndpointUrl(custom.baseUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90000);

  const jsonInstruction =
    '\n\nAntworte AUSSCHLIESSLICH mit einem validen JSON-Objekt in genau dieser Struktur:\n' +
    '{\n' +
    '  "aiSummary": "string",\n' +
    '  "overallRisk": "low" | "medium" | "high" | "critical",\n' +
    '  "checkedStandards": ["string"],\n' +
    '  "findings": [\n' +
    '    {\n' +
    '      "regionRef": "R1 oder Global",\n' +
    '      "title": "string",\n' +
    '      "category": "Toleranz" | "Geometrie" | "Bemaßung" | "Normen & Unterlagen" | "Layer/CAD" | "Sonstiges",\n' +
    '      "severity": "kritisch" | "wesentlich" | "gering" | "hinweis",\n' +
    '      "description": "string",\n' +
    '      "toleranceImpact": "string",\n' +
    '      "geometryImpact": "string",\n' +
    '      "standardReference": "string",\n' +
    '      "recommendation": "string",\n' +
    '      "bbox": [0, 0, 100, 100]\n' +
    '    }\n' +
    '  ]\n' +
    '}';

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (custom.apiKey && custom.apiKey.trim()) {
      headers['Authorization'] = `Bearer ${custom.apiKey.trim()}`;
    }

    if (custom.provider === 'ollama') {
      const diffRaw = stripDataUrlPrefix(diffDataUrl).data;
      const aRaw = stripDataUrlPrefix(imgADataUrl).data;
      const bRaw = stripDataUrlPrefix(imgBDataUrl).data;

      const resp = await fetch(url.toString(), {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: custom.modelName,
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: promptText + jsonInstruction,
              images: [diffRaw, aRaw, bRaw],
            },
          ],
        }),
      });

      const text = await resp.text();
      if (!resp.ok) {
        throw new Error(`Ollama-Endpunkt (${resp.status}): ${text.slice(0, 260)}`);
      }
      const data = JSON.parse(text) as { message?: { content?: string }; response?: string };
      const content = data.message?.content ?? data.response ?? '';
      return extractJsonObject(content);
    }

    // OpenAI-compatible Chat Completions (supports OpenAI, OpenRouter, vLLM, LM Studio, Ollama /v1/chat/completions, Azure, etc.)
    const resp = await fetch(url.toString(), {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: custom.modelName,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: promptText + jsonInstruction },
              { type: 'image_url', image_url: { url: ensureDataUrl(diffDataUrl) } },
              { type: 'image_url', image_url: { url: ensureDataUrl(imgADataUrl) } },
              { type: 'image_url', image_url: { url: ensureDataUrl(imgBDataUrl) } },
            ],
          },
        ],
      }),
    });

    const text = await resp.text();
    if (!resp.ok) {
      throw new Error(`Benutzerdefiniertes Modell (${resp.status}): ${text.slice(0, 260)}`);
    }
    const data = JSON.parse(text) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    return extractJsonObject(content);
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/test-custom-model', async (req: Request, res: Response) => {
    try {
      const custom = req.body as CustomModelPayload;
      if (!custom || !custom.baseUrl || !custom.modelName) {
        res.status(400).json({ error: 'Endpunkt-URL und Modellname sind erforderlich.' });
        return;
      }
      const url = validateCustomEndpointUrl(custom.baseUrl);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (custom.apiKey && custom.apiKey.trim()) {
          headers['Authorization'] = `Bearer ${custom.apiKey.trim()}`;
        }

        const payload =
          custom.provider === 'ollama'
            ? {
                model: custom.modelName,
                stream: false,
                messages: [{ role: 'user', content: 'Antworte kurz mit: OK' }],
              }
            : {
                model: custom.modelName,
                max_tokens: 20,
                messages: [{ role: 'user', content: 'Reply briefly with: OK' }],
              };

        const resp = await fetch(url.toString(), {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify(payload),
        });

        const text = await resp.text();
        if (!resp.ok) {
          res.status(resp.status).json({
            error: `Verbindung fehlgeschlagen (${resp.status}): ${text.slice(0, 220)}`,
          });
          return;
        }
        res.json({ ok: true, message: `Modell "${custom.modelName}" erfolgreich erreicht.` });
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      const { status, message } = extractCleanErrorInfo(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/inspect-drawing', async (req: Request, res: Response) => {
    try {
      const body = req.body as InspectRequestBody;
      if (!body || !body.diffOverlayBase64 || !body.drawingABase64 || !body.drawingBBase64) {
        res.status(400).json({ error: 'Zeichnungsdaten (Referenz A, Revision B und Diff-Bild) fehlen.' });
        return;
      }

      const skillsContext =
        body.skills && body.skills.length > 0
          ? body.skills
              .map(
                (s, idx) =>
                  `[Skill ${idx + 1}: ${s.name} | Kategorie: ${s.category}]\n` +
                  `Geltende Unterlagen / Normen: ${s.applicableDocuments}\n` +
                  `Prüfanweisung: ${s.instructions}\n` +
                  `Prüfpunkte:\n${s.checklist.map((c) => `- ${c}`).join('\n')}`
              )
              .join('\n\n')
          : 'Keine spezifischen Zusatz-Skills zugewiesen. Allgemeine technische Zeichnungsprüfung anwenden.';

      const regionsText =
        body.localDiffSummary?.regions?.length > 0
          ? body.localDiffSummary.regions
              .map(
                (r) =>
                  `- ${r.id}: Typ=${r.kind}, Normierte BBox [x,y,w,h]=[${r.bbox.join(',')}], Flächenanteil=${r.areaPercent}%`
              )
              .join('\n')
          : 'Keine isolierten Regionen erkannt.';

      const dxfText = body.localDiffSummary?.dxfVectorDiff
        ? `\nDXF-Vektor-Metadaten-Abgleich:\n` +
          `- Entitäten-Delta: ${body.localDiffSummary.dxfVectorDiff.entityCountDelta}\n` +
          `- Neue Layer: ${body.localDiffSummary.dxfVectorDiff.addedLayers.join(', ') || 'keine'}\n` +
          `- Entfernte Layer: ${body.localDiffSummary.dxfVectorDiff.removedLayers.join(', ') || 'keine'}\n` +
          `- Neue Texte/Bemaßungen in B: ${body.localDiffSummary.dxfVectorDiff.addedTexts.join(' | ') || 'keine'}\n` +
          `- Entfernte Texte/Bemaßungen aus A: ${body.localDiffSummary.dxfVectorDiff.removedTexts.join(' | ') || 'keine'}`
        : '';

      const promptText =
        `Prüfauftrag: "${body.title}"\n` +
        `Referenzzeichnung A (Alt): ${body.drawingAName}\n` +
        `Revisionszeichnung B (Neu): ${body.drawingBName}\n\n` +
        `Ergebnis der lokalen Bildanalyse:\n` +
        `- Gesamte Abweichung: ${body.localDiffSummary.changePercent}%\n` +
        `- Entfernt (nur A, im Diff-Bild ROT): ${body.localDiffSummary.removedPixels} px\n` +
        `- Hinzugefügt (nur B, im Diff-Bild BLAU): ${body.localDiffSummary.addedPixels} px\n` +
        `- Geändert/Überlagert (im Diff-Bild ORANGE): ${body.localDiffSummary.modifiedPixels} px\n` +
        `Erkannte Diff-Regionen:\n${regionsText}\n${dxfText}\n\n` +
        `Zugewiesene Fach-Skills & geltende Unterlagen:\n${skillsContext}\n\n` +
        `Aufgabe:\n` +
        `Vergleiche die drei Bilder (1: Farblich markiertes Diff-Bild mit Regionsmarkern R1..Rn, 2: Referenzzeichnung A, 3: Revisionszeichnung B).\n` +
        `Klassifiziere jede relevante Abweichung hinsichtlich Toleranzen, Geometrie, Bemaßung und den in den Skills genannten geltenden Unterlagen.\n` +
        `Ordne Befunde nach Möglichkeit den erkannten Region-IDs (z. B. "R1", "R2") zu und gib die normierte Bounding-Box [x, y, w, h] im Bereich 0..1000 an.\n` +
        `Antworte ausschließlich im geforderten JSON-Schema auf Deutsch.`;

      // Route A: User-configured custom model endpoint
      if (body.customModel && body.customModel.baseUrl && body.customModel.modelName) {
        const result = await callCustomModel(
          body.customModel,
          body.systemPrompt,
          promptText,
          body.diffOverlayBase64,
          body.drawingABase64,
          body.drawingBBase64
        );
        res.json(result);
        return;
      }

      // Route B: Built-in Gemini Interactions API with retry & transient 503 failover
      const ai = getGeminiClient();
      const requestedModel =
        body.model && ALLOWED_GEMINI_MODELS.has(body.model) ? body.model : 'gemini-4-hydrogen';

      const diffImg = stripDataUrlPrefix(body.diffOverlayBase64);
      const imgA = stripDataUrlPrefix(body.drawingABase64);
      const imgB = stripDataUrlPrefix(body.drawingBBase64);

      const responseSchema = {
        type: 'object',
        properties: {
          aiSummary: {
            type: 'string',
            description: 'Kompakte fachliche Gesamtbewertung aller Änderungen in 2-4 Sätzen.',
          },
          overallRisk: {
            type: 'string',
            enum: ['low', 'medium', 'high', 'critical'],
            description: 'Gesamtrisikoeinschätzung der Zeichnungsrevision.',
          },
          checkedStandards: {
            type: 'array',
            items: { type: 'string' },
            description: 'Liste der tatsächlich geprüften Normen und geltenden Unterlagen aus den Skills.',
          },
          findings: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                regionRef: {
                  type: 'string',
                  description: 'Zugeordnete Region-ID (z. B. R1, R2) oder Global.',
                },
                title: {
                  type: 'string',
                  description: 'Kurzer, präziser Titel der Abweichung.',
                },
                category: {
                  type: 'string',
                  enum: [
                    'Toleranz',
                    'Geometrie',
                    'Bemaßung',
                    'Normen & Unterlagen',
                    'Layer/CAD',
                    'Sonstiges',
                  ],
                },
                severity: {
                  type: 'string',
                  enum: ['kritisch', 'wesentlich', 'gering', 'hinweis'],
                },
                description: {
                  type: 'string',
                  description: 'Detaillierte Beschreibung der festgestellten Änderung zwischen A und B.',
                },
                toleranceImpact: {
                  type: 'string',
                  description: 'Auswirkung auf Maß-, Form- oder Lagetoleranzen bzw. Passungen.',
                },
                geometryImpact: {
                  type: 'string',
                  description: 'Auswirkung auf Geometrie, Kontur, Bohrungsbild oder Montage.',
                },
                standardReference: {
                  type: 'string',
                  description: 'Bezug zu Skill / Norm / geltender Unterlage.',
                },
                recommendation: {
                  type: 'string',
                  description: 'Konkrete Prüfmaßnahme oder Freigabeempfehlung für den Ingenieur.',
                },
                bbox: {
                  type: 'array',
                  items: { type: 'number' },
                  description: 'Normierte Bounding Box [x, y, w, h] im Bereich 0..1000.',
                },
              },
              required: [
                'regionRef',
                'title',
                'category',
                'severity',
                'description',
                'toleranceImpact',
                'geometryImpact',
                'standardReference',
                'recommendation',
              ],
            },
          },
        },
        required: ['aiSummary', 'overallRisk', 'checkedStandards', 'findings'],
      };

      const runGemini = async (modelId: string) => {
        const thinkingLevel = modelId === 'gemini-4-hydrogen' ? 'low' : 'minimal';
        return ai.interactions.create({
          model: modelId,
          system_instruction: body.systemPrompt,
          generation_config: { thinking_level: thinkingLevel },
          input: [
            { type: 'image', mime_type: diffImg.mimeType, data: diffImg.data },
            { type: 'image', mime_type: imgA.mimeType, data: imgA.data },
            { type: 'image', mime_type: imgB.mimeType, data: imgB.data },
            { type: 'text', text: promptText },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: responseSchema,
          },
          store: false,
        });
      };

      let interaction;
      const modelsToTry =
        requestedModel === 'gemini-4-hydrogen'
          ? ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']
          : [requestedModel];

      let lastErr: unknown = null;
      for (const candidateModel of modelsToTry) {
        try {
          interaction = await runGemini(candidateModel);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const info = extractCleanErrorInfo(err);
          console.warn(`Gemini-Anfrage (${candidateModel}) fehlgeschlagen [${info.status}]: ${info.message}`);
          if (info.status === 503 || info.status === 429 || info.status === 502) {
            await sleep(600);
            continue;
          }
          break;
        }
      }

      if (!interaction) {
        throw lastErr ?? new Error('Keine Antwort vom Gemini-Dienst erhalten.');
      }

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Die KI-Antwort enthielt keine auswertbaren Strukturdaten.' });
        return;
      }

      const parsed = extractJsonObject(rawText);
      res.json(parsed);
    } catch (err) {
      const { status, message } = extractCleanErrorInfo(err);
      console.warn(`Inspektionsfehler [${status}]: ${message}`);
      res.status(status).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PlanDiff Studio Server läuft auf http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  const { message } = extractCleanErrorInfo(err);
  console.error('Server-Start fehlgeschlagen:', message);
  process.exit(1);
});
