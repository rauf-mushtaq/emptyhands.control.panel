// Makes a PDF of a grading printout in the browser (nothing is uploaded), one A4 landscape page per
// printed page (A4 portrait with { portrait: true }). Used on iPad and iPhone, where a web app on the home screen can't open the print
// screen: the PDF goes to the device's Share menu instead, which has Print. The two libraries
// (html2canvas and jsPDF, MIT licence, in js/vendor) only load the first time it's used.
let libs = null;
const loadScript = src => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src;
  s.onload = resolve;
  s.onerror = () => reject(new Error('Couldn’t load ' + src));
  document.head.append(s);
});
function loadLibs() {
  if (!libs) libs = Promise.all([loadScript('js/vendor/html2canvas.min.js'), loadScript('js/vendor/jspdf.umd.min.js')]).catch(err => { libs = null; throw err; });
  return libs.then(() => ({ html2canvas: window.html2canvas, jsPDF: window.jspdf.jsPDF }));
}
const imagesLoaded = el => Promise.all([...el.querySelectorAll('img')].map(img => (img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))));

export async function makePdf(pages, fileName, { portrait = false } = {}) {
  const { html2canvas, jsPDF } = await loadLibs();
  const host = document.createElement('div');
  host.className = 'pp-render';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  const pdf = new jsPDF({ orientation: portrait ? 'portrait' : 'landscape', unit: 'mm', format: 'a4', compress: true });
  try {
    for (const [i, html] of pages.entries()) {
      host.innerHTML = `<div class="gr-paper pp-sheet${portrait ? ' is-portrait' : ''}">${html}</div>`;
      const sheet = host.firstElementChild;
      await Promise.all([document.fonts ? document.fonts.ready : null, imagesLoaded(sheet)]);
      const canvas = await html2canvas(sheet, { scale: 2.5, backgroundColor: '#ffffff', logging: false });
      if (i) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, portrait ? 210 : 297, portrait ? 297 : 210);
    }
  } finally { host.remove(); }
  return new File([pdf.output('blob')], fileName, { type: 'application/pdf' });
}
