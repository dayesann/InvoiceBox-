let cachedReportKey = '';
let cachedReportPngBytes = null;

function computeReportKey(sheet) {
  const inputs = [...sheet.querySelectorAll('input')].map(el => el.value).join('\u0001');
  return `${sheet.innerText}\u0002${inputs}`;
}

export function clearReportCache() {
  cachedReportKey = '';
  cachedReportPngBytes = null;
}

/** Add the report to the output document before its invoice pages are drawn. */
export async function appendReport(pdf, element, { render, duplex, printScaling }) {
  await document.fonts.ready;
  const preferences = pdf.catalog.getOrCreateViewerPreferences();
  preferences.setDuplex(duplex);
  preferences.setPrintScaling(printScaling);
  const sheets = [...element.querySelectorAll('.report-sheet')];
  const targets = sheets.length ? sheets : [element];
  if (targets.length === 1) {
    const key = computeReportKey(targets[0]);
    if (key === cachedReportKey && cachedReportPngBytes) {
      const image = await pdf.embedPng(cachedReportPngBytes);
      pdf.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
      return;
    }
  }
  for (const sheet of targets) {
    const canvas = await render(sheet, {
      scale: 300 / 96,
      backgroundColor: '#ffffff',
      ignoreElements(el) {
        if (!el || el === document.documentElement || el === document.body || el === document.head) return false;
        const tag = el.tagName;
        if (tag === 'STYLE' || tag === 'LINK' || tag === 'META' || tag === 'TITLE') return false;
        return !el.contains(sheet) && !sheet.contains(el);
      },
      onclone(doc) {
        const report = doc.querySelector('.report-paper');
        report.style.display = 'block';
        report.style.margin = '0';
        report.style.boxShadow = 'none';
        report.style.animation = 'none';
        report.style.opacity = '1';
        report.style.zoom = '1';
        report.style.transform = 'none';
      }
    });
    const pngDataUrl = canvas.toDataURL('image/png');
    if (targets.length === 1) {
      cachedReportKey = computeReportKey(sheet);
      cachedReportPngBytes = pngDataUrl;
    }
    const image = await pdf.embedPng(pngDataUrl);
    pdf.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
    canvas.width = 0;
    canvas.height = 0;
  }
}
