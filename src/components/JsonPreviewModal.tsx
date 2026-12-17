import React, { useState } from 'react';
import { Check, Copy, Download, FileDown, X } from 'lucide-react';
import { InspectionReport } from '../types/domain';
import {
  buildStructuredReportJson,
  exportReportAsJson,
  exportReportAsPdf,
} from '../lib/exportReports';

interface JsonPreviewModalProps {
  report: InspectionReport;
  onClose: () => void;
}

export const JsonPreviewModal: React.FC<JsonPreviewModalProps> = ({ report, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  const jsonStr = JSON.stringify(buildStructuredReportJson(report), null, 2);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(jsonStr);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handlePdf = async () => {
    setPdfBusy(true);
    try {
      await exportReportAsPdf(report);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Strukturierter Prüfbericht (JSON)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {report.title} · {report.id}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Kopiert' : 'Kopieren'}
            </button>
            <button
              type="button"
              onClick={() => exportReportAsJson(report)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              JSON herunterladen
            </button>
            <button
              type="button"
              onClick={handlePdf}
              disabled={pdfBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              <FileDown className="w-3.5 h-3.5" />
              {pdfBusy ? 'Erstelle PDF...' : 'Als PDF exportieren'}
            </button>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 ml-1">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-900 text-slate-100 p-4">
          <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">
            {jsonStr}
          </pre>
        </div>
      </div>
    </div>
  );
};
