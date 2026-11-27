import { documentRole } from './matching.js';

function format(row) {
  return (row.original_name || '').match(/\.(pdf|ofd)$/i)?.[1].toLowerCase();
}

function invoiceNumber(row) {
  const number = String(row.invoice_number ?? '').normalize('NFKC').replace(/\s/g, '');
  // Legacy invoice numbers alone are not globally unique.
  return /^\d{20}$/.test(number) ? number : '';
}

function positiveAmount(row) {
  const amount = Number(row.amount);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
}

function byQuality(a, b) {
  return Number(Boolean(positiveAmount(b))) - Number(Boolean(positiveAmount(a))) ||
    Number(Boolean(invoiceNumber(b))) - Number(Boolean(invoiceNumber(a))) ||
    Number(Boolean(b.date_start)) - Number(Boolean(a.date_start)) ||
    Number(format(b) === 'pdf') - Number(format(a) === 'pdf') ||
    String(a.hash ?? a.id).localeCompare(String(b.hash ?? b.id));
}

function indexBy(rows, keyFor) {
  const index = new Map();
  for (const row of rows) {
    const key = keyFor(row);
    if (!key) continue;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(row);
  }
  return index.values();
}

export function selectInvoiceCopies(records, choices = new Map()) {
  const invoices = records.filter(row => documentRole(row) === 'expense');
  const groups = [];
  const used = new Set();
  const aliases = new Map();
  const add = (copies, evidence) => {
    const key = JSON.stringify(copies.map(row => row.id).sort());
    const ranked = [...copies].sort(byQuality);
    const choice = choices.get(key);
    const state = choice || (evidence === 'number' ? 'automatic' : 'pending');
    for (const copy of copies) used.add(copy.id);
    if (state !== 'separate') {
      for (const copy of ranked.slice(1)) aliases.set(copy.id, ranked[0].id);
    }
    groups.push({ key, copies: ranked, primary: ranked[0], evidence, state });
  };
  for (const copies of indexBy(invoices, invoiceNumber)) {
    if (copies.length > 1) add(copies, 'number');
  }
  const remaining = invoices.filter(row => !used.has(row.id) && format(row));
  for (const copies of indexBy(remaining, row => row.original_name.normalize('NFKC').toLowerCase().replace(/\.[^.]+$/, ''))) {
    if (copies.length !== 2 || format(copies[0]) === format(copies[1])) continue;
    const [a, b] = copies;
    if (invoiceNumber(a) && invoiceNumber(b) && invoiceNumber(a) !== invoiceNumber(b)) continue;
    if (positiveAmount(a) && positiveAmount(b) && positiveAmount(a) !== positiveAmount(b)) continue;
    add(copies, 'filename');
  }
  const active = records.filter(row => !aliases.has(row.id)).map(row => {
    if (!aliases.has(row.parent_id)) return row;
    return { ...row, parent_id: aliases.get(row.parent_id) };
  });
  return { active, groups };
}
