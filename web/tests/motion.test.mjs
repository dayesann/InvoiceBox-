import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  prefersReducedMotion,
  computePaperScale,
  classifyDropIntent,
  createNumberAnimator,
  onCardBeforeLeave
} from '../src/motion.js';

test('prefersReducedMotion reads matchMedia safely', () => {
  assert.equal(prefersReducedMotion(null), false);
  assert.equal(prefersReducedMotion({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(prefersReducedMotion({ matchMedia: () => ({ matches: false }) }), false);
});

test('computePaperScale keeps 1x on wide workspaces and scales cleanly on narrow viewports', () => {
  assert.equal(computePaperScale(1200), 1);
  assert.equal(computePaperScale(850), 1);
  assert.ok(computePaperScale(414, 24, 794) < 0.55);
  assert.ok(computePaperScale(414, 24, 794) > 0.45);
});

test('classifyDropIntent distinguishes link pairs from same-role reordering', () => {
  const role = item => (item.category === '行程单' ? 'attachment' : 'expense');
  const expense = { id: 'e1', category: '打车费' };
  const expense2 = { id: 'e2', category: '餐饮' };
  const trip = { id: 't1', category: '行程单' };
  assert.equal(classifyDropIntent(trip, expense, role), 'link');
  assert.equal(classifyDropIntent(expense, trip, role), 'link');
  assert.equal(classifyDropIntent(expense, expense2, role), 'sort');
  assert.equal(classifyDropIntent(expense, expense, role), 'none');
});

test('createNumberAnimator interpolates smoothly, supports interruption, and respects reduced motion', () => {
  let time = 0;
  let nextFrame = null;
  let value = 0;
  const animator = createNumberAnimator({
    getCurrent: () => value,
    setValue: v => { value = v; },
    duration: 200,
    raf: cb => { nextFrame = cb; return 1; },
    caf: () => { nextFrame = null; },
    now: () => time,
    isReduced: () => false
  });
  animator.updateTo(100);
  assert.ok(nextFrame);
  time = 100;
  nextFrame(100);
  const mid = value;
  assert.ok(mid > 50 && mid < 100);
  animator.updateTo(200);
  time = 300;
  nextFrame(300);
  assert.equal(value, 200);

  let instant = 0;
  const reduced = createNumberAnimator({
    getCurrent: () => instant,
    setValue: v => { instant = v; },
    duration: 200,
    isReduced: () => true
  });
  reduced.updateTo(42.5);
  assert.equal(instant, 42.5);
});

test('onCardBeforeLeave pins element coordinates before absolute removal', () => {
  const el = { offsetTop: 48, offsetLeft: 6, offsetWidth: 280, offsetHeight: 92, style: {} };
  onCardBeforeLeave(el);
  assert.deepEqual(el.style, { top: '48px', left: '6px', width: '280px', height: '92px' });
});

test('built web bundle and HTML wire motion directives and assets cleanly', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /assets\/motion\.css/);
  assert.match(html, /v-roll=/);
  assert.match(html, /@before-leave="onCardBeforeLeave"/);
});
