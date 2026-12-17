import { jsPDF } from 'jspdf';
import { DomainEvent, InspectionReport } from '../types/domain';
import { renderAnnotatedDiffForAi } from './drawingEngine';
import { serializeEventsToJsonl } from './eventStore';

export function buildStructuredReportJson(report: InspectionReport) {
  const confirmed = report.findings.filter((f) => f.reviewStatus === 'confirmed').length;
  const rejected = report.findings.filter((f) => f.reviewStatus === 'rejected').length;
  const pending = report.findings.filter((f) => f.reviewStatus === 'pending').length;

  return {
    schemaVersion: '1.0',
    reportId: report.id,
    title: report.title,
    projectCode: report.projectCode,
    status: report.status,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
    drawings: {
      referenceA: {
        fileName: report.drawingA.fileName,
        format: report.drawingA.format,
        dimensionsPx: [report.drawingA.width, report.drawingA.height],
        dxfMeta: report.drawingA.dxfMeta ?? null,
      },
      revisionB: {
        fileName: report.drawingB.fileName,
        format: report.drawingB.format,
        dimensionsPx: [report.drawingB.width, report.drawingB.height],
        dxfMeta: report.drawingB.dxfMeta ?? null,
      },
    },
    localAnalysis: {
      changePercent: report.localDiff.changePercent,
      changedPixels: report.localDiff.changedPixels,
      removedPixelsA: report.localDiff.removedPixels,
      addedPixelsB: report.localDiff.addedPixels,
      modifiedPixels: report.localDiff.modifiedPixels,
      sensitivity: report.localDiff.sensitivity,
      regions: report.localDiff.regions,
      dxfVectorDiff: report.localDiff.dxfVectorDiff ?? null,
    },
    aiEvaluation: report.agentSnapshot
      ? {
          agent: report.agentSnapshot,
          assignedSkills: report.skillsSnapshot,
          overallRisk: report.overallRisk ?? null,
          checkedStandards: report.checkedStandards ?? [],
          summary: report.aiSummary ?? '',
        }
      : null,
    reviewSummary: {
      totalFindings: report.findings.length,
      confirmed,
      rejected,
      pending,
    },
    findings: report.findings,
  };
}

export function triggerFileDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportReportAsJson(report: InspectionReport): void {
  const structured = buildStructuredReportJson(report);
  const blob = new Blob([JSON.stringify(structured, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const safeTitle = report.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  triggerFileDownload(blob, `Pruefbericht_${safeTitle}_${report.id}.json`);
}

export async function exportLocalDiffPng(report: InspectionReport): Promise<void> {
  const annotated = await renderAnnotatedDiffForAi(
    report.diffOverlayDataUrl,
    report.localDiff.regions
  );
  const res = await fetch(annotated);
  const blob = await res.blob();
  const safeTitle = report.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  triggerFileDownload(blob, `Lokales_Diff_${safeTitle}.png`);
}

export function exportLocalDiffJson(report: InspectionReport): void {
  const payload = {
    reportId: report.id,
    title: report.title,
    drawingA: report.drawingA.fileName,
    drawingB: report.drawingB.fileName,
    localDiff: report.localDiff,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const safeTitle = report.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  triggerFileDownload(blob, `Lokale_Analyse_${safeTitle}.json`);
}

export function exportEventLogAsJsonl(events: DomainEvent[]): void {
  const jsonl = serializeEventsToJsonl(events);
  const blob = new Blob([jsonl], { type: 'application/x-ndjson;charset=utf-8' });
  const date = new Date().toISOString().slice(0, 10);
  triggerFileDownload(blob, `plandiff-events-${date}.jsonl`);
}

function pdfSafeText(text: string | undefined | null): string {
  if (!text) return '-';
  // Normalize special unicode symbols so standard jsPDF Helvetica renders cleanly
  return text
    .replace(/→/g, '->')
    .replace(/·/g, '|')
    .replace(/±/g, '+/-')
    .replace(/Ø/g, 'D')
    .replace(/ø/g, 'd')
    .replace(/[„“”]/g, '"')
    .replace(/[‚‘’]/g, "'");
}

const STATUS_LABEL: Record<string, string> = {
  confirmed: 'BESTÄTIGT',
  rejected: 'VERWORFEN',
  pending: 'OFFEN',
};

const RISK_LABEL: Record<string, string> = {
  low: 'Niedrig',
  medium: 'Mittel',
  high: 'Hoch',
  critical: 'Kritisch',
};

export async function exportReportAsPdf(report: InspectionReport): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 16) {
      doc.addPage();
      y = 16;
    }
  };

  // Header Banner
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFillColor(29, 78, 216); // Cobalt Accent
  doc.rect(0, 28, pageW, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('TECHNISCHER ZEICHNUNGS-PRÜFBERICHT', margin, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    pdfSafeText(`Bericht-ID: ${report.id}  |  Projekt: ${report.projectCode || 'Standard'}  |  Erstellt: ${new Date(report.createdAt).toLocaleString('de-DE')}`),
    margin,
    20
  );

  y = 38;

  // Report Title
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  const titleLines = doc.splitTextToSize(pdfSafeText(report.title), contentW);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 6 + 3;

  // Metadata Box: Drawing A & B
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentW, 24, 1.5, 1.5, 'FD');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('REFERENZZEICHNUNG A (ALT)', margin + 4, y + 6);
  doc.text('REVISIONSZEICHNUNG B (NEU)', margin + contentW / 2 + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafeText(report.drawingA.fileName), margin + 4, y + 12, { maxWidth: contentW / 2 - 8 });
  doc.text(pdfSafeText(report.drawingB.fileName), margin + contentW / 2 + 4, y + 12, {
    maxWidth: contentW / 2 - 8,
  });

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Format: ${report.drawingA.format.toUpperCase()} | ${report.drawingA.width}x${report.drawingA.height} px`,
    margin + 4,
    y + 19
  );
  doc.text(
    `Format: ${report.drawingB.format.toUpperCase()} | ${report.drawingB.width}x${report.drawingB.height} px`,
    margin + contentW / 2 + 4,
    y + 19
  );

  y += 30;

  // Local Analysis Metrics Strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Lokale Bild- & Vektoranalyse', margin, y);
  y += 4;

  const colW = contentW / 4;
  const metrics = [
    { label: 'Abweichung Gesamt', val: `${report.localDiff.changePercent}%` },
    { label: 'Entfernt (A - Rot)', val: `${report.localDiff.removedPixels.toLocaleString('de-DE')} px` },
    { label: 'Neu (B - Blau)', val: `${report.localDiff.addedPixels.toLocaleString('de-DE')} px` },
    { label: 'Diff-Regionen', val: `${report.localDiff.regions.length}` },
  ];

  metrics.forEach((m, i) => {
    const mx = margin + i * colW;
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 255, 255);
    doc.rect(mx, y, colW - 2, 14, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(m.label, mx + 3, y + 5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(m.val, mx + 3, y + 11);
  });

  y += 19;

  // Embedded Annotated Diff Image
  const annotatedImg = await renderAnnotatedDiffForAi(
    report.diffOverlayDataUrl,
    report.localDiff.regions
  );
  const imgH = (contentW * 1000) / 1400;
  ensureSpace(imgH + 14);

  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, contentW, imgH, 'D');
  doc.addImage(annotatedImg, 'PNG', margin + 0.5, y + 0.5, contentW - 1, imgH - 1);
  y += imgH + 4;

  // Color Legend under Image
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setFillColor(220, 38, 38);
  doc.rect(margin, y, 3, 3, 'F');
  doc.setTextColor(71, 85, 105);
  doc.text('Entfernt (nur Referenz A)', margin + 4.5, y + 2.6);

  doc.setFillColor(2, 132, 199);
  doc.rect(margin + 46, y, 3, 3, 'F');
  doc.text('Hinzugefügt (nur Revision B)', margin + 50.5, y + 2.6);

  doc.setFillColor(217, 119, 6);
  doc.rect(margin + 96, y, 3, 3, 'F');
  doc.text('Geändert / Überlagert', margin + 100.5, y + 2.6);

  y += 9;

  // AI Agent & Skills Evaluation
  ensureSpace(30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('2. KI-Bewertung, Agent & zugewiesene Skills', margin, y);
  y += 5;

  if (report.agentSnapshot) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const agentLine = `Agent: ${report.agentSnapshot.name} (${report.agentSnapshot.model})  |  Gesamtrisiko: ${RISK_LABEL[report.overallRisk ?? 'medium'] ?? 'Mittel'}`;
    doc.text(pdfSafeText(agentLine), margin, y);
    y += 4.5;

    if (report.skillsSnapshot.length > 0) {
      const skillsLine = `Zugewiesene Skills: ${report.skillsSnapshot.map((s) => `${s.name} [${s.applicableDocuments}]`).join(' ; ')}`;
      const skillLines = doc.splitTextToSize(pdfSafeText(skillsLine), contentW);
      doc.text(skillLines, margin, y);
      y += skillLines.length * 4 + 2;
    }
  }

  if (report.aiSummary) {
    const sumLines = doc.splitTextToSize(pdfSafeText(report.aiSummary), contentW - 6);
    ensureSpace(sumLines.length * 4.5 + 8);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentW, sumLines.length * 4.5 + 6, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sumLines, margin + 3, y + 5);
    y += sumLines.length * 4.5 + 10;
  }

  // Findings Section (Confirmed, Pending, Rejected, Manual)
  ensureSpace(16);
  const confirmedCount = report.findings.filter((f) => f.reviewStatus === 'confirmed').length;
  const rejectedCount = report.findings.filter((f) => f.reviewStatus === 'rejected').length;
  const pendingCount = report.findings.filter((f) => f.reviewStatus === 'pending').length;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `3. Klassifizierte Abweichungen (${report.findings.length} Gesamt: ${confirmedCount} Bestätigt, ${pendingCount} Offen, ${rejectedCount} Verworfen)`,
    margin,
    y
  );
  y += 6;

  if (report.findings.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Keine klassifizierten Abweichungen vorhanden.', margin, y);
    y += 8;
  } else {
    report.findings.forEach((f, idx) => {
      const descLines = doc.splitTextToSize(pdfSafeText(f.description), contentW - 8);
      const tolLines = doc.splitTextToSize(
        pdfSafeText(`Toleranz: ${f.toleranceImpact || '-'}  |  Geometrie: ${f.geometryImpact || '-'}`),
        contentW - 8
      );
      const stdLines = doc.splitTextToSize(
        pdfSafeText(`Unterlage/Norm: ${f.standardReference || '-'}  |  Empfehlung: ${f.recommendation || '-'}`),
        contentW - 8
      );
      const noteLines = f.reviewerNote
        ? doc.splitTextToSize(pdfSafeText(`Prüfer-Notiz: ${f.reviewerNote}`), contentW - 8)
        : [];

      const boxH =
        12 +
        descLines.length * 4 +
        tolLines.length * 4 +
        stdLines.length * 4 +
        (noteLines.length > 0 ? noteLines.length * 4 + 2 : 0) +
        4;

      ensureSpace(boxH + 4);

      doc.setDrawColor(226, 232, 240);
      doc.setFillColor(f.reviewStatus === 'rejected' ? 248 : 255, 250, 252);
      doc.roundedRect(margin, y, contentW, boxH, 1, 1, 'FD');

      // Title row
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      const head = `${idx + 1}. [${f.regionRef}] ${f.title}`;
      doc.text(pdfSafeText(head), margin + 4, y + 6, { maxWidth: contentW - 55 });

      // Status + Category right aligned
      doc.setFontSize(8);
      if (f.reviewStatus === 'confirmed') doc.setTextColor(22, 163, 74);
      else if (f.reviewStatus === 'rejected') doc.setTextColor(148, 163, 184);
      else doc.setTextColor(217, 119, 6);

      const statusBadge = `${STATUS_LABEL[f.reviewStatus] ?? 'OFFEN'} · ${f.category} · ${f.severity.toUpperCase()} (${f.source === 'manual' ? 'MANUELL' : 'KI'})`;
      doc.text(pdfSafeText(statusBadge), pageW - margin - 4, y + 6, { align: 'right' });

      let cy = y + 11.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(30, 41, 59);
      doc.text(descLines, margin + 4, cy);
      cy += descLines.length * 4;

      doc.setTextColor(71, 85, 105);
      doc.text(tolLines, margin + 4, cy);
      cy += tolLines.length * 4;

      doc.text(stdLines, margin + 4, cy);
      cy += stdLines.length * 4;

      if (noteLines.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(29, 78, 216);
        doc.text(noteLines, margin + 4, cy + 1);
      }

      y += boxH + 3.5;
    });
  }

  // Page Footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageH - 11, pageW - margin, pageH - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `PlanDiff Studio  |  Prüfbericht ${report.id}  |  Seite ${p} von ${totalPages}`,
      margin,
      pageH - 6.5
    );
  }

  const safeTitle = report.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  doc.save(`Pruefbericht_${safeTitle}_${report.id}.pdf`);
}
