// The printouts for a grading (Sensei panel): the marking sheet (laid out like EmptyHands' Excel
// grading record sheet, with a box per technique for notes) and the results. No side effects, so
// print.html can use it too. g.rows carry belt (grading for), min and average, worked out already.
import { esc, GRADES, LICENCE_BELTS, dateOf } from './common.js';
import { AREAS, RESULTS, MAX_MARK, MINIMUM, SYLLABUS } from './grading-data.js';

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
// The header both printouts share: logo, the grades as the title, and the grading's details.
function headHTML(g, sub, kind = 'Grading record sheet') {
  return `<header class="pp-head">
      <img src="assets/img/logo-light.png" alt="" class="pp-logo">
      <div class="pp-title">
        <p class="pp-eyebrow">EmptyHands KaraTe School · ${kind}</p>
        <h1>${esc(g.grades || g.title || 'Grading')}</h1>
        <p class="pp-sub">${sub}</p>
      </div>
      <dl class="pp-meta">
        <div><dt>Date</dt><dd>${esc(ordinalDate(g.date))}</dd></div>
        <div><dt>Type of grading</dt><dd>${g.type === 'mock' ? 'Mock' : 'Final'}</dd></div>
        <div><dt>Grading examiner(s)</dt><dd>${esc(g.examiner || '')}</dd></div>
        <div><dt>Assistant examiner</dt><dd>${esc(g.assistant || '')}</dd></div>
      </dl>
    </header>`;
}
// Rows per printed page: the marking sheet keeps room for a box per technique and the guidelines.
const PER_PAGE = 13;
const RESULTS_PER_PAGE = 14;
// The marking sheet as A4 pages: the students, then at least two spare rows for anyone extra on the
// day, filling the last page. Each page has the headings and the guidelines.
export function paperPages(g) {
  const total = Math.max(PER_PAGE, Math.ceil((g.rows.length + 2) / PER_PAGE) * PER_PAGE);
  const list = [...g.rows, ...Array(total - g.rows.length).fill(null)];
  const pages = [];
  for (let i = 0; i < list.length; i += PER_PAGE) pages.push(paperHTML(g, list.slice(i, i + PER_PAGE), i));
  return pages;
}
export function resultsPages(g) {
  const pages = [];
  for (let i = 0; i < Math.max(1, g.rows.length); i += RESULTS_PER_PAGE) pages.push(resultsHTML(g, g.rows.slice(i, i + RESULTS_PER_PAGE), i));
  return pages;
}
export function paperHTML(g, list, offset = 0) {
  const heading = it => `<span class="vt"><span>${it.map(([b, t]) => `<span style="color:${PAPER_COLOURS[b]}">${esc(t)}</span>`).join('')}</span></span>`;
  const widths = (name, i) => name === 'Kata' ? 16 : name === 'Kumite' && i === 1 ? 11 : name === 'Kihon' ? (i === 6 ? 10 : 8) : 7.5;
  const firsts = new Set(); let n = 2;
  PAPER_GROUPS.forEach(([, items]) => { firsts.add(n); n += items.length; });
  const techCells = () => { let c = 2; return PAPER_GROUPS.map(([, items]) => items.map(() => `<td class="pp-box${firsts.has(c++) ? ' pp-start' : ''}"></td>`).join('')).join(''); };
  const line = (r, i) => {
    const belt = r ? r.belt : '';
    return `<tr>
      <td class="pp-n">${i + 1}</td>
      <td class="pp-name" style="--belt:${STRIPES[belt] || '#ffffff'}">${r ? `<b>${esc(r.name)}</b>${belt ? `<small>Grading for ${esc(GRADES[belt] || '')}</small>` : ''}` : ''}</td>
      ${techCells()}
      <td class="pp-res pp-start"></td><td class="pp-com"></td><td class="pp-att"></td><td class="pp-time"></td>
    </tr>`;
  };
  return `${headHTML(g, `${g.title && g.grades ? esc(g.title) + ' · ' : ''}Marks out of ${MAX_MARK} · these marks support the grading decision`)}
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
          ${(() => { let c = 2; return PAPER_GROUPS.map(([name, items]) => items.map((it, i) => `<th class="pp-tech${firsts.has(c++) ? ' pp-start' : ''}" style="--w:${widths(name, i)}mm">${heading(it)}</th>`).join('')).join(''); })()}
          <th class="pp-start" style="--w:11mm"><span class="vt"><span>CP · P · M · D · F</span></span></th>
          <th class="pp-comh"></th>
          <th style="--w:8mm"><span class="vt"><span>Attendance</span></span></th>
          <th style="--w:9mm"><span class="vt"><span>Grading time</span></span></th>
        </tr>
      </thead>
      <tbody>${list.map((r, i) => line(r, offset + i)).join('')}</tbody>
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
      <div class="pp-overall"><h2>Overall comments from the grading examiner</h2><div class="pp-lines">${g.overall ? `<p>${esc(g.overall)}</p>` : ''}<i></i><i></i><i></i></div></div>
    </footer>`;
}

// The results printout: each student's marks, average, result and comments, then the overall
// comments and the guidelines.
const fmt = v => (typeof v === 'number' ? String(Math.round(v * 10) / 10) : '');
export function resultsHTML(g, list = g.rows, offset = 0) {
  const counts = Object.keys(RESULTS).map(k => [k, g.rows.filter(r => r.result === k).length]).filter(([, n]) => n);
  return `${headHTML(g, `${g.rows.length} student${g.rows.length === 1 ? '' : 's'}${counts.length ? ' · ' + counts.map(([k, n]) => `${n} ${RESULTS[k].toLowerCase()}`).join(', ') : ''} · marks out of ${MAX_MARK}`, 'Grading results')}
    <table class="pp-table pr-table">
      <colgroup><col style="width:6mm"><col style="width:44mm">${AREAS.map(() => '<col style="width:13mm">').join('')}<col style="width:14mm"><col style="width:24mm"><col></colgroup>
      <thead><tr class="pp-groups"><th colspan="2" class="pp-g0">Student</th>${AREAS.map(a => `<th class="pp-start">${a.key === 'supp' ? 'Supp.' : esc(a.label === 'Kihon kicks' ? 'Kicks' : a.label)}</th>`).join('')}<th class="pp-start">Average</th><th class="pp-start">Result</th><th class="pp-start">Comments</th></tr></thead>
      <tbody>${list.map((r, i) => `<tr>
        <td class="pp-n">${offset + i + 1}</td>
        <td class="pp-name" style="--belt:${STRIPES[r.belt] || '#ffffff'}"><b>${esc(r.name)}</b>${r.belt ? `<small>Grading for ${esc(GRADES[r.belt] || '')}${typeof r.min === 'number' ? ` · minimum ${r.min}` : ''}</small>` : ''}</td>
        ${AREAS.map(a => { const v = r[a.key]; const low = typeof v === 'number' && typeof r.min === 'number' && v < r.min; return `<td class="pr-mark pp-start${low ? ' is-low' : ''}">${fmt(v)}</td>`; }).join('')}
        <td class="pr-mark pp-start"><b>${fmt(r.average)}</b></td>
        <td class="pp-start pr-res">${r.result ? `<span class="pp-chip r-${esc(r.result)}">${esc(RESULTS[r.result] || r.result)}</span>` : ''}</td>
        <td class="pp-start pr-com">${esc(r.comments || '')}</td>
      </tr>`).join('')}</tbody>
    </table>
    <footer class="pp-foot">
      <div class="pp-overall"><h2>Overall comments from the grading examiner</h2><div class="pr-overall">${esc(g.overall || '—')}</div></div>
      <div class="pp-guide">
        <h2>Results guidelines</h2>
        <p><span class="pp-chip r-CP">Conditional pass</span> Basic understanding, but <b>cannot</b> fairly demonstrate 50% of their techniques.</p>
        <p><span class="pp-chip r-P">Pass</span> Basic understanding, and can fairly demonstrate 70% of their techniques.</p>
        <p><span class="pp-chip r-M">Merit</span> <b>Good</b> understanding, and can <b>confidently</b> demonstrate 70% of their techniques.</p>
        <p><span class="pp-chip r-D">Distinction</span> <b>Excellent</b> understanding, and can <b>comprehensively</b> demonstrate 80% of their techniques.</p>
        <p class="pp-std">Marks in red are below the minimum for the student’s grade.</p>
      </div>
    </footer>`;
}
