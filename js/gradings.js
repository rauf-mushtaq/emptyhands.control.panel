// Grading record sheets (Sensei panel): one sheet per grading, with each student's marks out of 4
// for Kihon, Kihon kicks, Kata, Kumite and Supplementary, their result and comments. Sensei can
// start a new sheet, edit any sheet, or import the Excel grading sheet (read in the browser).
import { $, esc, GRADES, LICENCE_BELTS, toast, busy, todayKey, dateOf } from './common.js';
import { errorText } from './backend.js';
import { readXlsx } from './xlsx.js';

export const AREAS = [
  { key: 'kihon', label: 'Kihon', short: 'Kihon' },
  { key: 'kicks', label: 'Kihon kicks', short: 'Kicks' },
  { key: 'kata', label: 'Kata', short: 'Kata' },
  { key: 'kumite', label: 'Kumite', short: 'Kumite' },
  { key: 'supp', label: 'Supplementary', short: 'Supp.' },
];
export const RESULTS = { CP: 'Conditional pass', P: 'Pass', M: 'Merit', D: 'Distinction', F: 'Fail' };

let ctx; // { api: () => api, students: () => [...], savedName: () => '' }

// The syllabus from the grading sheet's headings, coloured as on the sheet: each technique (or part
// of one) is in the colour of the belt it belongs to. [belt, text] pieces, in the sheet's order.
export const BELT_COLOURS = { red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', purple: 'Purple', brown: 'Brown', black: 'Black', nidan: 'Nidan', all: 'All grades' };
export const SYLLABUS = [
  { area: 'Kihon', note: 'Kihon or kihon combinations', items: [
    [['red', 'Oi '], ['orange', 'Zuki'], ['green', ' / Sanbon'], ['purple', ' Zuki']],
    [['red', 'Gy'], ['orange', 'aku'], ['red', ' '], ['yellow', 'Zuki'], ['green', ' / Kizami '], ['purple', 'Zuki']],
    [['red', 'Age '], ['orange', 'Uke / '], ['purple', 'front-leg Mae Geri / '], ['yellow', 'Gyaku '], ['green', 'Zuki']],
    [['red', 'Ude Uke'], ['purple', ' / Empi in Kiba Dachi / Uraken'], ['green', ' (Gyaku Zuki)']],
    [['red', 'Uchi Uke'], ['purple', ' / Kizami Zuki Jodan'], ['green', ' / Gyaku Zuki']],
    [['red', 'Gedan Barai'], ['yellow', ' / Gyaku Zuki']],
    [['orange', 'Shuto Uke in Kokutsu Dachi / '], ['purple', 'front-leg Mae Geri'], ['green', ' / Nukite in Zenkutsu Dachi']],
    [['purple', 'Kakiwake Uke (forward), '], ['green', 'Haiwan Uke (back)']],
    [['nidan', 'From Jiyu no Kamae: Mae Geri / Mawashi Geri / Shuto Uchi / Gyaku Zuki · Kizami Zuki / Mae Geri / Jun Zuki · moving back: Age Uke / front-leg Mawashi Geri / Uraken / Gyaku Zuki / Jun Zuki · any combination of your choice']],
    [['nidan', 'From Fudo Dachi: Oi Zuki · Sanbon Zuki (forward and back, changing between Fudo and Zenkutsu Dachi) · posture testing']],
    [['nidan', 'From Zenkutsu Dachi, double blocks: Uchi Uke / Gedan Barai / Age Uke / Ude Uke / Haiwan Uke / Shuto Uke (Nukite)']],
  ] },
  { area: 'Kicks', note: 'Kihon kicks', items: [
    [['red', 'Mae'], ['green', ' Geri / '], ['purple', 'Ren Mae Geri']],
    [['red', 'Keage Geri']],
    [['orange', 'Mawashi & Kekomi Geri']],
    [['brown', 'Mikazuki & Ushiro Geri']],
    [['nidan', 'Mae Geri / Keage Geri · Mawashi Geri, Yoko Kekomi Geri · Mikazuki Geri / Ushiro Uchi Mikazuki Geri / Ushiro Geri · Ashi Barai / Ushiro Ashi Barai · any jump kick of your choice']],
  ] },
  { area: 'Kata', items: [
    [['red', 'Taikyoku Shodan / '], ['orange', 'Sandan & Heian Shodan'], ['yellow', ' / Nidan'], ['green', ' / Sandan / '], ['purple', 'Yondan / '], ['brown', 'Godan, Tekki Shodan, Bassai Dai'], ['black', ' / Kanku Dai, optional kata']],
    [['nidan', 'Mandatory (at least two): Enpi, Koryu Shaolin Kata, Tensho, Jion, Jiin, Jitte · optional: Bassai Sho, Kanku Sho, Gankaku · basic bunkai from any Shodan kata']],
  ] },
  { area: 'Kumite', items: [
    [['red', 'Gohon'], ['orange', ' / Sanbon / '], ['yellow', 'Kihon '], ['purple', 'or Kaeshi '], ['green', 'Ippon'], ['yellow', ' Kumite']],
    [['yellow', 'Kihon Ippon Kumite ('], ['green', 'set kumite) – Jodan 1–3, '], ['purple', '1–5,'], ['green', ' Chudan 1–3,'], ['purple', ' 1–5, '], ['brown', 'Gedan 1–6, Kekomi / Mawashi 1–3']],
    [['brown', 'Set kumite in Jiyu form & Jiyu Kumite']],
    [['nidan', 'Jiyu Ippon Kumite: Jodan 1–6, Chudan 1–6, kicks (Mae Geri, Mawashi Geri 1–4 & Ushiro Geri 1–3) · Okuri Jiyu Ippon Kumite (follow-through free one-step) · Jiyu Kumite (free sparring in various formats)']],
  ] },
  { area: 'Theory & CPD', note: 'Nidan', items: [
    [['nidan', 'Essay: your interpretation of Go no sen, Sen no sen & Sen sen no sen, and the importance of these Budo strategies in your karate']],
    [['nidan', 'Niju Kun & Shu-Ha-Ri: their importance and significance (a short essay, with personal examples)']],
    [['nidan', 'Development plan (CPD): your training plan, other martial arts studies, and future goals']],
    [['nidan', 'Dojo support: raising awareness, and mentoring juniors']],
    [['nidan', 'Compulsory reading: Black Belt Karate, and Kodo: Ancient Ways. Recommended: Complete Kumite & Kata. Show continued research and discuss it with Sensei.']],
  ] },
  { area: 'Supplementary', items: [
    [['all', 'Stances & terminology']],
    [['all', 'Etiquette & spirit']],
    [['all', 'Theory']],
  ] },
];
// From the Shodan to Nidan syllabus summary sheet: the Jiyu Ippon Kumite combinations.
export const NIDAN_KUMITE = [
  ['Jodan 1', 'Jodan Oi Zuki', 'Side step 45 degrees into Zenkutsu Dachi with Shuto arm and Gyaku Zuki counter strike'],
  ['Jodan 2', 'Jodan Oi Zuki', 'Tate Shuto Uke (brush to side) in Zenkutsu Dachi / Gyaku Zuki in Zenkutsu Dachi (same time)'],
  ['Jodan 3', 'Jodan Oi Zuki', '(Swap stance) Age Uke / front-leg Mawashi Geri / Gyaku Zuki in Zenkutsu Dachi'],
  ['Jodan 4', 'Jodan Oi Zuki', 'Taisho Uke / Taisho Uke in Zenkutsu Dachi (swinging motion in one position)'],
  ['Jodan 5', 'Jodan Oi Zuki', 'Jumping front-leg Mae Geri and same-time Uraken strike (switch legs when striking at a slight angle)'],
  ['Jodan 6', 'Jodan Oi Zuki', 'Create your own Jodan number 6 based on research and experience'],
  ['Chudan 1', 'Chudan Oi Zuki', 'Ude Uke / Gyaku Zuki in Zenkutsu Dachi moving backwards at 45 degrees'],
  ['Chudan 2', 'Chudan Oi Zuki', 'Step back Gyaku Gedan Uke open hand / lunge forward with a counter Uraken strike'],
  ['Chudan 3', 'Chudan Oi Zuki', 'Rotate and step into 45 degrees sideways / Chudan Gyaku Zuki (same time)'],
  ['Chudan 4', 'Chudan Oi Zuki', 'Same-time front-leg Mae Geri / Chudan counter strike in Zenkutsu Dachi (move from Jiin kata)'],
  ['Chudan 5', 'Chudan Oi Zuki', 'Step forward Gyaku Gedan Uke / hook the arm / right-leg Uchi Mawashi Geri / land in position to back sweep Ushiro Ashi Barai'],
  ['Chudan 6', 'Chudan Oi Zuki', 'Create your own Chudan number 6 based on research and experience'],
  ['Mae Geri 1', 'Gedan Mae Geri', 'Gedan Barai / Gyaku Zuki at a 45-degree angle (same time)'],
  ['Mae Geri 2', 'Gedan Mae Geri', 'Switch Gedan Barai at 45 degrees / Jodan Kizami Zuki'],
  ['Mae Geri 3', 'Gedan Mae Geri', 'Gedan Juji Uke / Jodan Shuto Uchi moving around your opponent (same time)'],
  ['Mae Geri 4', 'Gedan Mae Geri', 'Gedan Barai stepping to the front corner and rotate around / Gyaku Zuki'],
  ['Mawashi Geri 1', 'Jodan Mawashi Geri', 'Jodan Haiwan Uke at 45 degrees in Zenkutsu Dachi / Gyaku Zuki (same time, must side step 90 degrees)'],
  ['Mawashi Geri 2', 'Jodan Mawashi Geri', 'Follow-through strike Kizami Zuki Heiko / Shuto Uchi (same-time strike moving around your opponent)'],
  ['Mawashi Geri 3', 'Jodan Mawashi Geri', 'Block double Jodan Haiwan Uke in-step / Mawashi Geri (same time)'],
  ['Yoko Kekomi 1', 'Chudan Kekomi Geri', 'Ude Uke in Zenkutsu Dachi at a 45-degree angle / Gyaku Zuki'],
  ['Yoko Kekomi 2', 'Chudan Kekomi Geri', 'Stepping back at an angle / double Haiwan Uke / Jodan Haito Uchi'],
  ['Yoko Kekomi 3', 'Chudan Kekomi Geri', 'Haiwan Uke in Zenkutsu Dachi stepping forward / rotating into Yoko Empi Uchi in Kiba Dachi (same time, then pull back again)'],
  ['Ushiro Geri 1', 'Chudan Ushiro Geri', 'Gedan Uke in Zenkutsu Dachi at a 45-degree angle stepping to the side / Kizami Zuki'],
  ['Ushiro Geri 2', 'Chudan Ushiro Geri', 'Stepping forward into the opponent at the same time as the attack and clasp the body for a take-down / Ashi Barai'],
  ['Ushiro Geri 3', 'Chudan Ushiro Geri', 'Ude Uke and counter attack with Ushiro Geri (same time)'],
];
export function syllabusHTML() {
  return `<div class="syl-key" role="group" aria-label="Show one belt’s syllabus">${Object.entries(BELT_COLOURS).map(([k, v]) =>
    `<button type="button" class="syl-belt" data-sylbelt="${k}" aria-pressed="false"><span class="syl-dot b-${k}"></span>${v}</button>`).join('')}</div>
    <dl class="syl-areas">${SYLLABUS.map(g => `<dt>${g.area}${g.note ? `<small>${g.note}</small>` : ''}</dt><dd><ul>${g.items.map(it =>
      `<li>${it.map(([b, t]) => `<span class="syl-t b-${b}">${esc(t)}</span>`).join('')}</li>`).join('')}</ul></dd>`).join('')}</dl>
    <p class="muted fine">As on the grading sheet: each technique is in the colour of the belt it’s for. Tap a belt to show only its syllabus. Nidan applicants should show a superior, well-rooted form of kihon, and train for at least two full years after Shodan.</p>
    <details class="syl-combos"><summary>Nidan Jiyu Ippon Kumite combinations</summary>
      <p class="muted fine">Tai sabaki (体捌き) means whole-body movement, or repositioning. Source: Mastering Shotokan Karate-Do (25:29 to 37:21).</p>
      <div class="table-wrap"><table class="students syl-table"><thead><tr><th>No.</th><th>Attack</th><th>Defence</th></tr></thead><tbody>
      ${NIDAN_KUMITE.map(([n, a, d]) => `<tr><td data-th="No."><b>${esc(n)}</b></td><td data-th="Attack">${esc(a)}</td><td data-th="Defence">${esc(d)}</td></tr>`).join('')}
      </tbody></table></div>
    </details>`;
}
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
// The lowest mark (out of 4) a student should get in each area, by the belt they're grading for:
// white to orange 2.5, yellow to green 3, purple to brown 3.5, brown stripes 3.5, black belt 4.
export const MINIMUM = { none: 2.5, red: 2.5, orange: 2.5, yellow: 3, green: 3, purple: 3.5, purple1: 3.5, brown: 3.5, brown1: 3.5, brown2: 3.5, dan: 4, nidan: 4 };
export const MINIMUM_BANDS = [['White to orange', 2.5], ['Yellow to green', 3], ['Purple to brown', 3.5], ['Brown stripes and above', 3.5], ['Black belt and Nidan', 4]];
// The belt a row is graded against: "Grading for" if set, else the student's belt now.
// The next belt up from a student's belt now (white → red → … → black belt → Nidan).
export const nextBelt = grade => { const k = Object.keys(GRADES); const i = k.indexOf(grade || 'none'); return i < 0 ? '' : k[Math.min(i + 1, k.length - 1)]; };
// The belt a row is graded for: "Grading for" if set, else the next belt up from the student's belt now.
const rowBelt = r => r.target || (r.uid ? nextBelt((students().find(x => x.id === r.uid) || {}).grade) : '');
const minFor = r => { const b = rowBelt(r); return b in MINIMUM ? MINIMUM[b] : null; };
// Green when a mark meets the minimum for the student's grade, red when it's below.
const band = (v, min) => (v === null || min === null ? '' : v >= min ? 's-hi' : 's-lo');
export const MAX_MARK = 4;
const MARK = v => Math.round(Math.min(MAX_MARK, Math.max(0, v)) * 2) / 2; // out of 4, in halves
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
      return `<td data-th="${a.short}" class="gr-s"><input class="gr-score ${band(v, min)}" data-f="${a.key}" type="number" inputmode="decimal" min="0" max="4" step="0.5" value="${v === null ? '' : v}" aria-label="${esc(a.label)} mark${r.name ? ' for ' + esc(r.name) : ''}, out of 4"></td>`;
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
    if (raw !== '' && Number(raw) > MAX_MARK) { e.target.value = raw = String(MAX_MARK); toast('Marks are out of 4, so the highest is 4'); }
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
      if (e.target.value.trim() !== '') toast(`Marks are out of 4, in halves: saved as ${shown}`);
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
    belt: rowBelt(r), min: minFor(r), result: r.result || '', comments: r.comments || '', average: average(r),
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
// Print the sheet (landscape), with the guidelines shown.
$('#gr-print').addEventListener('click', () => print());

// ---- the paper marking sheet, laid out like EmptyHands' Excel grading record sheet ----
// One column per technique (as on the sheet's headings, in their belt colours) with empty boxes
// for notes, then Result, Comments, Attendance and Grading times. Names are in the colour of the
// belt each student is grading for, on black, as on the sheet.
// Belt colours in the app's readable shades (as in Syllabus by grade); names get a stripe in the
// colour of the belt they're grading for, like the results cards.
const PAPER_COLOURS = { red: '#c62828', orange: '#e66a00', yellow: '#b39200', green: '#1f8a3b', purple: '#7b2fa3', brown: '#7b4a1e', black: '#111111', all: '#4b463d' };
const STRIPES = Object.fromEntries(LICENCE_BELTS.map(b => [b.grade, b.bg]));
const notNidan = items => items.filter(it => !it.every(([b]) => b === 'nidan'));
const area = name => notNidan(SYLLABUS.find(g => g.area === name).items);
// The sheet's columns in its order: kihon, kicks, kumite techniques, the kata, then supplementary.
const PAPER_GROUPS = [['Kihon', area('Kihon')], ['Kicks', area('Kicks')], ['Kumite', area('Kumite')], ['Kata', area('Kata')], ['Supplementary', area('Supplementary')]];
const ordinalDate = key => {
  if (!key) return '';
  const t = dateOf(key); const d = t.getDate();
  const suf = d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th';
  return `${t.toLocaleDateString('en-GB', { weekday: 'long' })} ${d}${suf} ${t.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`;
};
function paperHTML(g) {
  const heading = it => `<span class="vt">${it.map(([b, t]) => `<span style="color:${PAPER_COLOURS[b]}">${esc(t)}</span>`).join('')}</span>`;
  const rows = g.rows;
  const spare = Math.max(2, 11 - rows.length); // a couple of empty rows for anyone extra on the day
  const widths = (name, i) => name === 'Kata' ? 16 : name === 'Kumite' && i === 1 ? 11 : name === 'Kihon' ? (i === 6 ? 10 : 8) : 7.5;
  const firsts = new Set(); let n = 2;
  PAPER_GROUPS.forEach(([, items]) => { firsts.add(n); n += items.length; });
  const techCells = () => { let c = 2; return PAPER_GROUPS.map(([, items]) => items.map(() => `<td class="pp-box${firsts.has(c++) ? ' pp-start' : ''}"></td>`).join('')).join(''); };
  const line = (r, i) => {
    const belt = r ? rowBelt(r) : '';
    return `<tr>
      <td class="pp-n">${i + 1}</td>
      <td class="pp-name" style="--belt:${STRIPES[belt] || '#ffffff'}">${r ? `<b>${esc(r.name)}</b>${belt ? `<small>Grading for ${esc(GRADES[belt] || '')}</small>` : ''}` : ''}</td>
      ${techCells()}
      <td class="pp-res pp-start"></td><td class="pp-com"></td><td class="pp-att"></td><td class="pp-time"></td>
    </tr>`;
  };
  return `<header class="pp-head">
      <img src="assets/img/logo-light.png" alt="" class="pp-logo">
      <div class="pp-title">
        <p class="pp-eyebrow">EmptyHands KaraTe School · Grading record sheet</p>
        <h1>${esc(g.grades || g.title || 'Grading')}</h1>
        <p class="pp-sub">${g.title && g.grades ? esc(g.title) + ' · ' : ''}Marks out of ${MAX_MARK} · these marks support the grading decision</p>
      </div>
      <dl class="pp-meta">
        <div><dt>Date</dt><dd>${esc(ordinalDate(g.date))}</dd></div>
        <div><dt>Type of grading</dt><dd>${g.type === 'mock' ? 'Mock' : 'Final'}</dd></div>
        <div><dt>Grading examiner(s)</dt><dd>${esc(g.examiner || '')}</dd></div>
        <div><dt>Assistant examiner</dt><dd>${esc(g.assistant || '')}</dd></div>
      </dl>
    </header>
    <table class="pp-table">
      <colgroup><col style="width:6mm"><col style="width:40mm">${PAPER_GROUPS.map(([name, items]) => items.map((it, i) => `<col style="width:${widths(name, i)}mm">`).join('')).join('')}<col style="width:11mm"><col><col style="width:8mm"><col style="width:9mm"></colgroup>
      <thead>
        <tr class="pp-groups">
          <th colspan="2" class="pp-g0">Students &amp; target grades</th>
          ${PAPER_GROUPS.map(([name, items]) => `<th colspan="${items.length}" class="pp-start">${name === 'Supplementary' ? 'Supp.' : name}</th>`).join('')}
          <th class="pp-start">Result</th><th>Comments</th><th colspan="2">Other</th>
        </tr>
        <tr class="pp-heads">
          <th colspan="2" class="pp-who"><span>Write notes in the box for each technique.</span><span class="pp-keyline">Result: <b>CP</b> conditional pass · <b>P</b> pass · <b>M</b> merit · <b>D</b> distinction · <b>F</b> fail</span></th>
          ${(() => { let c = 2; return PAPER_GROUPS.map(([name, items]) => items.map(it => `<th class="pp-tech${firsts.has(c++) ? ' pp-start' : ''}">${heading(it)}</th>`).join('')).join(''); })()}
          <th class="pp-start"><span class="vt">CP · P · M · D · F</span></th>
          <th class="pp-comh"></th>
          <th><span class="vt">Attendance</span></th>
          <th><span class="vt">Grading time</span></th>
        </tr>
      </thead>
      <tbody>${rows.map((r, i) => line(r, i)).join('')}${Array.from({ length: spare }, (_, i) => line(null, rows.length + i)).join('')}</tbody>
    </table>
    <footer class="pp-foot">
      <div class="pp-guide">
        <h2>Results guidelines</h2>
        <p><span class="pp-chip r-CP">Conditional pass</span> Basic understanding of their syllabus, but <b>cannot</b> fairly demonstrate 50% of their techniques.</p>
        <p><span class="pp-chip r-P">Pass</span> Basic understanding of their syllabus, and can fairly demonstrate 70% of their techniques.</p>
        <p><span class="pp-chip r-M">Merit</span> <b>Good</b> understanding of their syllabus, and can <b>confidently</b> demonstrate 70% of their techniques.</p>
        <p><span class="pp-chip r-D">Distinction</span> <b>Excellent</b> understanding of their syllabus, and can <b>comprehensively</b> demonstrate 80% of their techniques.</p>
        <p class="pp-std"><b>Standard expected:</b> beginners (white to red) pass · intermediate (yellow to purple stripe) merit · advanced (all brown belts) distinction · yudansha (all black belts) yudansha standard.
          <b>Minimum mark in each area:</b> white to orange ${MINIMUM.orange} · yellow to green ${MINIMUM.green} · purple to brown ${MINIMUM.brown} · black belt and Nidan ${MINIMUM.dan}.</p>
      </div>
      <div class="pp-overall"><h2>Overall comments from the grading examiner</h2><div class="pp-lines">${esc(g.overall || '')}</div></div>
    </footer>`;
}
$('#gr-paper-print').addEventListener('click', () => {
  const paper = $('#gr-paper');
  paper.innerHTML = paperHTML(gr.open);
  paper.hidden = false;
  document.body.classList.add('printing-paper');
  print();
});
addEventListener('afterprint', () => {
  if (!document.body.classList.contains('printing-paper')) return;
  document.body.classList.remove('printing-paper');
  $('#gr-paper').hidden = true;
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
