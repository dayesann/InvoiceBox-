const label = /发\s*票\s*号\s*码\s*[:：]?/u;
const digitalNumber = /^\d{20}$/;

// Match the number printed next to the label, even when a PDF or OFD stores
// the two objects far apart in its internal reading order.
export function positionedInvoiceNumber(boxes) {
  const matches = new Set();
  for (const left of boxes) {
    const normalized = left.text.normalize('NFKC');
    if (!label.test(normalized)) continue;
    const inline = normalized.match(/发\s*票\s*号\s*码\s*:\s*(\d{20})(?!\d)/u);
    if (inline) {
      matches.add(inline[1]);
      continue;
    }
    const candidates = boxes.filter(right => {
      const text = right.text.normalize('NFKC').replace(/\s/g, '');
      const gap = right.x - left.x - left.w;
      return digitalNumber.test(text) && right.x > left.x &&
        gap >= -left.h && gap <= left.h * 8 &&
        Math.abs(right.y - left.y) <= Math.max(left.h, right.h) * 0.55;
    });
    if (candidates.length === 1) matches.add(candidates[0].text.normalize('NFKC').replace(/\s/g, ''));
    if (candidates.length > 1) return '';
  }
  return matches.size === 1 ? [...matches][0] : '';
}
