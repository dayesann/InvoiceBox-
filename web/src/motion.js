/**
 * Apple-grade motion utilities shared across InvoiceBox Web UI.
 * All time-based animations honor prefers-reduced-motion and support interruption.
 */

export function prefersReducedMotion(win = typeof window !== 'undefined' ? window : null) {
  try {
    return Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

/**
 * Compute responsive A4 sheet scale so preview pages fit narrow viewports without overflow.
 * Returns 1 when the workspace has room for a full 210mm (794px) sheet plus comfortable padding.
 */
export function computePaperScale(workspaceWidth, paddingPx = 40, sheetWidthPx = 794) {
  if (!Number.isFinite(workspaceWidth) || workspaceWidth <= 0) return 1;
  const available = Math.max(240, workspaceWidth - paddingPx);
  const scale = Math.min(1, available / sheetWidthPx);
  return Math.round(scale * 1000) / 1000;
}

/**
 * Determine drag-and-drop visual intent so users see whether a drop will link or reorder.
 */
export function classifyDropIntent(sourceRecord, targetRecord, documentRoleFn) {
  if (!sourceRecord || !targetRecord || sourceRecord.id === targetRecord.id) return 'none';
  const sourceRole = documentRoleFn(sourceRecord);
  const targetRole = documentRoleFn(targetRecord);
  if (sourceRole !== targetRole) return 'link';
  return 'sort';
}

/**
 * Create an interruptible cubic-out number animator backed by requestAnimationFrame.
 */
export function createNumberAnimator({
  getCurrent,
  setValue,
  duration = 280,
  raf = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame : null,
  caf = typeof cancelAnimationFrame !== 'undefined' ? cancelAnimationFrame : null,
  now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  isReduced = () => prefersReducedMotion()
}) {
  let frameId = 0;
  let current = Number(getCurrent()) || 0;
  let target = current;

  const stop = () => {
    if (frameId && caf) caf(frameId);
    frameId = 0;
  };

  const updateTo = nextValue => {
    const next = Number(nextValue) || 0;
    if (Math.abs(next - target) < 0.0001 && !frameId) {
      current = next;
      setValue(next);
      return;
    }
    target = next;
    if (isReduced() || !raf || duration <= 0) {
      stop();
      current = next;
      setValue(next);
      return;
    }
    const startValue = current;
    const delta = next - startValue;
    if (Math.abs(delta) < 0.0001) {
      stop();
      current = next;
      setValue(next);
      return;
    }
    stop();
    const startTime = now();
    const tick = timestamp => {
      const elapsed = Math.max(0, timestamp - startTime);
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      current = startValue + delta * eased;
      setValue(current);
      if (progress < 1) {
        frameId = raf(tick);
      } else {
        frameId = 0;
        current = target;
        setValue(target);
      }
    };
    frameId = raf(tick);
  };

  return { updateTo, stop };
}

/**
 * Vue directive `v-roll` that animates numeric text directly on the DOM node
 * without triggering parent component or TransitionGroup re-renders.
 */
export const rollNumberDirective = {
  mounted(el, binding) {
    const cfg = typeof binding.value === 'object' && binding.value !== null ? binding.value : { value: binding.value };
    const decimals = Number.isInteger(cfg.decimals) ? cfg.decimals : 0;
    const prefix = cfg.prefix || '';
    const format = v => {
      const num = decimals === 0 ? Math.round(v) : Number(v || 0);
      return prefix + num.toFixed(decimals);
    };
    const initial = Number(cfg.value) || 0;
    el.textContent = format(initial);
    let current = initial;
    el._ibRollTarget = initial;
    el._ibRollAnim = createNumberAnimator({
      getCurrent: () => current,
      setValue: v => {
        current = v;
        el.textContent = format(v);
      },
      duration: Number(cfg.duration) || 260
    });
  },
  updated(el, binding) {
    const cfg = typeof binding.value === 'object' && binding.value !== null ? binding.value : { value: binding.value };
    const next = Number(cfg.value) || 0;
    if (next === el._ibRollTarget) return;
    el._ibRollTarget = next;
    el._ibRollAnim?.updateTo(next);
  },
  unmounted(el) {
    el._ibRollAnim?.stop();
    el._ibRollAnim = null;
  }
};

/**
 * Pin leaving TransitionGroup card coordinates so surviving cards FLIP smoothly without jump.
 */
export function onCardBeforeLeave(el) {
  if (!el) return;
  el.style.top = `${el.offsetTop}px`;
  el.style.left = `${el.offsetLeft}px`;
  el.style.width = `${el.offsetWidth}px`;
  el.style.height = `${el.offsetHeight}px`;
}

/**
 * Sync an Apple-style sliding pill thumb inside a segmented control container.
 */
export function bindSegmentedThumb(container, activeSelector = '.seg-item.active', thumbSelector = '.seg-thumb') {
  if (!container) return () => {};
  const thumb = container.querySelector(thumbSelector);
  if (!thumb) return () => {};
  let initialized = false;
  let rafId = 0;

  const sync = (immediate = false) => {
    if (!container.isConnected) return;
    const active = container.querySelector(activeSelector);
    if (!active) {
      thumb.style.opacity = '0';
      return;
    }
    const x = active.offsetLeft;
    const w = active.offsetWidth;
    if (w <= 0) return;
    if (immediate || !initialized || prefersReducedMotion()) {
      thumb.classList.add('is-instant');
    } else {
      thumb.classList.remove('is-instant');
    }
    thumb.style.opacity = '1';
    thumb.style.width = `${w}px`;
    thumb.style.transform = `translate3d(${x}px, 0, 0)`;
    if (immediate || !initialized) {
      void thumb.offsetWidth;
      thumb.classList.remove('is-instant');
      initialized = true;
    }
  };

  const scheduleSync = (immediate = false) => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      sync(immediate);
    });
  };

  sync(true);

  const mutationObserver = new MutationObserver(() => scheduleSync(false));
  mutationObserver.observe(container, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'aria-selected']
  });

  const resizeObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => scheduleSync(true))
    : null;
  resizeObserver?.observe(container);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    mutationObserver.disconnect();
    resizeObserver?.disconnect();
  };
}

/**
 * Keep `.workspace` responsive paper scale variable `--ib-paper-zoom` synced without jank.
 */
export function bindWorkspacePaperScale(workspaceEl) {
  if (!workspaceEl) return () => {};
  let rafId = 0;
  const apply = () => {
    const pad = window.innerWidth <= 700 ? 24 : 56;
    const scale = computePaperScale(workspaceEl.clientWidth, pad, 794);
    workspaceEl.style.setProperty('--ib-paper-zoom', String(scale));
  };
  apply();
  const resizeObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          apply();
        });
      })
    : null;
  resizeObserver?.observe(workspaceEl);
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
  };
}

/**
 * Trigger a transient pulse/shake class cleanly and allow re-triggering.
 */
export function pulseClass(el, className, durationMs = 1400) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
  window.setTimeout(() => {
    el.classList.remove(className);
  }, durationMs);
}

/**
 * Render an Apple-style floating toast with crisp status icon and graceful exit animation.
 */
export function showMotionToast(message, type = 'warn', duration = 3000) {
  const box = document.getElementById('toastBox');
  if (!box) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ui-icon toast-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const paths = type === 'ok'
    ? ['M20 6 9 17l-5-5']
    : type === 'err'
      ? ['M18 6 6 18', 'm6 6 12 12']
      : ['M12 9v4', 'M12 17h.01', 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z'];
  for (const d of paths) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }

  const label = document.createElement('span');
  label.textContent = message;

  toast.append(svg, label);
  box.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('is-shown');
  });

  const active = [...box.querySelectorAll('.toast:not(.is-leaving)')];
  if (active.length > 4) {
    dismissToast(active[0]);
  }

  window.setTimeout(() => dismissToast(toast), duration);
}

function dismissToast(toast) {
  if (!toast || !toast.isConnected || toast.classList.contains('is-leaving')) return;
  if (prefersReducedMotion()) {
    toast.remove();
    return;
  }
  toast.classList.remove('is-shown');
  toast.classList.add('is-leaving');
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    toast.remove();
  };
  toast.addEventListener('transitionend', finish, { once: true });
  window.setTimeout(finish, 260);
}
