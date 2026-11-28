// Grading record sheets (Sensei panel): one sheet per grading, with each student's marks out of 5
// for Kihon, Kihon kicks, Kata, Kumite and Supplementary, their result and comments. Sensei can
// start a new sheet, edit any sheet, or import the Excel grading sheet (read in the browser).
import { $, esc, GRADES, toast, busy, todayKey, dateOf } from './common.js';
import { errorText } from './backend.js';
import { readXlsx } from './xlsx.js';
import { AREAS, RESULTS, MAX_MARK, MINIMUM, SYLLABUS, syllabusHTML } from './grading-data.js';
import { paperPages, resultsPages } from './paper.js';
import { makePdf } from './pdf.js';
import { QUESTIONS, QUESTION_NOTES } from './questions.js';


let ctx; // { api: () => api, students: () => [...], savedName: () => '' }

// Tapping a belt in the key fades everything else (tap it again to show all).
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sylbelt]');
  if (!b) return;
  const box = b.closest('.syl');
  const on = b.getAttribute('aria-pressed') !== 'true';
  box.querySelectorAll('[data-sylbelt]').forEach(x => x.setAttribute('aria-pressed', String(on && x === b)));
  box.querySelectorAll('.syl-t').forEach(t => t.classList.toggle('is-dim', on && !t.classList.contains('b-' + b.dataset.sylbelt)));
});
const gr = { list: [], open: null, dirty: false };

export function setupGradings(c) { ctx = c; }
document.querySelectorAll('.syl').forEach(el => { el.innerHTML = syllabusHTML(); });
export const gradingsDirty = () => !!(gr.open && gr.dirty);
export function setGradings(list) {
  gr.list = list;
  // Someone saved the open sheet (here or on another device): show the saved copy unless there are unsaved edits.
  if (gr.open && gr.open.id && !gr.dirty) {
    const g = list.find(x => x.id === gr.open.id);
    if (g) gr.open = structuredClone(g);
  }
  if (!$('#view-gradings').hidden) drawGradings();
}
export function drawGradings() { if (gr.open) drawEditor(); else drawList(); }

const students = () => ctx.students().filter(s => s.role === 'student');
const num = v => (typeof v === 'number' && !Number.isNaN(v) ? v : null);
const average = r => {
  const v = AREAS.map(a => num(r[a.key])).filter(x => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
// The belt a row is graded against: "Grading for" if set, else the student's belt now.
// The next belt up from a student's belt now (white → red → … → black belt → Nidan).
export const nextBelt = grade => { const k = Object.keys(GRADES); const i = k.indexOf(grade || 'none'); return i < 0 ? '' : k[Math.min(i + 1, k.length - 1)]; };
// The belt a row is graded for: "Grading for" if set, else the next belt up from the student's belt now.
const rowBelt = r => r.target || (r.uid ? nextBelt((students().find(x => x.id === r.uid) || {}).grade) : '');
const minFor = r => { const b = rowBelt(r); return b in MINIMUM ? MINIMUM[b] : null; };
// Green when a mark meets the minimum for the student's grade, red when it's below.
const band = (v, min) => (v === null || min === null ? '' : v >= min ? 's-hi' : 's-lo');
const MARK = v => Math.round(Math.min(MAX_MARK, Math.max(0, v)) * 2) / 2; // out of MAX_MARK, in halves
const fmt = v => (v === null ? '—' : (Math.round(v * 10) / 10).toString());
const monthDay = key => {
  if (!key) return { d: '?', m: 'No date' };
  const t = dateOf(key);
  return { d: t.getDate(), m: t.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) };
};
const resultCounts = rows => Object.keys(RESULTS).map(k => [k, rows.filter(r => r.result === k).length]).filter(([, n]) => n);

// ---- the list of grading sheets ----
function drawList() {
  $('#gr-list-view').hidden = false;
  $('#gr-edit').hidden = true;
  $('#gr-list').innerHTML = gr.list.length ? gr.list.map(g => {
    const rows = g.rows || [];
    const { d, m } = monthDay(g.date);
    return `<button type="button" class="card gr-card" data-gropen="${esc(g.id)}">
      <span class="gr-date"><b>${d}</b><small>${esc(m)}</small></span>
      <span class="gr-card-main">
        <span class="eyebrow">${g.type === 'mock' ? 'Mock grading' : 'Grading'}${g.examiner ? ' · ' + esc(g.examiner) : ''}</span>
        <b>${esc(g.title || 'Grading')}</b>${g.grades ? `<small>${esc(g.grades)}</small>` : ''}
        <span class="gr-chips"><span class="tag">${rows.length} student${rows.length === 1 ? '' : 's'}</span>${resultCounts(rows).map(([k, n]) => `<span class="tag r-${k}">${n} ${RESULTS[k].toLowerCase()}</span>`).join('')}</span>
      </span>
      <span class="gr-go" aria-hidden="true">›</span></button>`;
  }).join('') : '<div class="empty"><span aria-hidden="true">段</span><p>No grading sheets yet. Start a new grading, or import your Excel grading sheet.</p></div>';
}
$('#gr-list').addEventListener('click', e => {
  const b = e.target.closest('[data-gropen]');
  const g = b && gr.list.find(x => x.id === b.dataset.gropen);
  if (g) openGrading(g);
});
// A student's row on a sheet, ready for marks.
const blankRow = s => ({ uid: s ? s.id : '', name: s ? s.name : '', target: s ? nextBelt(s.grade) : '', result: '', comments: '', attendance: '', time: '' });
const byName = list => [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
// A new sheet starts with every student on it, so Sensei only fills in the marks.
$('#gr-new').addEventListener('click', () => {
  openGrading({
    date: todayKey(), title: '', grades: '', type: 'final', examiner: ctx.savedName(), assistant: '', overall: '',
    rows: byName(students()).map(blankRow),
  });
  if (gr.open.rows.length) markDirty();
});

function openGrading(g) {
  gr.open = structuredClone(g);
  gr.dirty = false;
  drawEditor();
  scrollTo(0, 0);
}
function closeGrading() {
  if (gr.dirty && !confirm('Leave this grading sheet without saving your changes?')) return;
  gr.open = null;
  gr.dirty = false;
  drawList();
  scrollTo(0, 0);
}
$('#gr-back').addEventListener('click', closeGrading);
addEventListener('beforeunload', e => { if (gradingsDirty()) e.preventDefault(); });

// ---- one grading sheet ----
function drawEditor() {
  const g = gr.open;
  $('#gr-list-view').hidden = true;
  $('#gr-edit').hidden = false;
  const f = $('#gr-form');
  for (const k of ['date', 'title', 'grades', 'examiner', 'assistant']) if (document.activeElement !== f[k]) f[k].value = g[k] || '';
  f.type.value = g.type === 'mock' ? 'mock' : 'final';
  if (document.activeElement !== $('#gr-overall')) $('#gr-overall').value = g.overall || '';
  $('#gr-title').textContent = g.title || (g.id ? 'Grading' : 'New grading');
  $('#gr-delete').hidden = !g.id;
  drawShare();
  drawRows();
  drawStatus();
}
function drawStatus() {
  $('#gr-status').textContent = gr.dirty ? 'Unsaved changes' : gr.open.id ? 'Saved' : '';
  $('#gr-save').disabled = !gr.dirty;
}
function markDirty() { gr.dirty = true; drawStatus(); }

function rowHTML(r, i) {
  const s = r.uid && students().find(x => x.id === r.uid);
  const avg = average(r);
  const min = minFor(r);
  return `<tr data-i="${i}">
    <td data-th="Student" class="gr-name">
      ${r.uid ? `<b>${esc(r.name)}</b>${s ? `<small>Now: ${esc(GRADES[s.grade] || 'No belt')}</small>` : ''}`
        : `<input data-f="name" value="${esc(r.name || '')}" maxlength="80" placeholder="Student’s name" aria-label="Student’s name">`}
      <small class="gr-min">${min === null ? 'Set “Grading for” to see the minimum' : `Minimum ${min} in each area`}</small>
      <label class="gr-target"><span>Grading for</span><select data-f="target"><option value="">—</option>${Object.entries(GRADES).filter(([k]) => k !== 'none').map(([k, v]) => `<option value="${k}"${rowBelt(r) === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
    </td>
    ${AREAS.map(a => {
      const v = num(r[a.key]);
      return `<td data-th="${a.short}" class="gr-s"><input class="gr-score ${band(v, min)}" data-f="${a.key}" type="number" inputmode="decimal" min="0" max="${MAX_MARK}" step="0.5" value="${v === null ? '' : v}" aria-label="${esc(a.label)} mark${r.name ? ' for ' + esc(r.name) : ''}, out of ${MAX_MARK}"></td>`;
    }).join('')}
    <td data-th="Average" class="gr-avg">${avgHTML(r, avg, min)}</td>
    <td data-th="Result"><select class="gr-result r-${esc(r.result || 'none')}" data-f="result" aria-label="Result"><option value="">—</option>${Object.entries(RESULTS).map(([k, v]) => `<option value="${k}"${r.result === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
    <td data-th="Comments" class="gr-comments"><textarea data-f="comments" rows="2" maxlength="600" placeholder="Comments for the student">${esc(r.comments || '')}</textarea></td>
    <td data-th="More" class="gr-more"><input data-f="attendance" maxlength="40" value="${esc(r.attendance || '')}" placeholder="Attendance" aria-label="Attendance"><input data-f="time" maxlength="40" value="${esc(r.time || '')}" placeholder="Grading time" aria-label="Grading time"></td>
    <td class="gr-del no-print"><button type="button" class="linkish danger" data-grdel="${i}" aria-label="Remove ${esc(r.name || 'this student')} from the sheet" title="Remove from the sheet">×</button></td>
  </tr>`;
}
function avgHTML(r, avg, min) {
  const low = min === null ? [] : AREAS.filter(a => num(r[a.key]) !== null && num(r[a.key]) < min).map(a => a.label);
  return `<span class="${band(avg, min)}">${fmt(avg)}</span>${low.length ? `<small class="gr-low">Below ${min} in ${low.join(', ')}</small>` : ''}`;
}
// Re-colour one row's marks (after a mark or its "Grading for" belt changes).
function paintRow(tr, r) {
  const min = minFor(r);
  tr.querySelectorAll('input.gr-score').forEach(i => { i.className = 'gr-score ' + band(num(r[i.dataset.f]), min); });
  $('.gr-avg', tr).innerHTML = avgHTML(r, average(r), min);
  const m = $('.gr-min', tr);
  if (m) m.textContent = min === null ? 'Set “Grading for” to see the minimum' : `Minimum ${min} in each area`;
}
// Students in belt order: lowest grade at the top, black belt and Nidan at the bottom (by name within
// a belt). Uses the belt they're on now; someone not in the app goes by the belt they're grading for.
const BELT_ORDER = Object.keys(GRADES);
function gradeRank(r) {
  const s = r.uid && students().find(x => x.id === r.uid);
  if (s) return Math.max(0, BELT_ORDER.indexOf(s.grade || 'none'));
  const t = BELT_ORDER.indexOf(r.target || '');
  return t > 0 ? t - 1 : BELT_ORDER.length;
}
function sortRows(rows) {
  return rows.map((r, i) => ({ r, i })).sort((a, b) => gradeRank(a.r) - gradeRank(b.r)
    || (a.r.name && b.r.name ? a.r.name.localeCompare(b.r.name) : a.i - b.i)).map(x => x.r);
}
function drawRows() {
  gr.open.rows = sortRows(gr.open.rows);
  const rows = gr.open.rows;
  const counts = resultCounts(rows);
  $('#gr-count').textContent = `· ${rows.length}${counts.length ? ' · ' + counts.map(([k, n]) => `${n} ${RESULTS[k].toLowerCase()}`).join(', ') : ''}`;
  $('#gr-rows').innerHTML = rows.length ? rows.map(rowHTML).join('')
    : '<tr><td colspan="11" class="muted">No students on this sheet yet. Add them below.</td></tr>';
  const taken = new Set(rows.map(r => r.uid).filter(Boolean));
  $('#gr-add-student').innerHTML = '<option value="">Choose a student…</option>'
    + students().filter(s => !taken.has(s.id)).sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .map(s => `<option value="${esc(s.id)}">${esc(s.name)} · ${esc(GRADES[s.grade] || 'No belt')}</option>`).join('')
    + '<option value="__other">Someone not in the app…</option>';
}

$('#gr-rows').addEventListener('input', e => {
  const tr = e.target.closest('tr[data-i]');
  const f = e.target.dataset.f;
  if (!tr || !f) return;
  const row = gr.open.rows[Number(tr.dataset.i)];
  if (AREAS.some(a => a.key === f)) {
    let raw = e.target.value.trim();
    // Marks can't go above 4: anything higher is put back to 4 as it's typed.
    if (raw !== '' && Number(raw) > MAX_MARK) { e.target.value = raw = String(MAX_MARK); toast(`Marks are out of ${MAX_MARK}, so the highest is ${MAX_MARK}`); }
    const v = raw === '' ? NaN : Number(raw);
    row[f] = Number.isNaN(v) ? null : MARK(v);
    paintRow(tr, row);
  } else {
    row[f] = e.target.value;
    if (f === 'target') paintRow(tr, row);
    if (f === 'result') { e.target.className = 'gr-result r-' + (row.result || 'none'); drawRowsCount(); }
  }
  markDirty();
});
$('#gr-rows').addEventListener('change', e => {
  if (e.target.classList.contains('gr-score')) {
    const v = num(gr.open.rows[Number(e.target.closest('tr').dataset.i)][e.target.dataset.f]);
    const shown = v === null ? '' : String(v);
    if (e.target.value.trim() !== shown) {
      if (e.target.value.trim() !== '') toast(`Marks are out of ${MAX_MARK}, in halves: saved as ${shown}`);
      e.target.value = shown;
    }
  } if (e.target.dataset.f === 'result' || e.target.dataset.f === 'target') e.target.dispatchEvent(new Event('input', { bubbles: true })); });
function drawRowsCount() {
  const rows = gr.open.rows;
  const counts = resultCounts(rows);
  $('#gr-count').textContent = `· ${rows.length}${counts.length ? ' · ' + counts.map(([k, n]) => `${n} ${RESULTS[k].toLowerCase()}`).join(', ') : ''}`;
}
$('#gr-rows').addEventListener('click', e => {
  const b = e.target.closest('[data-grdel]');
  if (!b) return;
  const r = gr.open.rows[Number(b.dataset.grdel)];
  if (!confirm(`Remove ${r.name || 'this student'} from the sheet?`)) return;
  gr.open.rows.splice(Number(b.dataset.grdel), 1);
  drawRows();
  markDirty();
});
$('#gr-add').addEventListener('click', () => {
  const v = $('#gr-add-student').value;
  if (!v) return toast('Choose a student to add', 'bad');
  const s = v !== '__other' && students().find(x => x.id === v);
  gr.open.rows.push(blankRow(s));
  drawRows();
  markDirty();
  const last = $('#gr-rows tr:last-child');
  const focus = last && ($('input[data-f=name]', last) || $('input.gr-score', last));
  if (focus) focus.focus();
});
// Add every student who isn't on the sheet yet (e.g. on an imported or older sheet).
$('#gr-add-all').addEventListener('click', () => {
  const taken = new Set(gr.open.rows.map(r => r.uid).filter(Boolean));
  const missing = byName(students().filter(s => !taken.has(s.id)));
  if (!missing.length) return toast('Everyone is already on this sheet');
  gr.open.rows.push(...missing.map(blankRow));
  drawRows();
  markDirty();
  toast(`${missing.length} student${missing.length === 1 ? '' : 's'} added`);
});
$('#gr-form').addEventListener('input', e => {
  const f = e.target.name;
  if (!f) return;
  gr.open[f] = e.target.value;
  if (f === 'title') $('#gr-title').textContent = e.target.value || 'Grading';
  markDirty();
});
$('#gr-form').addEventListener('submit', e => e.preventDefault());
$('#gr-overall').addEventListener('input', e => { gr.open.overall = e.target.value; markDirty(); });

// Saves the open sheet; if its results are shared, the students' copies are updated too.
async function saveSheet(quiet) {
  const g = gr.open;
  if (!g.date) { toast('Please put the date of the grading', 'bad'); $('#gr-form').date.focus(); return false; }
  const rows = g.rows
    .map(r => ({ ...r, name: (r.name || '').trim() }))
    .filter(r => r.name || AREAS.some(a => num(r[a.key]) !== null) || r.comments);
  if (rows.some(r => !r.name)) { toast('Please put a name for every student on the sheet', 'bad'); return false; }
  const data = {
    date: g.date, title: (g.title || '').trim(), grades: (g.grades || '').trim(), type: g.type === 'mock' ? 'mock' : 'final',
    examiner: (g.examiner || '').trim(), assistant: (g.assistant || '').trim(), overall: (g.overall || '').trim(),
    rows: rows.map(r => ({
      uid: r.uid || '', name: r.name, target: rowBelt(r), result: r.result || '', comments: (r.comments || '').trim(),
      attendance: (r.attendance || '').trim(), time: (r.time || '').trim(),
      ...Object.fromEntries(AREAS.map(a => [a.key, num(r[a.key])])),
    })),
  };
  data.shared = !!g.shared;
  data.sharedAt = g.sharedAt || 0;
  try {
    const id = await ctx.api().saveGrading(g.id || null, data);
    gr.open = { ...data, id };
    if (data.shared) await ctx.api().shareResults(id, resultsFor(gr.open));
    gr.dirty = false;
    drawEditor();
    if (!quiet) toast(data.shared ? 'Saved, and students’ results updated' : 'Grading sheet saved');
    return true;
  } catch (err) { toast(errorText(err), 'bad'); return false; }
}
$('#gr-save').addEventListener('click', e => busy(e.currentTarget, () => saveSheet()).then(() => { if (gr.open) drawStatus(); }));

// ---- sharing results with students ----
// What each student sees in My gradings: only their own marks, result and comments.
function resultsFor(g) {
  return g.rows.filter(r => r.uid).map(r => ({
    uid: r.uid, date: g.date, title: g.title || '', grades: g.grades || '', type: g.type,
    belt: rowBelt(r), min: minFor(r), result: r.result || '', comments: r.comments || '', average: average(r), outOf: MAX_MARK,
    marks: Object.fromEntries(AREAS.map(a => [a.key, num(r[a.key])])),
  }));
}
function drawShare() {
  const g = gr.open;
  const linked = g.rows.filter(r => r.uid).length;
  const notIn = g.rows.length - linked;
  const when = g.sharedAt ? new Date(g.sharedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '';
  $('#gr-share-status').textContent = g.shared
    ? `Shared with ${linked} student${linked === 1 ? '' : 's'}${when ? ' on ' + when : ''}. They see their own marks, result and comments under My gradings, and changes you save update it.`
    : `Not shared yet. When you share, each student sees only their own marks, result and comments under My gradings in their app.${notIn ? ` ${notIn} on this sheet ${notIn === 1 ? 'isn’t' : 'aren’t'} in the app, so ${notIn === 1 ? 'they won’t' : 'they won’t'} see it.` : ''}`;
  $('#gr-share-btn').textContent = g.shared ? 'Update shared results' : 'Share results with students';
  $('#gr-unshare').hidden = !g.shared;
  $('#gr-share').classList.toggle('is-shared', !!g.shared);
}
$('#gr-share-btn').addEventListener('click', e => busy(e.currentTarget, async () => {
  const g = gr.open;
  const n = g.rows.filter(r => r.uid).length;
  if (!n) return toast('No students on this sheet have the app, so there’s no one to share with.', 'bad');
  if (!g.shared && !confirm(`Share these results with ${n} student${n === 1 ? '' : 's'}? Each one sees only their own marks, result and comments.`)) return;
  const wasShared = g.shared;
  g.shared = true;
  g.sharedAt = Date.now();
  if (!(await saveSheet(true))) { g.shared = wasShared; return; }
  toast(`Results shared with ${n} student${n === 1 ? '' : 's'}`);
}).then(() => { if (gr.open) { drawShare(); drawStatus(); } }));
$('#gr-unshare').addEventListener('click', async () => {
  const g = gr.open;
  if (!confirm('Stop sharing these results? Students won’t see them in their app any more.')) return;
  try {
    await ctx.api().unshareResults(g.id);
    g.shared = false;
    g.sharedAt = 0;
    if (await saveSheet(true)) toast('Results are no longer shared');
  } catch (err) { toast(errorText(err), 'bad'); }
});
$('#gr-delete').addEventListener('click', async () => {
  const g = gr.open;
  if (!g.id || !confirm(`Delete the grading sheet “${g.title || 'Grading'}” for everyone? This can’t be undone.`)) return;
  try {
    if (g.shared) await ctx.api().unshareResults(g.id);
    await ctx.api().deleteGrading(g.id);
    gr.open = null; gr.dirty = false;
    drawList();
    toast('Grading sheet deleted');
  } catch (err) { toast(errorText(err), 'bad'); }
});
// ---- printing: the marking sheet (boxes for notes) and the results ----
// On computers it prints from here. On iPad and iPhone a web app added to the home screen can't open
// the print screen, so it makes a PDF instead and hands it to the Share menu, which has Print.
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// What the printouts need: each row with the belt it's graded for, its minimum and average.
const forPrint = g => ({
  date: g.date || '', title: g.title || '', grades: g.grades || '', type: g.type, examiner: g.examiner || '', assistant: g.assistant || '', overall: g.overall || '',
  rows: g.rows.map(r => ({ name: r.name || '', belt: rowBelt(r), min: minFor(r), average: average(r), result: r.result || '', comments: r.comments || '',
    ...Object.fromEntries(AREAS.map(a => [a.key, num(r[a.key])])) })),
});
let pdfFile = null;
async function printSheet(kind, btn) {
  const g = forPrint(gr.open);
  const pages = kind === 'results' ? resultsPages(g) : paperPages(g);
  if (!isIOS) {
    const paper = $('#gr-paper');
    paper.innerHTML = pages.map(p => `<section class="pp-page">${p}</section>`).join('');
    paper.hidden = false;
    document.body.classList.add('printing-paper');
    const logos = [...paper.querySelectorAll('img')].filter(img => !img.complete);
    await Promise.all(logos.map(img => new Promise(r => { img.onload = img.onerror = r; })));
    print();
    return;
  }
  const what = kind === 'results' ? 'Grading results' : 'Grading marking sheet';
  await busy(btn, async () => {
    try {
      pdfFile = await makePdf(pages, `${what} ${g.date || ''}`.trim() + '.pdf');
    } catch (err) { console.warn(err); pdfFile = null; toast('Couldn’t make the PDF. Please check your connection and try again.', 'bad'); return; }
    $('#pdf-title').textContent = what + ' is ready';
    $('#pdf-dialog').showModal();
  });
}
$('#gr-print').addEventListener('click', e => printSheet('results', e.currentTarget));
$('#gr-paper-print').addEventListener('click', e => printSheet('paper', e.currentTarget));
// The Share menu has to open straight from a tap, so the PDF is made first and this button shares it.
$('#pdf-share').addEventListener('click', async () => {
  if (!pdfFile) return;
  try {
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
      await navigator.share({ files: [pdfFile], title: pdfFile.name.replace(/\.pdf$/, '') });
      $('#pdf-dialog').close();
    } else {
      // No Share menu: open the PDF, which can be printed or saved from there.
      open(URL.createObjectURL(pdfFile), '_blank');
    }
  } catch (err) { if (err.name !== 'AbortError') { console.warn(err); toast('Couldn’t open the Share menu. Please try again.', 'bad'); } }
});

addEventListener('afterprint', () => {
  if (!document.body.classList.contains('printing-paper')) return;
  document.body.classList.remove('printing-paper');
  $('#gr-paper').hidden = true;
  $('#gr-paper').classList.remove('is-portrait');
});
// Printing (button or the browser's own Print): show the guidelines and let comments grow to fit.
let guideWas = false;
addEventListener('beforeprint', () => {
  if ($('#gr-edit').hidden) return;
  guideWas = $('.gr-guide').open;
  $('.gr-guide').open = true;
  // Textareas can't grow on paper, so print each one's text as plain text instead.
  document.querySelectorAll('#gr-edit .gr-print-text').forEach(d => d.remove());
  document.querySelectorAll('#gr-edit textarea').forEach(t => {
    const d = document.createElement('div');
    d.className = 'gr-print-text';
    d.textContent = t.value;
    t.after(d);
  });
});
addEventListener('afterprint', () => {
  if ($('#gr-edit').hidden) return;
  $('.gr-guide').open = guideWas;
  document.querySelectorAll('#gr-edit .gr-print-text').forEach(d => d.remove());
});

// ---- importing the Excel grading sheet ----
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function parseDate(text) {
  const m = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/.exec(text || '');
  if (!m || MONTHS.indexOf(m[2].toLowerCase()) < 0) return '';
  const p = n => String(n).padStart(2, '0');
  return `${m[3]}-${p(MONTHS.indexOf(m[2].toLowerCase()) + 1)}-${p(m[1])}`;
}
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

// One sheet of the workbook → a grading, or null if it has no students on it.
export function parseSheet({ name, rows }) {
  const text = (r, c) => clean((rows[r] || [])[c]);
  const width = r => (rows[r] || []).length;
  const find = re => {
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < width(r); c++) if (re.test(text(r, c))) return [r, c];
    return null;
  };
  const after = at => { if (!at) return ''; for (let c = at[1] + 1; c < width(at[0]); c++) if (text(at[0], c)) return text(at[0], c); return ''; };
  const head = find(/name\(s\)|student.*name/i);
  if (!head) return null;
  const hr = head[0];
  const lr = hr + 1; // the group labels: Kihon …, Kihon Kicks, Kata, Kumite, Supplementary, Result
  const colOf = (r, re) => { for (let c = 0; c < width(r); c++) if (re.test(text(r, c))) return c; return -1; };
  const resultC = colOf(lr, /result/i);
  const commentsC = colOf(hr, /comment/i);
  const attendanceC = colOf(hr, /attendance/i);
  const timeC = colOf(hr, /time/i);
  const area = [];
  let cur = null;
  for (let c = 0; c < (resultC > 0 ? resultC : Math.max(width(lr), width(hr))); c++) {
    const l = text(lr, c);
    if (l) cur = /kick/i.test(l) ? 'kicks' : /kihon/i.test(l) ? 'kihon' : /kata/i.test(l) ? 'kata' : /kumite/i.test(l) ? 'kumite' : /supp/i.test(l) ? 'supp' : null;
    area[c] = cur;
  }
  const out = [];
  for (let r = lr + 1; r < rows.length; r++) {
    if (find(/results guidelines/i) && r >= find(/results guidelines/i)[0]) break;
    let name = '';
    for (let c = head[1]; c <= head[1] + 1; c++) { const v = (rows[r] || [])[c]; if (typeof v === 'string' && clean(v)) { name = clean(v); break; } }
    if (!name) continue;
    const row = { uid: '', name, target: '', comments: '', attendance: '', time: '' };
    AREAS.forEach(a => {
      row[a.key] = null;
      for (let c = 0; c < area.length; c++) {
        const v = (rows[r] || [])[c];
        if (area[c] === a.key && typeof v === 'number') { row[a.key] = v; break; }
      }
    });
    const res = text(r, resultC).toUpperCase();
    row.result = RESULTS[res] ? res : { PASS: 'P', MERIT: 'M', DISTINCTION: 'D', FAIL: 'F' }[res] || '';
    if (commentsC >= 0) row.comments = text(r, commentsC);
    if (attendanceC >= 0) row.attendance = text(r, attendanceC);
    if (timeC >= 0) row.time = text(r, timeC);
    out.push(row);
  }
  if (!out.length) return null;
  const typeAt = find(/type of grading/i);
  const overallAt = find(/overall comments/i);
  const overall = [];
  if (overallAt) for (let r = overallAt[0] + 1; r < rows.length; r++) if (text(r, overallAt[1])) overall.push(text(r, overallAt[1]));
  const dateAt = find(/^date\b/i);
  return {
    date: parseDate(dateAt ? text(dateAt[0], dateAt[1]) + ' ' + after(dateAt) : ''),
    title: clean(name),
    grades: typeAt ? text(typeAt[0], typeAt[1]).replace(/\s*-?\s*type of grading:?\s*$/i, '').replace(/\s-\s/g, ' – ') : '',
    type: /mock/i.test(after(typeAt)) ? 'mock' : 'final',
    examiner: after(find(/grading examiner/i)),
    assistant: after(find(/assistant examiner/i)),
    overall: overall.join('\n'),
    rows: out,
  };
}
// Link each imported name to the student's account when the names match.
function linkStudents(g) {
  const key = s => clean(s).toLowerCase();
  const byName = new Map(students().map(s => [key(s.name), s]));
  g.rows.forEach(r => { const s = byName.get(key(r.name)); if (s) { r.uid = s.id; r.name = s.name; if (!r.target) r.target = nextBelt(s.grade); } });
  return g;
}
$('#gr-import').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let found;
  try {
    found = (await readXlsx(file)).map(parseSheet).filter(Boolean).map(linkStudents);
  } catch (err) {
    console.warn(err);
    return toast('Couldn’t read that file. Please choose the Excel (.xlsx) grading sheet.', 'bad');
  }
  if (!found.length) return toast('No students found in that spreadsheet.', 'bad');
  const lines = found.map(g => {
    const linked = g.rows.filter(r => r.uid).length;
    const again = gr.list.some(x => x.date === g.date && x.title === g.title) ? ' (you already have this one: it will be added again)' : '';
    return `• ${g.title}: ${g.rows.length} student${g.rows.length === 1 ? '' : 's'}${g.date ? ', ' + dateOf(g.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}, ${linked} matched to their app account${again}`;
  });
  if (!confirm(`Import ${found.length === 1 ? 'this grading sheet' : `these ${found.length} grading sheets`}?\n\n${lines.join('\n')}`)) return;
  try {
    let first = null;
    for (const g of found) { const id = await ctx.api().saveGrading(null, g); if (!first) first = { ...g, id }; }
    toast(found.length === 1 ? 'Grading sheet imported' : `${found.length} grading sheets imported`);
    openGrading(first);
  } catch (err) { toast(errorText(err), 'bad'); }
});

// ---- the Theory Questions tab: questions to ask for each grade ----
const BELT_OF = { purple1: 'purple', brown1: 'brown', brown2: 'brown', dan: 'black' };
const gq = { grade: 'red' };
try { const k = localStorage.getItem('eh-gq-grade'); if (QUESTIONS.some(q => q.grade === k)) gq.grade = k; } catch {}
// A question starting "!" is a Hard one (Very hard for a no-win scenario).
const hardOf = t => t.startsWith('!');
const plain = t => (hardOf(t) ? t.slice(1) : t);
const qList = (items, label) => `<ol class="gq-list">${items.map(t =>
  `<li${hardOf(t) ? ' class="is-hard"' : ''}>${hardOf(t) ? `<span class="gq-hard">${label}</span> ` : ''}${esc(plain(t))}</li>`).join('')}</ol>`;
function drawQuestions() {
  $('#gq-pick').innerHTML = QUESTIONS.map(q => `<button type="button" class="syl-belt" role="tab" data-gq="${q.grade}" aria-selected="${q.grade === gq.grade}" aria-pressed="${q.grade === gq.grade}"><span class="syl-dot b-${BELT_OF[q.grade] || q.grade}${/1|2/.test(q.grade) ? ' is-stripe' : ''}"></span>${esc(q.title)}</button>`).join('');
  const q = QUESTIONS.find(x => x.grade === gq.grade);
  $('#gq-grade').style.setProperty('--belt', `var(--gq-${BELT_OF[q.grade] || q.grade})`);
  $('#gq-grade').innerHTML = `<header class="gq-head"><div><p class="eyebrow">${esc(q.rank)} · minimum ${MINIMUM[q.grade]} in each area</p><h2>${esc(q.title)}</h2></div></header>
    <p class="gq-focus">${esc(q.focus)}</p>
    <section class="gq-sec"><h3>Technical <small>Ask while they demonstrate</small></h3>${qList(q.technical, 'Hard')}</section>
    <section class="gq-sec"><h3>Theory <small>Ask kneeling, after the practical</small></h3>${qList(q.theory, 'Hard')}</section>
    ${q.scenarios ? `<section class="gq-sec gq-nowin"><h3>No-win scenarios <small>${esc(q.scenariosNote)}</small></h3><ol class="gq-list">${q.scenarios.map(([t, look]) =>
      `<li${hardOf(t) ? ' class="is-hard"' : ''}>${hardOf(t) ? '<span class="gq-hard">Very hard</span> ' : ''}${esc(plain(t))}<p class="gq-look"><b>Look for:</b> ${esc(look)}</p></li>`).join('')}</ol></section>` : ''}`;
}
$('#gq-notes').innerHTML = QUESTION_NOTES.map(t => `<li>${esc(t)}</li>`).join('');
$('#gq-pick').addEventListener('click', e => {
  const b = e.target.closest('[data-gq]');
  if (!b) return;
  gq.grade = b.dataset.gq;
  try { localStorage.setItem('eh-gq-grade', gq.grade); } catch {}
  drawQuestions();

// ---- printing the questions: A4 portrait, each belt starting on a new page, with a box to tick
// each question asked. Pages are filled by measuring each question, so none is split between pages.
const MM = 96 / 25.4;
const PAGE_ROOM = 270 * MM; // A4 height less 12mm margins, with a little spare
const gqpQ = (n, t, label, look) => `<div class="gqp-b gqp-q${hardOf(t) ? ' is-hard' : ''}"><span class="gqp-box"></span><span class="gqp-n">${n}.</span><div>${hardOf(t) ? `<b class="gqp-hard">${label}</b>` : ''}${esc(plain(t))}${look ? `<p class="gqp-look"><b>Look for:</b> ${esc(look)}</p>` : ''}</div></div>`;
const gqpSec = (t, note) => `<div class="gqp-b gqp-sec"><h2>${t}</h2>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
function gqpHead(q, cont) {
  return `<div class="gqp-b"><header class="pp-head gqp-head" style="--belt:var(--gq-${BELT_OF[q.grade] || q.grade})">
    <img src="assets/img/logo-light.png" alt="" class="pp-logo">
    <div class="pp-title"><p class="pp-eyebrow">EmptyHands KaraTe School · Grading questions${cont ? ' · continued' : ''}</p>
      <h1>${esc(q.title)} <small>${esc(q.rank)} · minimum ${MINIMUM[q.grade]} out of ${MAX_MARK}</small></h1>
      ${cont ? '' : `<p class="pp-sub">${esc(q.focus)}</p>`}</div></header></div>`;
}
function gqpBlocks(q) {
  const out = [{ html: gqpSec('Technical', 'Ask while they demonstrate'), keep: true }];
  q.technical.forEach((t, i) => out.push({ html: gqpQ(i + 1, t, 'Hard') }));
  out.push({ html: gqpSec('Theory', 'Ask kneeling, after the practical'), keep: true });
  q.theory.forEach((t, i) => out.push({ html: gqpQ(i + 1, t, 'Hard') }));
  if (q.scenarios) {
    out.push({ html: gqpSec('No-win scenarios', q.scenariosNote), keep: true });
    q.scenarios.forEach(([t, look], i) => out.push({ html: gqpQ(i + 1, t, 'Very hard', look) }));
  }
  return out;
}
function questionPages(list) {
  const host = document.createElement('div');
  host.className = 'pp-render';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  const pages = [];
  try {
    for (const q of list) {
      const blocks = gqpBlocks(q);
      host.innerHTML = `<div class="gr-paper pp-sheet is-portrait is-measure">${gqpHead(q, false)}${gqpHead(q, true)}${blocks.map(b => b.html).join('')}</div>`;
      const h = [...host.firstElementChild.children].map(el => el.getBoundingClientRect().height);
      const [first, cont] = h;
      let page = [gqpHead(q, false)], used = first, any = false;
      blocks.forEach((b, i) => {
        const need = h[i + 2] + (b.keep && blocks[i + 1] ? h[i + 3] : 0);
        if (any && used + need > PAGE_ROOM) { pages.push(page.join('')); page = [gqpHead(q, true)]; used = cont; any = false; }
        page.push(b.html); used += h[i + 2]; any = !b.keep || any;
      });
      pages.push(page.join(''));
    }
  } finally { host.remove(); }
  return pages;
}
async function printQuestions(all, btn) {
  const list = all ? QUESTIONS : QUESTIONS.filter(q => q.grade === gq.grade);
  if (document.fonts) await document.fonts.ready;
  const pages = questionPages(list);
  if (!isIOS) {
    const paper = $('#gr-paper');
    paper.innerHTML = pages.map(p => `<section class="pp-page">${p}</section>`).join('');
    paper.classList.add('is-portrait');
    paper.hidden = false;
    document.body.classList.add('printing-paper');
    const logos = [...paper.querySelectorAll('img')].filter(img => !img.complete);
    await Promise.all(logos.map(img => new Promise(r => { img.onload = img.onerror = r; })));
    print();
    return;
  }
  const what = all ? 'Grading questions' : `Grading questions ${list[0].title}`;
  await busy(btn, async () => {
    try {
      pdfFile = await makePdf(pages, what + '.pdf', { portrait: true });
    } catch (err) { console.warn(err); pdfFile = null; toast('Couldn’t make the PDF. Please check your connection and try again.', 'bad'); return; }
    $('#pdf-title').textContent = 'Your questions are ready';
    $('#pdf-dialog').showModal();
  });
}
$('#gq-print').addEventListener('click', e => printQuestions(false, e.currentTarget));
$('#gq-print-all').addEventListener('click', e => printQuestions(true, e.currentTarget));
});
function showGradingTab(tab) {
  document.querySelectorAll('[data-grtab]').forEach(b => b.setAttribute('aria-selected', b.dataset.grtab === tab));
  $('#gr-sheets').hidden = tab !== 'sheets';
  $('#gr-questions').hidden = tab !== 'questions';
  if (tab === 'questions') drawQuestions();

// ---- printing the questions: A4 portrait, each belt starting on a new page, with a box to tick
// each question asked. Pages are filled by measuring each question, so none is split between pages.
const MM = 96 / 25.4;
const PAGE_ROOM = 270 * MM; // A4 height less 12mm margins, with a little spare
const gqpQ = (n, t, label, look) => `<div class="gqp-b gqp-q${hardOf(t) ? ' is-hard' : ''}"><span class="gqp-box"></span><span class="gqp-n">${n}.</span><div>${hardOf(t) ? `<b class="gqp-hard">${label}</b>` : ''}${esc(plain(t))}${look ? `<p class="gqp-look"><b>Look for:</b> ${esc(look)}</p>` : ''}</div></div>`;
const gqpSec = (t, note) => `<div class="gqp-b gqp-sec"><h2>${t}</h2>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
function gqpHead(q, cont) {
  return `<div class="gqp-b"><header class="pp-head gqp-head" style="--belt:var(--gq-${BELT_OF[q.grade] || q.grade})">
    <img src="assets/img/logo-light.png" alt="" class="pp-logo">
    <div class="pp-title"><p class="pp-eyebrow">EmptyHands KaraTe School · Grading questions${cont ? ' · continued' : ''}</p>
      <h1>${esc(q.title)} <small>${esc(q.rank)} · minimum ${MINIMUM[q.grade]} out of ${MAX_MARK}</small></h1>
      ${cont ? '' : `<p class="pp-sub">${esc(q.focus)}</p>`}</div></header></div>`;
}
function gqpBlocks(q) {
  const out = [{ html: gqpSec('Technical', 'Ask while they demonstrate'), keep: true }];
  q.technical.forEach((t, i) => out.push({ html: gqpQ(i + 1, t, 'Hard') }));
  out.push({ html: gqpSec('Theory', 'Ask kneeling, after the practical'), keep: true });
  q.theory.forEach((t, i) => out.push({ html: gqpQ(i + 1, t, 'Hard') }));
  if (q.scenarios) {
    out.push({ html: gqpSec('No-win scenarios', q.scenariosNote), keep: true });
    q.scenarios.forEach(([t, look], i) => out.push({ html: gqpQ(i + 1, t, 'Very hard', look) }));
  }
  return out;
}
function questionPages(list) {
  const host = document.createElement('div');
  host.className = 'pp-render';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  const pages = [];
  try {
    for (const q of list) {
      const blocks = gqpBlocks(q);
      host.innerHTML = `<div class="gr-paper pp-sheet is-portrait is-measure">${gqpHead(q, false)}${gqpHead(q, true)}${blocks.map(b => b.html).join('')}</div>`;
      const h = [...host.firstElementChild.children].map(el => el.getBoundingClientRect().height);
      const [first, cont] = h;
      let page = [gqpHead(q, false)], used = first, any = false;
      blocks.forEach((b, i) => {
        const need = h[i + 2] + (b.keep && blocks[i + 1] ? h[i + 3] : 0);
        if (any && used + need > PAGE_ROOM) { pages.push(page.join('')); page = [gqpHead(q, true)]; used = cont; any = false; }
        page.push(b.html); used += h[i + 2]; any = !b.keep || any;
      });
      pages.push(page.join(''));
    }
  } finally { host.remove(); }
  return pages;
}
async function printQuestions(all, btn) {
  const list = all ? QUESTIONS : QUESTIONS.filter(q => q.grade === gq.grade);
  if (document.fonts) await document.fonts.ready;
  const pages = questionPages(list);
  if (!isIOS) {
    const paper = $('#gr-paper');
    paper.innerHTML = pages.map(p => `<section class="pp-page">${p}</section>`).join('');
    paper.classList.add('is-portrait');
    paper.hidden = false;
    document.body.classList.add('printing-paper');
    const logos = [...paper.querySelectorAll('img')].filter(img => !img.complete);
    await Promise.all(logos.map(img => new Promise(r => { img.onload = img.onerror = r; })));
    print();
    return;
  }
  const what = all ? 'Grading questions' : `Grading questions ${list[0].title}`;
  await busy(btn, async () => {
    try {
      pdfFile = await makePdf(pages, what + '.pdf', { portrait: true });
    } catch (err) { console.warn(err); pdfFile = null; toast('Couldn’t make the PDF. Please check your connection and try again.', 'bad'); return; }
    $('#pdf-title').textContent = 'Your questions are ready';
    $('#pdf-dialog').showModal();
  });
}
$('#gq-print').addEventListener('click', e => printQuestions(false, e.currentTarget));
$('#gq-print-all').addEventListener('click', e => printQuestions(true, e.currentTarget));
}
document.querySelector('.gr-tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-grtab]');
  if (b) { showGradingTab(b.dataset.grtab); scrollTo(0, 0); }
});
drawQuestions();

// ---- printing the questions: A4 portrait, each belt starting on a new page, with a box to tick
// each question asked. Pages are filled by measuring each question, so none is split between pages.
const MM = 96 / 25.4;
const PAGE_ROOM = 270 * MM; // A4 height less 12mm margins, with a little spare
const gqpQ = (n, t, label, look) => `<div class="gqp-b gqp-q${hardOf(t) ? ' is-hard' : ''}"><span class="gqp-box"></span><span class="gqp-n">${n}.</span><div>${hardOf(t) ? `<b class="gqp-hard">${label}</b>` : ''}${esc(plain(t))}${look ? `<p class="gqp-look"><b>Look for:</b> ${esc(look)}</p>` : ''}</div></div>`;
const gqpSec = (t, note) => `<div class="gqp-b gqp-sec"><h2>${t}</h2>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
function gqpHead(q, cont) {
  return `<div class="gqp-b"><header class="pp-head gqp-head" style="--belt:var(--gq-${BELT_OF[q.grade] || q.grade})">
    <img src="assets/img/logo-light.png" alt="" class="pp-logo">
    <div class="pp-title"><p class="pp-eyebrow">EmptyHands KaraTe School · Grading questions${cont ? ' · continued' : ''}</p>
      <h1>${esc(q.title)} <small>${esc(q.rank)} · minimum ${MINIMUM[q.grade]} out of ${MAX_MARK}</small></h1>
      ${cont ? '' : `<p class="pp-sub">${esc(q.focus)}</p>`}</div></header></div>`;
}
function gqpBlocks(q) {
  const out = [{ html: gqpSec('Technical', 'Ask while they demonstrate'), keep: true }];
  q.technical.forEach((t, i) => out.push({ html: gqpQ(i + 1, t, 'Hard') }));
  out.push({ html: gqpSec('Theory', 'Ask kneeling, after the practical'), keep: true });
  q.theory.forEach((t, i) => out.push({ html: gqpQ(i + 1, t, 'Hard') }));
  if (q.scenarios) {
    out.push({ html: gqpSec('No-win scenarios', q.scenariosNote), keep: true });
    q.scenarios.forEach(([t, look], i) => out.push({ html: gqpQ(i + 1, t, 'Very hard', look) }));
  }
  return out;
}
function questionPages(list) {
  const host = document.createElement('div');
  host.className = 'pp-render';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  const pages = [];
  try {
    for (const q of list) {
      const blocks = gqpBlocks(q);
      host.innerHTML = `<div class="gr-paper pp-sheet is-portrait is-measure">${gqpHead(q, false)}${gqpHead(q, true)}${blocks.map(b => b.html).join('')}</div>`;
      const h = [...host.firstElementChild.children].map(el => el.getBoundingClientRect().height);
      const [first, cont] = h;
      let page = [gqpHead(q, false)], used = first, any = false;
      blocks.forEach((b, i) => {
        const need = h[i + 2] + (b.keep && blocks[i + 1] ? h[i + 3] : 0);
        if (any && used + need > PAGE_ROOM) { pages.push(page.join('')); page = [gqpHead(q, true)]; used = cont; any = false; }
        page.push(b.html); used += h[i + 2]; any = !b.keep || any;
      });
      pages.push(page.join(''));
    }
  } finally { host.remove(); }
  return pages;
}
async function printQuestions(all, btn) {
  const list = all ? QUESTIONS : QUESTIONS.filter(q => q.grade === gq.grade);
  if (document.fonts) await document.fonts.ready;
  const pages = questionPages(list);
  if (!isIOS) {
    const paper = $('#gr-paper');
    paper.innerHTML = pages.map(p => `<section class="pp-page">${p}</section>`).join('');
    paper.classList.add('is-portrait');
    paper.hidden = false;
    document.body.classList.add('printing-paper');
    const logos = [...paper.querySelectorAll('img')].filter(img => !img.complete);
    await Promise.all(logos.map(img => new Promise(r => { img.onload = img.onerror = r; })));
    print();
    return;
  }
  const what = all ? 'Grading questions' : `Grading questions ${list[0].title}`;
  await busy(btn, async () => {
    try {
      pdfFile = await makePdf(pages, what + '.pdf', { portrait: true });
    } catch (err) { console.warn(err); pdfFile = null; toast('Couldn’t make the PDF. Please check your connection and try again.', 'bad'); return; }
    $('#pdf-title').textContent = 'Your questions are ready';
    $('#pdf-dialog').showModal();
  });
}
$('#gq-print').addEventListener('click', e => printQuestions(false, e.currentTarget));
$('#gq-print-all').addEventListener('click', e => printQuestions(true, e.currentTarget));
