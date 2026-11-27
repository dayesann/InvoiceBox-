// Only accept the digital-invoice payload layout verified on the source
// documents. A random QR code or a long number alone is not invoice evidence.
export function invoiceNumberFromQr(payload) {
  const parts = String(payload ?? '').trim().split(',').map(field => field.trim());
  if (parts.length !== 8 || parts[0] !== '01' || parts[1] !== '32' ||
      parts[2] !== '' || !/^\d{20}$/.test(parts[3]) ||
      !/^\d{1,12}\.\d{2}$/.test(parts[4]) || !/^20\d{6}$/.test(parts[5]) ||
      parts[6] !== '' || !/^[A-Za-z0-9]{4}$/.test(parts[7])) return '';
  return parts[3];
}

function elements(doc, localName) {
  return Array.from(doc.getElementsByTagNameNS('*', localName));
}

function zipResourcePath(xmlPath, base, media) {
  const location = media.startsWith('/') ? media : xmlPath.slice(0, xmlPath.lastIndexOf('/') + 1) + (base ? base + '/' : '') + media;
  const segments = location.split('/').filter(Boolean);
  return segments.some(part => part === '..' || part === '.') ? '' : segments.join('/');
}

export async function readOfdQrNumber(zip, pageXml, decode) {
  const ids = new Set(pageXml.flatMap(doc => elements(doc, 'ImageObject').map(item => item.getAttribute('ResourceID'))));
  if (!ids.size) return '';
  const paths = new Set();
  for (const path of Object.keys(zip.files).filter(path => /(?:^|\/)(?:DocumentRes|PublicRes)\.xml$/i.test(path)).slice(0, 8)) {
    const doc = new DOMParser().parseFromString(await zip.files[path].async('string'), 'text/xml');
    const base = doc.documentElement.getAttribute('BaseLoc') || '';
    for (const item of elements(doc, 'MultiMedia')) {
      if (!ids.has(item.getAttribute('ID')) || item.getAttribute('Type') !== 'Image') continue;
      const media = elements(item, 'MediaFile')[0]?.textContent.trim() || '';
      if (/\.png$/i.test(media)) paths.add(zipResourcePath(path, base, media));
    }
  }
  const numbers = new Set();
  for (const path of [...paths].slice(0, 24)) {
    const entry = zip.files[path];
    if (!entry || entry.dir) continue;
    const bytes = await entry.async('uint8array');
    if (bytes.length < 24 || bytes.length > 1024 * 1024) continue;
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a) continue;
    const width = header.getUint32(16);
    const height = header.getUint32(20);
    if (width !== height || width < 29 || width > 1600) continue;
    try {
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(bitmap, 0, 0);
        const image = ctx.getImageData(0, 0, width, height);
        const number = invoiceNumberFromQr(decode(image.data, width, height)?.data);
        if (number) numbers.add(number);
      } finally {
        bitmap.close();
      }
    } catch {
      // Another embedded image may still contain a readable invoice QR.
    }
  }
  return numbers.size === 1 ? [...numbers][0] : '';
}
