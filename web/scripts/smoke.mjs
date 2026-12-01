import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const [, , address] = process.argv;
const local = !address;
const timeout = 45000;
const version = (await readFile(new URL('../VERSION', import.meta.url), 'utf8')).trim();
const ofd = await readFile(new URL('../tests/fixtures/smoke.ofd', import.meta.url));

function makePdf(description) {
  const content = `BT /F1 16 Tf 40 170 Td (InvoiceBox synthetic fixture ${description}) Tj 0 -24 Td (Total: 12.34) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 210] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const start = Buffer.byteLength(pdf);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  return Buffer.from(pdf + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

const pdf = { name: 'smoke-invoice.pdf', mimeType: 'application/pdf', buffer: makePdf('Alpha') };
const secondPdf = { ...pdf, buffer: makePdf('Beta') };
const ofdFile = { name: 'smoke-document.ofd', mimeType: 'application/octet-stream', buffer: ofd };

async function open(browser, url, setup = async () => {}) {
  const page = await browser.newPage({ acceptDownloads: true });
  page.setDefaultTimeout(timeout);
  await setup(page);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  await page.getByRole('heading', { name: '本次单据 0', exact: true }).waitFor();
  assert.equal((await page.locator('meta[name="app-version"]').getAttribute('content')), version);
  return page;
}

async function add(page, files, count) {
  await page.locator('input[type="file"]').setInputFiles(files);
  await page.getByRole('button', { name: /^添加文件 PDF/ }).waitFor();
  await page.getByRole('heading', { name: `本次单据 ${count}`, exact: true }).waitFor();
}

async function downloadPdf(page) {
  const pending = page.waitForEvent('download', { timeout });
  await page.getByRole('button', { name: '下载', exact: true }).click();
  const review = page.getByRole('dialog', { name: '导出前核对' });
  if (await review.isVisible()) {
    for (const box of await review.getByRole('checkbox').all()) await box.check();
    await review.getByRole('button', { name: /继续下载/ }).click();
  }
  const pdfDownload = await pending;
  const bytes = await readFile(await pdfDownload.path());
  assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
  assert(bytes.length > 1000);
}

async function mainFlow(browser, url, png) {
  const page = await open(browser, url);
  try {
    await add(page, [pdf, secondPdf, ofdFile], 3);
    await page.locator('.paper img').first().waitFor();
    await downloadPdf(page);
    await page.locator('input[type="file"]').setInputFiles([{ ...pdf, name: 'smoke-copy.pdf' }]);
    await page.getByText('内容相同，已跳过「smoke-copy.pdf」，保留「smoke-invoice.pdf」', { exact: true }).waitFor();
    await page.getByRole('heading', { name: '本次单据 3', exact: true }).waitFor();
    await add(page, [png], 4);
    await page.getByRole('button', { name: '清空', exact: true }).click();
    await page.getByRole('dialog', { name: '清空全部单据？' })
      .getByRole('button', { name: '清空单据', exact: true }).click();
    await page.getByRole('heading', { name: '本次单据 0', exact: true }).waitFor();
    await add(page, [pdf], 1);
    console.log('PASS: PDF/OFD/PNG, preview, download, deduplication, and clear/re-import');
  } finally {
    await page.close();
  }
}

let server, browser;
try {
  let url = address;
  if (local) {
    url = 'http://127.0.0.1:4179';
    server = spawn(process.execPath, ['scripts/dev.mjs'], {
      env: { ...process.env, INVOICEBOX_PORT: '4179' },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    for (let attempt = 0; ; attempt++) {
      if ((await fetch(url).catch(() => null))?.ok) break;
      if (attempt === 39 || server.exitCode !== null) throw new Error('本地站点启动失败');
      await delay(250);
    }
  } else {
    assert.equal(new URL(url).protocol, 'https:');
  }
  browser = await chromium.launch({ channel: process.env.INVOICEBOX_BROWSER || undefined });
  const canvas = await browser.newPage({ viewport: { width: 360, height: 130 } });
  await canvas.setContent('<h1>TEST INVOICE</h1><p>TEST TOTAL 12.34</p>');
  const png = { name: 'smoke-image.png', mimeType: 'image/png', buffer: await canvas.screenshot() };
  await canvas.close();
  await mainFlow(browser, url, png);
  if (local) {
    const denied = await open(browser, url, page => page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', {
        get() { throw new DOMException('Blocked in test', 'SecurityError'); },
      });
    }));
    await add(denied, [pdf], 1);
    await denied.close();
    console.log('PASS: Import with IndexedDB denied');

    const stalled = await open(browser, url, page => page.route('**/ocr/worker.min.js', route =>
      route.fulfill({ contentType: 'text/javascript', body: 'self.onmessage = () => {};' })));
    await stalled.locator('input[type="file"]').setInputFiles([png, ofdFile]);
    await stalled.getByText(/^未能自动识别：smoke-image\.png/).waitFor();
    await stalled.getByRole('heading', { name: '本次单据 2', exact: true }).waitFor();
    await stalled.getByRole('button', { name: /^添加文件 PDF/ }).waitFor();
    await stalled.close();
    console.log('PASS: Stalled OCR keeps the image and continues the batch');
  }
} finally {
  await browser?.close();
  server?.kill();
}
