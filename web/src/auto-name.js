// Display names are generated once on import; original names and files stay intact.
export function suggestedDisplayName(record, originalName, existingNames = []) {
  const original = String(originalName || '未命名单据');
  const extension = original.match(/\.[^.]+$/)?.[0] || '';
  const date = /^20\d{2}-\d{2}-\d{2}$/.test(record.date_start || '') ? record.date_start : '';
  const category = String(record.category || '').trim();
  const amount = Number(record.amount);
  const hasAmount = Number.isFinite(amount) && amount > 0;
  // With no useful extracted information, the original name is more informative.
  if (!date && (!category || category === '其他') && !hasAmount) return original;
  const parts = [];
  if (date) parts.push(date);
  if (category && category !== '其他') parts.push(category);
  if (hasAmount) parts.push(`${amount.toFixed(2)}元`);
  parts.push(category === '行程单' ? '附单' : '单据');
  const stem = parts.join('_').replace(/[\\/:*?"<>|]/g, '_');
  const used = new Set(existingNames.map(name => String(name).toLowerCase()));
  let result = stem + extension;
  for (let suffix = 2; used.has(result.toLowerCase()); suffix++) result = `${stem}_${suffix}${extension}`;
  return result;
}

// Preserve a manually edited name; only refresh names still managed by the app.
export function refreshAutoName(previous, updated, existingNames = []) {
  if (!previous.auto_display_name) return updated;
  if (updated.display_name !== previous.auto_display_name) return { ...updated, auto_display_name: '' };
  if (updated.category === previous.category && Number(updated.amount) === Number(previous.amount)) return updated;
  const name = suggestedDisplayName(updated, previous.original_name, existingNames);
  return { ...updated, display_name: name, auto_display_name: name };
}
