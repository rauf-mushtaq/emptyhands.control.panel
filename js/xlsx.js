// Reads an .xlsx spreadsheet in the browser (nothing is uploaded): returns each sheet's name and
// its cells as rows[r][c] (0-based) holding strings or numbers. Enough for Sensei's grading sheets.

// An .xlsx file is a zip of XML files: read the zip's directory, then inflate the XML entries.
async function unzip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('not an xlsx file');
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  const dec = new TextDecoder();
  const out = {};
  for (let n = 0; n < count && dv.getUint32(p, true) === 0x02014b50; n++) {
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const skip = nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + skip;
    if (!/\.(xml|rels)$/.test(name)) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = buf.subarray(start, start + size);
    out[name] = method === 0 ? dec.decode(data)
      : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  return out;
}

const colIndex = letters => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

export async function readXlsx(file) {
  const files = await unzip(new Uint8Array(await file.arrayBuffer()));
  const xml = name => (files[name] ? new DOMParser().parseFromString(files[name], 'application/xml') : null);
  const all = (node, tag) => (node ? [...node.getElementsByTagNameNS('*', tag)] : []);
  const strings = all(xml('xl/sharedStrings.xml'), 'si').map(si => all(si, 't').map(t => t.textContent).join(''));
  const rels = Object.fromEntries(all(xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return all(xml('xl/workbook.xml'), 'sheet').map(sheet => {
    const target = rels[sheet.getAttributeNS(R, 'id') || sheet.getAttribute('r:id')] || '';
    const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const rows = [];
    all(xml(path), 'c').forEach(c => {
      const m = /^([A-Z]+)(\d+)$/.exec(c.getAttribute('r') || '');
      if (!m) return;
      const t = c.getAttribute('t');
      const v = all(c, 'v')[0];
      let val = t === 'inlineStr' ? all(c, 't').map(x => x.textContent).join('') : v ? v.textContent : '';
      if (val === '') return;
      if (t === 's') val = strings[Number(val)] || '';
      else if (!t || t === 'n') val = Number(val);
      const r = Number(m[2]) - 1;
      (rows[r] = rows[r] || [])[colIndex(m[1])] = val;
    });
    return { name: sheet.getAttribute('name') || 'Sheet', rows };
  });
}
