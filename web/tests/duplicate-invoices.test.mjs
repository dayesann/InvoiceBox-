import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionedInvoiceNumber } from '../src/invoice-number.js';
import { selectInvoiceCopies } from '../src/duplicate-invoices.js';
import { resolveAssociations } from '../src/matching.js';
import { invoiceNumberFromQr } from '../src/ofd-invoice-qr.js';

const number = '12345678901234567890';
const different = '12345678901234567891';

test('verified invoice QR fields supply the missing OFD number without using the filename', () => {
  const invoice_number = invoiceNumberFromQr(`01,32, ,${number},36.31,20261105, ,1AB4`);
  assert.equal(invoice_number, number);
  assert.equal(invoiceNumberFromQr(`https://example.com/?invoice=${number}`), '');
  assert.equal(invoiceNumberFromQr(`01,33, ,${number},36.31,20261105, ,1AB4`), '');
  assert.equal(invoiceNumberFromQr(`01,32, ,${number},,20261105, ,1AB4`), '');
  const pdf = { id: 'pdf', original_name: '发票.pdf', invoice_number: number, amount: 36.31 };
  const ofd = { id: 'ofd', original_name: '任意文件名.ofd', invoice_number, amount: 0 };
  const { active, groups } = selectInvoiceCopies([ofd, pdf]);
  assert.equal(groups[0].state, 'automatic');
  assert.equal(active[0], pdf);
});

test('a nearby invoice number is selected ahead of an unrelated long number', () => {
  const mark = { text: '发票号码：', x: 150, y: 11, w: 16, h: 3.2 };
  const right = { text: number, x: 170, y: 9.8, w: 32, h: 5 };
  const unrelated = { ...right, text: different, y: 72 };
  assert.equal(positionedInvoiceNumber([unrelated, right, mark]), number);
  assert.equal(positionedInvoiceNumber([mark, unrelated]), '');
  assert.equal(positionedInvoiceNumber([right]), '');
});

test('confirmed copies contribute one expense and one association candidate in either order', () => {
  const base = { category: '打车费', amount: 5, invoice_number: number };
  const ofd = { ...base, id: 'ofd', original_name: '批次-发票.ofd' };
  const pdf = { ...base, id: 'pdf', original_name: '批次-发票.pdf' };
  const distinct = { ...base, id: 'distinct', original_name: '其他-发票.pdf', invoice_number: different };
  const trip = { id: 'trip', original_name: '批次-行程单.pdf', category: '行程单', amount: 5 };
  const batch = [ofd, pdf, distinct, trip];
  for (const records of [batch, [...batch].reverse()]) {
    const { active, groups } = selectInvoiceCopies(records);
    assert.equal(groups[0].state, 'automatic');
    assert.equal(groups[0].primary.id, 'pdf');
    assert.equal(active.filter(row => row.category === '打车费').length, 2);
    assert.equal(resolveAssociations(active).find(row => row.id === 'trip').parent_id, 'pdf');
  }
});

test('a matching filename without matching numbers requires a decision', () => {
  const pdf = { id: 'pdf', original_name: '票.pdf', amount: 9, invoice_number: number };
  const ofd = { id: 'ofd', original_name: '票.ofd', amount: 0 };
  const { active, groups } = selectInvoiceCopies([ofd, pdf]);
  assert.equal(groups[0].state, 'pending');
  assert.equal(active[0].id, 'pdf');
  assert.equal(selectInvoiceCopies([ofd, pdf], new Map([[groups[0].key, 'merged']])).active.length, 1);
  assert.equal(selectInvoiceCopies([ofd, pdf], new Map([[groups[0].key, 'separate']])).active.length, 2);
  assert.equal(selectInvoiceCopies([{ ...ofd, invoice_number: different }, pdf]).groups.length, 0);
  assert.equal(selectInvoiceCopies([{ ...ofd, amount: 8 }, pdf]).groups.length, 0);
});
