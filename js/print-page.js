// print.html: draws the grading printout passed in the address's # part, then opens the print screen.
import { paperHTML, resultsHTML } from './paper.js';

const box = document.getElementById('gr-paper');
let data = null;
try { data = JSON.parse(decodeURIComponent(location.hash.slice(1))); } catch { data = null; }
// Take the sheet out of the address (and the history) now that it's been read.
history.replaceState(null, '', location.pathname);

const print = () => window.print();
document.getElementById('print-now').addEventListener('click', print);
if (!data || !data.g || !Array.isArray(data.g.rows)) {
  box.innerHTML = '<p class="print-empty">Nothing to print. Go back to the Sensei panel and tap Print again.</p>';
  document.getElementById('print-now').hidden = true;
} else {
  box.innerHTML = data.kind === 'results' ? resultsHTML(data.g) : paperHTML(data.g);
  document.title = `${data.kind === 'results' ? 'Grading results' : 'Grading marking sheet'} · ${data.g.title || data.g.grades || 'EmptyHands'}`;
  // Open the print screen once the logo and fonts are ready.
  const logo = box.querySelector('img');
  const ready = Promise.all([document.fonts ? document.fonts.ready : null, logo && !logo.complete ? new Promise(r => { logo.onload = logo.onerror = r; }) : null]);
  ready.then(() => setTimeout(print, 300));
}
