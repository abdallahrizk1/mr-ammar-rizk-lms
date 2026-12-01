/**
 * Utilities for opening PDFs / answer keys externally in a new browser tab
 * and downloading PDF files safely with strict HTML entity escaping.
 */

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isDirectMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || (trimmed.startsWith('/') && trimmed !== '/#' && !trimmed.startsWith('//'));
}

export function buildPrintableDocumentHtml(title: string, pagesCount: number): string {
  const safeTitle = escapeHtml(title || 'ملف علمي');
  const totalPages = Math.max(1, Math.floor(Number(pagesCount) || 1));
  const safePages = Math.max(1, Math.min(totalPages, 12));

  const pagesHtml = Array.from({ length: safePages }, (_, idx) => {
    const pageNum = idx + 1;
    return `
      <section class="page">
        <header class="page-header">
          <span class="brand">منصة الأستاذ عمار رزق • العلوم والعلوم المتكاملة</span>
          <span class="page-num">صفحة ${pageNum} من ${totalPages}</span>
        </header>
        <div class="page-body">
          <h2>${safeTitle} — الجزء (${pageNum})</h2>
          <p class="lead">
            ملخص معتمد ومهيأ للطباعة والمراجعة من منصة الأستاذ عمار رزق.
          </p>
        </div>
        <footer class="page-footer">
          <span>جميع الحقوق محفوظة © منصة أ/ عمار رزق</span>
          <span>${safeTitle}</span>
        </footer>
      </section>
    `;
  }).join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} - منصة مستر عمار رزق</title>
  <style>
    * { box-sizing: border-box; font-family: 'Segoe UI', Tahoma, Arial, sans-serif; }
    body { margin: 0; background: #071719; color: #0f172a; padding: 16px; }
    .toolbar {
      position: sticky; top: 0; z-index: 20;
      max-width: 860px; margin: 0 auto 16px;
      background: #0d2628; color: #fff;
      border: 1px solid rgba(20,184,166,0.3);
      border-radius: 14px; padding: 12px 18px;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
    }
    .toolbar h1 { font-size: 15px; margin: 0; color: #6ee7b7; }
    .btn {
      background: #10b981; color: #fff; border: none; border-radius: 10px;
      padding: 8px 16px; font-weight: bold; font-size: 13px; cursor: pointer;
    }
    .page {
      max-width: 860px; margin: 0 auto 20px; background: #ffffff;
      border-radius: 16px; padding: 28px; box-shadow: 0 12px 30px rgba(0,0,0,0.35);
    }
    .page-header, .page-footer {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 12px; color: #64748b; padding-bottom: 10px; border-bottom: 1px solid #e2e8f0;
    }
    .page-footer { border-bottom: none; border-top: 1px solid #e2e8f0; padding-top: 12px; margin-top: 20px; }
    .brand { color: #0f766e; font-weight: bold; }
    h2 { font-size: 18px; color: #0f172a; margin: 18px 0 10px; }
    .lead { font-size: 14px; color: #334155; line-height: 1.8; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .page { box-shadow: none; page-break-after: always; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>📄 ${safeTitle} (${totalPages} صفحة)</h1>
    <button class="btn" onclick="window.print()">طباعة / حفظ كملف PDF</button>
  </div>
  ${pagesHtml}
</body>
</html>`;
}

export function openPdfExternally(title: string, pagesCount: number = 10, fileUrl?: string): void {
  if (typeof window === 'undefined') return;
  if (isDirectMediaUrl(fileUrl)) {
    const win = window.open(fileUrl!.trim(), '_blank', 'noopener,noreferrer');
    if (!win) {
      const a = document.createElement('a');
      a.href = fileUrl!.trim();
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    return;
  }

  const html = buildPrintableDocumentHtml(title, pagesCount);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function downloadPdfFile(title: string, pagesCount: number = 10, fileUrl?: string): void {
  if (typeof window === 'undefined') return;
  const cleanName = (title || 'document').replace(/[\\/:*?"<>|]/g, '-').trim() || 'document';

  if (isDirectMediaUrl(fileUrl)) {
    const a = document.createElement('a');
    a.href = fileUrl!.trim();
    a.download = cleanName.toLowerCase().endsWith('.pdf') ? cleanName : `${cleanName}.pdf`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }

  const html = buildPrintableDocumentHtml(title, pagesCount);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cleanName}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
