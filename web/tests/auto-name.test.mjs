import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestedDisplayName, refreshAutoName } from '../src/auto-name.js';
import { resolveAssociations } from '../src/matching.js';

test('names use recognized information and avoid collisions without changing files', () => {
  const invoice = { category: '打车费', amount: 50, date_start: '2026-11-05' };
  assert.equal(suggestedDisplayName(invoice, 'invoice.pdf'), '2026-11-05_打车费_50.00元_单据.pdf');
  assert.equal(suggestedDisplayName(invoice, 'invoice.pdf', ['2026-11-05_打车费_50.00元_单据.pdf']), '2026-11-05_打车费_50.00元_单据_2.pdf');
  assert.equal(suggestedDisplayName({ category: '行程单', amount: 50 }, 'trip.pdf'), '行程单_50.00元_附单.pdf');
  assert.equal(suggestedDisplayName({ category: '其他', amount: 0 }, 'unknown.pdf'), 'unknown.pdf');
});

test('correcting category or amount updates only automatically managed names', () => {
  const old = { original_name: 'invoice.pdf', display_name: '2026-11-05_单据.pdf', auto_display_name: '2026-11-05_单据.pdf', category: '其他', amount: 0, date_start: '2026-11-05' };
  const updated = refreshAutoName(old, { ...old, category: '打车费', amount: 50 });
  assert.equal(updated.display_name, '2026-11-05_打车费_50.00元_单据.pdf');
  const custom = refreshAutoName(old, { ...old, category: '打车费', display_name: '我的发票.pdf' });
  assert.equal(custom.display_name, '我的发票.pdf');
  assert.equal(custom.auto_display_name, '');
});

test('organized display names do not replace the original matching evidence', () => {
  const input = [
    { id: 'a', category: '打车费', amount: 50, original_name: 'invoice.pdf' },
    { id: 'b', category: '打车费', amount: 50, original_name: '1-invoice.pdf' },
    { id: 'c', category: '行程单', amount: 50, original_name: 'trip.pdf' },
    { id: 'd', category: '行程单', amount: 50, original_name: '1-trip.pdf' },
  ].map(record => ({ ...record, display_name: suggestedDisplayName(record, record.original_name) }));
  const output = resolveAssociations(input);
  assert.equal(output.find(record => record.id === 'c').parent_id, 'a');
  assert.equal(output.find(record => record.id === 'd').parent_id, 'b');
  assert.equal(output.find(record => record.id === 'd').association_state, 'suggested');
});
