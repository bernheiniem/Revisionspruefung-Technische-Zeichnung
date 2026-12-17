import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);

interface SkillPayload {
  id: string;
  name: string;
  category: string;
  applicableDocuments: string;
  instructions: string;
  checklist: string[];
}

interface InspectRequestBody {
  title: string;
  drawingAName: string;
  drawingBName: string;
  drawingABase64: string;
  drawingBBase64: string;
  diffOverlayBase64: string;
  model?: string;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/inspect-drawing', async (req: Request, res: Response) => {
    try {
      const body = req.body as InspectRequestBody;
      if (!body || !body.diffOverlayBase64 || !body.drawingABase64 || !body.drawingBBase64) {
        res.status(400).json({ error: 'Zeichnungsdaten (Referenz A, Revision B und Diff-Bild) fehlen.' });
        return;
      }

      const ai = getGeminiClient();
      const selectedModel =
        body.model && ALLOWED_MODELS.has(body.model) ? body.model : 'gemini-4-hydrogen';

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

      const diffImg = stripDataUrlPrefix(body.diffOverlayBase64);
      const imgA = stripDataUrlPrefix(body.drawingABase64);
      const imgB = stripDataUrlPrefix(body.drawingBBase64);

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

      const interaction = await ai.interactions.create({
        model: selectedModel,
        system_instruction: body.systemPrompt,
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

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Die KI-Antwort enthielt keine auswertbaren Strukturdaten.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unbekannter Serverfehler bei der KI-Prüfung.';
      console.error('Gemini inspection error:', err);
      const status =
        message.includes('PERMISSION_DENIED') || message.includes('403')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
          ? 429
          : message.includes('API_KEY_INVALID') || message.includes('400')
          ? 400
          : 500;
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
  console.error('Server-Start fehlgeschlagen:', err);
  process.exit(1);
});
