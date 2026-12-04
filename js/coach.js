import { backend, DEMO, isCoach, errorText } from './backend.js';
import { OWNER_EMAILS, STUDENT_URL } from './config.js';
import { webPushReady, webPushToken } from './webpush.js';
import { setupGradings, setGradings, drawGradings, gradingsDirty } from './gradings.js';
import {
  $, $$, esc, GRADES, DISCIPLINES, DOJOS, AUDIENCES, CLASS_CHATS, CLASS_JOURNALS, classChatName, renderYear, legendHTML, loadCalendar, calendarYears,
  noticeIsFor, homeworkIsFor, DEFAULT_FEES, FEE_GROUPS, FEE_LEVELS, paypalLink, longDate,
  TYPES, countsAsPaid, paysPerLesson, lessonFeeFor, todayKey, whenText, monthKey, monthName, isMonthly, monthlyFeeFor, onApplication, money, PAY_METHODS, payMethod, shortDate, timeAgo, keyOf, download, toast, busy, messageHTML, wireEdits, editing, licenceHTML, licenceFromForm, studentNoText, taichiRecordHTML, taichiFromForm, taichiLevelName, senseiKey, threadId, threadParts, senseiList, MEDALS, MEDAL_REASONS, medalHTML,
} from './common.js';

let api;
const state = { gch: 'karate', user: null, students: [], notices: [], requests: null, chats: [], open: null, thread: [], view: 'requests', stops: [], stopThread: null, cm: 'private', group: [], journal: [], homework: [] };
const ed = { year: new Date().getFullYear(), days: {}, timings: [], pdf: '', dirty: false, published: false };
const NAME_KEY = 'eh-coach-name';
const savedName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
setupGradings({ api: () => api, students: () => state.students, savedName });

function showError(form, msg) { const el = $('.form-error', form); el.textContent = msg || ''; el.hidden = !msg; }

function show(id) {
  $('#loading').hidden = true;
  $$('.view').forEach(v => { v.hidden = v.id !== 'view-' + id; });
  const inside = !['auth', 'denied'].includes(id);
  $('#coach-tabs').hidden = !inside;
  $('#signout').hidden = !inside;
  $('#dock').hidden = !inside;
  $('#menu-open').hidden = !inside;
  document.body.classList.toggle('has-tabbar', inside);
  document.body.classList.toggle('on-home', id === 'home');
  $$('#coach-tabs button, #dock .tabbar button').forEach(b => b.toggleAttribute('aria-current', b.dataset.go === id));
  const tab = $(`#coach-tabs [data-go="${id}"]`);
  $('#top-title').textContent = inside && id !== 'home' && tab ? tab.firstChild.textContent.trim() : 'Sensei panel';
  if (inside) state.view = id;
  if (id === 'home') drawHome();
  if (id === 'menu') { drawChatList(); drawChannel(); if (state.open) markOpenRead(); }
  if (id === 'homework') drawHomeworkAdmin();
  if (id === 'payments') loadPayments();
  if (id === 'licences') drawLicences();
  if (id === 'taichirecords') drawTaichiRecords();
  if (id === 'medals') drawAwardStudents();
  if (id === 'register') openRegister();
  if (id === 'gradings') drawGradings();
}
// Any [data-go] button (side menu, bottom bar, Home cards) opens that page.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if (!b || !state.user || $('#coach-tabs').hidden) return;
  if (state.view === 'gradings' && b.dataset.go !== 'gradings' && gradingsDirty() && !confirm('Leave this grading sheet without saving your changes?')) return;
  if ($('#side-menu').open) $('#side-menu').close();
  scrollTo(0, 0);
  state.autoStart = false;
  show(b.dataset.go);
  history.replaceState(null, '', '#' + b.dataset.go);
  if (b.dataset.go === 'students') loadStudents();
  if (b.dataset.go === 'coaches') drawCoaches();
});

// ---- auth ----
let mode = 'signin';
$$('[data-auth]').forEach(btn => btn.addEventListener('click', () => {
  mode = btn.dataset.auth;
  $$('[data-auth]').forEach(b => b.setAttribute('aria-selected', b === btn));
  $('.only-signup').hidden = mode !== 'signup';
  $('#forgot').hidden = mode === 'signup';
  const form = $('#form-auth');
  form.password.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
  form.querySelector('[type=submit]').textContent = mode === 'signup' ? 'Create Sensei account' : 'Sign in';
  showError(form);
}));

$('#form-auth').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  showError(form);
  await busy(form.querySelector('[type=submit]'), async () => {
    try {
      if (mode === 'signup') {
        try { localStorage.setItem(NAME_KEY, form.name.value.trim()); } catch { /* storage blocked */ }
        await api.signUp(form.email.value, form.password.value, { coach: true });
      } else {
        await api.signIn(form.email.value, form.password.value);
      }
    } catch (err) { showError(form, errorText(err)); }
  });
});
$('#forgot').addEventListener('click', async () => {
  const form = $('#form-auth');
  if (!form.email.value.trim()) return showError(form, 'Enter your email above first.');
  try { await api.resetPassword(form.email.value); toast('Password reset email sent'); } catch (err) { showError(form, errorText(err)); }
});
$('#signout').addEventListener('click', async () => {
  if (ed.dirty && !confirm('You have unpublished calendar changes. Sign out anyway?')) return;
  // Stop notifications to this device once signed out.
  if (state.pushToken) { try { await api.removeCoachDevice(state.user.uid, state.user.email, state.pushToken); } catch (e) { console.warn(e); } state.pushToken = null; }
  api.signOut();
});
$('#denied-signout').addEventListener('click', () => api.signOut());
// Check again: reload the account first, so a just-confirmed email counts.
async function recheck() {
  if (!state.user) return;
  let user = state.user;
  try { user = (await api.reloadUser()) || user; } catch (e) { console.warn(e); }
  await onAuth(user);
}
$('#recheck').addEventListener('click', e => busy(e.currentTarget, recheck));
$('#resend-verify').addEventListener('click', e => busy(e.currentTarget, async () => {
  try { await api.sendVerification(); toast('Link sent again to ' + state.user.email); } catch (err) { toast(errorText(err), 'bad'); }
}));
// A new Sensei account confirms its email once (see isCoach in backend.js).
async function showVerify(user) {
  $('#denied-title').textContent = 'Confirm your email';
  $('#denied-why').innerHTML = `To keep students’ details safe, new Sensei accounts confirm their email once. We’ve sent a link to <b>${esc(user.email)}</b>: tap it (check your junk folder too), then come back and tap <i>Continue</i>.`;
  $('#recheck').textContent = 'Continue';
  $('#resend-verify').hidden = false;
  show('denied');
  const k = 'eh-verify-sent:' + user.uid;
  let sent = null;
  try { sent = sessionStorage.getItem(k); } catch { /* storage blocked */ }
  if (sent) return;
  try { await api.sendVerification(); try { sessionStorage.setItem(k, '1'); } catch { /* storage blocked */ } } catch (err) { console.warn(err); }
}

// ---- notifications for Sensei: students' messages, join requests and PayPal payments ----
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function coachPush(ask) {
  try {
    const t = await webPushToken(ask);
    if (t && state.user) { await api.addCoachDevice(state.user.uid, state.user.email, t); state.pushToken = t; }
    if (ask) toast(t ? 'Notifications on for this device.' : 'Notifications are off. You can allow them in your device’s Settings.');
  } catch (err) { console.warn(err); if (ask) toast('Couldn’t turn on notifications. Please try again.', 'bad'); }
  drawNotify();
}
function drawNotify() {
  const on = !!state.pushToken;
  let can = false, status;
  if (DEMO) status = 'Notifications work once the Sensei panel is connected to Firebase.';
  else if (webPushReady()) {
    can = !on && Notification.permission !== 'denied';
    status = on ? 'On for this device.' : Notification.permission === 'denied' ? 'Blocked in your browser settings. Allow notifications for this site to turn them on.' : 'Off for this device.';
  } else if (isIOS && !standalone()) status = 'On iPad and iPhone, first add the Sensei panel to your home screen (Share → Add to Home Screen), open it from there, then turn on notifications.';
  else status = 'Notifications aren’t available on this device yet.';
  $$('[data-notify-on]').forEach(b => { b.hidden = !can; });
  $('#notify-status').textContent = status;
}
document.addEventListener('click', e => { if (e.target.closest('[data-notify-on]')) coachPush(true); });
// Tapping a notification opens the right tab (e.g. #requests).
addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (state.user && $('#view-' + id) && !['auth', 'denied'].includes(id) && !$('#coach-tabs').hidden) show(id);
});

async function onAuth(user) {
  state.stops.forEach(stop => stop && stop());
  state.stops = [];
  closeChat();
  state.requests = null;
  state.user = user;
  if (!user) { show('auth'); return; }
  const coach = await isCoach(user);
  if (coach === 'verify') { showVerify(user); return; }
  if (!coach) {
    $('#denied-title').textContent = 'Not a Sensei account yet';
    $('#denied-why').innerHTML = `<b>${esc(user.email)}</b> isn’t on the Sensei list. Ask the head Sensei to add it under <i>Sensei</i>, then tap “Check again”.`;
    $('#recheck').textContent = 'Check again';
    $('#resend-verify').hidden = true;
    show('denied');
    return;
  }
  if (!DEMO && webPushReady() && Notification.permission === 'granted') coachPush(false); else drawNotify();
  $('#form-notice [name=from]').value = savedName();
  $('#reply-from').value = savedName();
  $('#form-homework').from.value = savedName();
  // One group chat and one training journal per class; Sensei see them all (state.gch is the class open).
  [...Object.keys(CLASS_CHATS), ...Object.keys(CLASS_JOURNALS)].forEach(id => state.stops.push(api.watchChannel(id, list => { state[id] = list; drawChannel(); })));
  state.stops.push(api.watchAwards(list => { state.awards = list; drawAwards(); drawHome(); }));
  state.stops.push(api.watchGradings(setGradings));
  state.stops.push(api.watchPaymentsForMonth(monthKey(), list => { state.monthPay = list; drawHome(); }));
  $('#side-email').textContent = user.email;
  $('#form-award').from.value = savedName();
  state.stops.push(api.watchHomework(list => { state.homework = list; drawHomeworkAdmin(); }));
  state.stops.push(api.watchNotifications(list => { state.notices = list; drawSent(); }));
  state.stops.push(api.watchRequests(onRequests));
  state.myKey = senseiKey(user.email);
  state.isHead = OWNER_EMAILS.map(e => e.toLowerCase()).includes(user.email);
  state.reports = [];
  drawReports();
  if (state.isHead) state.stops.push(api.watchReports(list => { state.reports = list; drawReports(); }));
  state.stops.push(api.watchChats(list => { state.chats = list; drawChatList(); drawMenuCount(); }, state.isHead ? null : state.myKey));
  loadSenseis();
  await loadStudents();
  await loadYear(ed.year);
  state.calYears = await api.listCalendarYears().catch(() => null);
  if (state.calYears) state.calYears = [...state.calYears, 2026];
  drawHome();
  const start = location.hash.slice(1);
  const chosen = ['home', 'requests', 'menu', 'notices', 'homework', 'payments', 'students', 'licences', 'taichirecords', 'register', 'medals', 'calendar', 'coaches'].includes(start);
  if (start === 'payments') loadPayments();
  show(chosen ? start : 'home');
  state.autoStart = false;
  if (start === 'coaches') drawCoaches();
}

// ---- join requests ----
function onRequests(list) {
  const before = state.requests;
  state.requests = list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (!before && list.length && state.autoStart && state.view === 'menu') show('requests');
  if (before) {
    list.filter(r => !before.some(x => x.id === r.id)).forEach(r => {
      toast('New join request: ' + r.name);
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('New join request', { body: r.name + ' wants to join EmptyHands', tag: 'req-' + r.id }); } catch { /* not allowed here */ }
      }
    });
  }
  $('#request-count').textContent = list.length || '';
  $('#dock-requests').hidden = !list.length; $('#dock-requests').textContent = list.length;
  drawHome();
  document.title = (list.length ? `(${list.length}) ` : '') + 'EmptyHands · Sensei panel';
  drawRequests();
}
function drawRequests() {
  const list = state.requests || [];
  $('#coach-alerts').hidden = !('Notification' in window) || Notification.permission !== 'default';
  $('#request-list').innerHTML = list.length ? list.map(r => `
    <article class="card request">
      <div class="request-main">
        <h3>${esc(r.name)}</h3>
        ${r.guardian ? `<p class="muted">Parent / guardian: ${esc(r.guardian)}</p>` : ''}
        <p>${(r.disciplines || []).map(d => `<span class="tag">${DISCIPLINES[d] || esc(d)}</span>`).join(' ')}
          <span class="tag">${DOJOS[r.dojo] || '—'}</span> <span class="tag">${GRADES[r.grade] || '—'}</span></p>
        <p class="fine"><a href="mailto:${esc(r.email)}">${esc(r.email)}</a>${r.phone ? ` · <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>` : ''} · asked ${r.createdAt ? timeAgo(r.createdAt) : ''}</p>
      </div>
      <div class="request-actions">
        <button class="btn btn--seal btn--sm" data-accept="${esc(r.id)}">Accept</button>
        <button class="btn btn--ghost btn--sm" data-decline="${esc(r.id)}">Decline</button>
      </div>
    </article>`).join('') : '<div class="empty"><span aria-hidden="true">迎</span><p>No requests waiting. New student sign-ups will appear here.</p></div>';
}
$('#request-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-accept], [data-decline]');
  if (!b) return;
  const accept = 'accept' in b.dataset;
  const uid = b.dataset.accept || b.dataset.decline;
  const r = (state.requests || []).find(x => x.id === uid);
  if (!accept && !confirm(`Decline ${r ? r.name : 'this request'}? They won’t be able to use EmptyHands chats.`)) return;
  await busy(b, async () => {
    try {
      await api.saveProfile(uid, accept ? { role: 'student', acceptedAt: Date.now() } : { role: 'declined' });
      toast(accept ? `${r.name} accepted and added to EmptyHands chats` : `${r.name}’s request declined`);
      loadStudents();
    } catch (err) { toast(errorText(err), 'bad'); }
  });
});
$('#coach-alerts').addEventListener('click', async () => {
  const res = await Notification.requestPermission();
  toast(res === 'granted' ? 'Pop-up alerts on while this panel is open.' : 'Alerts are off. You can change this in your browser settings.');
  drawRequests();
});

// ---- EmptyHands chats: private chat with each student's family ----
// Students message Sensei privately in one chat that every Sensei shares (chats/{studentUid}).
// (Older chats with a single Sensei, chats/{uid}~{key}, are no longer shown.)
const myChat = tid => threadParts(tid).key === 'all';
const unreadChat = c => c && myChat(c.id) && c.lastFrom === 'student' && (c.lastAt || 0) > (c.coachReadAt || 0);
// How many of a student's messages are unread (chats from before the count existed show as 1).
const unreadCount = c => (unreadChat(c) ? Math.max(c.coachUnread || 0, 1) : 0);
function drawMenuCount() {
  const n = state.chats.reduce((sum, c) => sum + unreadCount(c), 0);
  $('#menu-count').textContent = n > 99 ? '99+' : n || '';
  $('#dock-chats').hidden = !n; $('#dock-chats').textContent = n > 99 ? '99+' : n;
  drawHome();
  $('[data-cm=private] .dot').hidden = !n;
}

// Group chats and training journals, one of each per class: only that class and Sensei can see
// them; Sensei can delete any message.
$('.menu-switch').addEventListener('click', e => {
  const b = e.target.closest('[data-cm]');
  if (!b || b.dataset.cm === state.cm) return;
  state.cm = b.dataset.cm;
  editing.id = null;
  $$('.menu-switch [data-cm]').forEach(x => x.setAttribute('aria-selected', x === b));
  drawChannel();
  fadeIn(state.cm === 'private' ? $('#menu-layout') : $('#channel-pane'));
});
// Fade a panel in when switching to it.
function fadeIn(el) { el.classList.remove('fade-in'); void el.offsetWidth; el.classList.add('fade-in'); }
// The Group and Journal tabs stand for that tab's channel in the class that's open.
const chId = () => (state.cm === 'group' || state.cm === 'journal' ? `${state.cm}-${state.gch}` : state.cm);
function drawChannel() {
  const ch = state.cm;
  $('#menu-layout').hidden = ch !== 'private';
  $('#channel-pane').hidden = ch === 'private';
  if (ch === 'private') return;
  const cid = chId();
  const name = classChatName(cid);
  $('#group-pick').hidden = false;
  $('#group-pick').setAttribute('aria-label', ch === 'journal' ? 'Which class training journal' : 'Which class group chat');
  $('#group-pick').innerHTML = Object.values(CLASS_CHATS).map(c => `<button type="button" class="chip" role="tab" data-gch="${c}" aria-selected="${c === state.gch}">${DISCIPLINES[c]}</button>`).join('');
  $('#channel-intro').textContent = ch === 'group'
    ? `${name} group chat: students in the ${name} classes, their families and Sensei. Your messages show in bold.`
    : `${name} training journal: students in the ${name} classes share what they’ve practised. Reply to encourage them; your messages show in bold.`;
  $('#channel-text').placeholder = ch === 'group' ? `Write to the ${name} group…` : `Reply in the ${name} training journal…`;
  const feed = $('#channel-feed');
  const list = state[cid] || [];
  feed.innerHTML = list.length ? list.map(m => messageHTML(m, m.from === 'coach', true, mineCoach(m))).join('')
    : '<p class="muted fine center">Nothing here yet.</p>';
  if (!editing.id) feed.scrollTop = feed.scrollHeight;
}
$('#group-pick').addEventListener('click', e => {
  const b = e.target.closest('[data-gch]');
  if (!b || b.dataset.gch === state.gch) return;
  state.gch = b.dataset.gch;
  editing.id = null;
  drawChannel();
  fadeIn($('#channel-pane'));
});
$('#channel-feed').addEventListener('click', async e => {
  const b = e.target.closest('[data-delmsg]');
  if (!b || !confirm('Delete this message for everyone?')) return;
  try { await api.deleteChannelMessage(chId(), b.dataset.delmsg); } catch (err) { toast(errorText(err), 'bad'); }
});
// Sensei can edit what they wrote themselves.
const mineCoach = m => m.from === 'coach' && (!m.uid || m.uid === state.user.uid);
wireEdits($('#channel-feed'), {
  find: id => (state[chId()] || []).find(m => m.id === id),
  save: (id, text) => api.editChannelMessage(chId(), id, text),
  redraw: () => drawChannel(),
  fail: err => toast(errorText(err), 'bad'),
});
const channelText = $('#channel-text');
channelText.addEventListener('input', () => { channelText.style.height = 'auto'; channelText.style.height = Math.min(channelText.scrollHeight, 160) + 'px'; });
channelText.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) { e.preventDefault(); $('#form-channel').requestSubmit(); } });
$('#form-channel').addEventListener('submit', async e => {
  e.preventDefault();
  const text = channelText.value.trim();
  if (!text || state.cm === 'private') return;
  const author = $('#reply-from').value.trim() || savedName() || 'Sensei';
  await busy(e.target.querySelector('[type=submit]'), async () => {
    try {
      await api.postChannel(chId(), { text, from: 'coach', author, uid: state.user.uid });
      channelText.value = ''; channelText.style.height = 'auto';
    } catch (err) { toast(errorText(err), 'bad'); }
  });
});

// ---- payments (card through Stripe, and PayPal) ----
const pay = { fees: [], dirty: false };
async function loadPayments() {
  if (pay.dirty) return;
  let s = null;
  try { s = await api.getPayments(); } catch (err) { toast(errorText(err), 'bad'); }
  api.getCards().then(drawCards, () => drawCards(null));
  $('#paypal-account').value = (s && s.paypal) || '';
  $('#auto-remind').checked = !!(s && s.autoRemind);
  pay.fees = structuredClone((s && s.fees) || DEFAULT_FEES);
  drawFees();
  if (!pay.month) pickMonth(monthKey());
}

// Card, Apple Pay and Google Pay: switched on by the deploy when there's a Stripe key (see cards.js).
function drawCards(c) {
  $('#cards-status').innerHTML = c && c.on
    ? `<h2>Card, Apple Pay and Google Pay <span class="tag tag--ok">On${c.test ? ' · test mode' : ''}</span></h2>
      <p class="muted fine">Students can pay their fees by card, Apple Pay or Google Pay in the app. The money goes to the dojo’s Stripe account, which pays it into the dojo’s bank account. See every payment and payout at <a href="https://dashboard.stripe.com/payments" target="_blank" rel="noopener">dashboard.stripe.com</a>.${c.test ? ' <b>Test mode:</b> no real money is taken. Put the live secret key in the STRIPE_SECRET_KEY secret to take real payments.' : ''}</p>`
    : `<h2>Card, Apple Pay and Google Pay <span class="tag">Off</span></h2>
      <p class="muted fine">To let students pay by card, Apple Pay or Google Pay straight to the dojo’s bank account: open a free Stripe account at <a href="https://dashboard.stripe.com/register" target="_blank" rel="noopener">stripe.com</a> with the dojo’s bank details, then add its secret key (Developers → API keys) as the <b>STRIPE_SECRET_KEY</b> secret of the emptyhands.control.panel repository on GitHub and run <i>Deploy Firebase</i>. Until then, students pay with PayPal or at the dojo.</p>`;
}

// ---- who has paid ----
function pickMonth(m) {
  pay.month = m;
  const months = [];
  for (let i = 0; i < 6; i++) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(monthKey(d)); }
  $('#paid-month').innerHTML = months.map(k => `<option value="${k}"${k === m ? ' selected' : ''}>${monthName(k)}</option>`).join('');
  if (pay.stop) pay.stop();
  pay.stop = api.watchPaymentsForMonth(m, list => { pay.list = list; drawPaid(); });
}
$('#paid-month').addEventListener('change', e => pickMonth(e.target.value));
const reminded = s => ((s.feeReminded || {})[pay.month]) || 0;
// Exempt students and those paying by direct debit are never sent payment reminders.
const noReminders = s => !!(s.feesExempt || s.directDebit);
function paidRows() {
  return state.students.filter(s => s.role === 'student').map(s => ({ s, pmt: (pay.list || []).find(x => x.uid === s.id && countsAsPaid(x, s)) }));
}
function drawPaid() {
  const rows = paidRows();
  const due = rows.filter(r => !noReminders(r.s));
  const paid = due.filter(r => r.pmt).length;
  const unpaid = due.filter(r => !r.pmt);
  const dd = rows.filter(r => r.s.directDebit && !r.s.feesExempt).length;
  $('#paid-summary').textContent = [due.length && `· ${paid} of ${due.length} paid`, dd && `· ${dd} on direct debit`].filter(Boolean).join(' ');
  $('#remind-all').disabled = !unpaid.length;
  $('#remind-all').textContent = unpaid.length ? `Remind everyone unpaid (${unpaid.length})` : 'Everyone has paid';
  rows.sort((a, b) => !!a.pmt - !!b.pmt || noReminders(a.s) - noReminders(b.s) || !!a.s.feesExempt - !!b.s.feesExempt || a.s.name.localeCompare(b.s.name));
  $('#paid-rows').innerHTML = rows.map(({ s, pmt }) => `<tr>
    <td data-th="Student"><b>${esc(s.name)}</b>${s.guardian ? `<small>Parent: ${esc(s.guardian)}</small>` : ''}</td>
    <td data-th="Belt">${GRADES[s.grade] || '—'}${paysPerLesson(s) ? '<small>Pays per lesson</small>' : ''}${feeLine(s)}</td>
    <td data-th="Status">${s.feesExempt ? '<span class="tag">Exempt</span>'
      : s.directDebit && !pmt ? '<span class="tag">Direct debit</span> <small>no reminders</small>'
      : pmt ? `<span class="tag tag--ok">Paid</span> ${money(pmt.amount)} · ${payMethod(pmt)} · ${new Date(pmt.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
      : `<span class="tag tag--seal">Unpaid</span>${reminded(s) ? ` <small>reminded ${timeAgo(reminded(s))}</small>` : ''}`}</td>
    <td>${pmt ? `<button class="linkish" data-unpay="${esc(pmt.id)}">Undo</button>`
      : s.feesExempt ? `<button class="linkish" data-exempt="${esc(s.id)}">Not exempt</button>`
      : s.directDebit ? `<button class="linkish" data-markpaid="${esc(s.id)}">Mark paid</button> <button class="linkish" data-dd="${esc(s.id)}">Not direct debit</button>`
      : `<button class="linkish" data-markpaid="${esc(s.id)}">Mark paid</button> <button class="linkish" data-remind="${esc(s.id)}">Remind</button> <button class="linkish" data-dd="${esc(s.id)}">Direct debit</button> <button class="linkish" data-exempt="${esc(s.id)}">Exempt</button>`}</td>
  </tr>`).join('') || '<tr><td colspan="4" class="muted">No accepted students yet.</td></tr>';
  const strays = (pay.list || []).filter(x => !x.uid || !state.students.some(s => s.id === x.uid));
  $('#unmatched').innerHTML = strays.length ? `<h3>Online payments not linked to a student</h3><ul class="plain">${strays.map(x => `<li><span>${money(x.amount)} · ${esc(x.feeName || '')} · ${esc(x.payer || '')}</span><button class="linkish danger" data-unpay="${esc(x.id)}">Remove</button></li>`).join('')}</ul>` : '';
}
// Brown belt and above: "£45 a month · Change", or "On application · Set fee".
function feeLine(s) {
  if (!onApplication(s)) return '';
  const n = Number(s.monthlyFee) || 0;
  return `<small class="fee-line">${n > 0 ? `${money(n)} a month` : 'Fee on application'} · <button type="button" class="linkish" data-setfee="${esc(s.id)}">${n > 0 ? 'Change' : 'Set fee'}</button></small>`;
}
let feeFor = null;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-setfee]');
  if (!b) return;
  feeFor = state.students.find(x => x.id === b.dataset.setfee);
  if (!feeFor) return;
  const f = $('#form-fee');
  f.reset();
  showError(f);
  f.amount.value = Number(feeFor.monthlyFee) > 0 ? feeFor.monthlyFee : '';
  $('#fee-title').textContent = `${feeFor.name}’s monthly fee`;
  $('#fee-clear').hidden = !(Number(feeFor.monthlyFee) > 0);
  $('#fee-dialog').showModal();
});
$('#form-fee').addEventListener('submit', async e => {
  const v = e.submitter && e.submitter.value;
  if (v === 'cancel' || !feeFor) return;
  e.preventDefault();
  const f = e.target;
  const amount = v === 'clear' ? 0 : Math.round(Number(f.amount.value) * 100) / 100;
  if (v !== 'clear' && !(amount >= 1 && amount <= 500)) return showError(f, 'Please enter a monthly fee between £1 and £500.');
  await busy(f.querySelector(`[value=${v === 'clear' ? 'clear' : 'save'}]`), async () => {
    try {
      await api.saveProfile(feeFor.id, { monthlyFee: amount });
      feeFor.monthlyFee = amount;
      $('#fee-dialog').close();
      toast(amount ? `${feeFor.name} pays ${money(amount)} a month. They can pay it in the app now.` : `${feeFor.name}’s fee is back to “on application”`);
      drawPaid(); drawStudents();
    } catch (err) { showError(f, errorText(err)); }
  });
});

async function remind(s) {
  const author = savedName() || 'Sensei';
  const text = `Hi ${s.name.split(' ')[0]}, just a reminder that your ${monthName(pay.month)} fees haven’t been paid yet. You can pay in the app under Home → Pay fees, or at the dojo. Thank you!`;
  await api.sendMessage(s.id, s.name, { text, from: 'coach', author, uid: state.user.uid });
  const feeReminded = { ...(s.feeReminded || {}), [pay.month]: Date.now() };
  await api.saveProfile(s.id, { feeReminded });
  s.feeReminded = feeReminded;
}
$('#paid-rows').addEventListener('click', async e => {
  const b = e.target.closest('[data-markpaid], [data-remind], [data-unpay], [data-exempt], [data-dd]');
  if (!b) return;
  const d = b.dataset;
  const s = state.students.find(x => x.id === (d.markpaid || d.remind || d.exempt || d.dd));
  try {
    if (d.markpaid) {
      const f = $('#form-paid');
      f.reset();
      $('#paid-title').textContent = 'Mark ' + s.name + ' as paid';
      $('#paid-dialog').dataset.uid = s.id;
      f.plan.value = paysPerLesson(s) ? 'lesson' : 'monthly';
      paidPlan(s);
      showError(f);
      $('#paid-dialog').showModal();
    } else if (d.unpay) {
      if (!confirm('Remove this payment record?')) return;
      await api.deletePayment(d.unpay);
    } else if (d.remind) {
      await busy(b, () => remind(s));
      toast(`Reminder sent to ${s.name}`); drawPaid();
    } else if (d.exempt) {
      s.feesExempt = !s.feesExempt;
      await api.saveProfile(s.id, { feesExempt: s.feesExempt });
      drawPaid();
    } else if (d.dd) {
      s.directDebit = !s.directDebit;
      await api.saveProfile(s.id, { directDebit: s.directDebit });
      toast(s.directDebit ? `${s.name} pays by direct debit: no payment reminders` : `${s.name} is no longer on direct debit`);
      drawPaid();
    }
  } catch (err) { toast(errorText(err), 'bad'); }
});
// The fee for the plan picked in Mark paid: monthly, or per lesson.
const planFee = (s, plan) => plan === 'lesson'
  ? lessonFeeFor(pay.fees, s) || { name: 'Per lesson', price: '' }
  : monthlyFeeFor(pay.fees, s) || { name: 'Monthly fee', price: '' };
function paidPlan(s) {
  const f = $('#form-paid');
  const fee = planFee(s, f.plan.value);
  f.amount.value = fee.price;
  $('#paid-month-label').textContent = monthName(pay.month) + ' · ' + fee.name;
}
$('#form-paid').addEventListener('change', e => {
  if (e.target.name !== 'plan') return;
  const s = state.students.find(x => x.id === $('#paid-dialog').dataset.uid);
  if (s) paidPlan(s);
});
$('#form-paid').addEventListener('submit', async e => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  e.preventDefault();
  const f = e.target;
  const amount = Number(f.amount.value);
  if (!(amount > 0)) return showError(f, 'Please enter the amount they paid.');
  const s = state.students.find(x => x.id === $('#paid-dialog').dataset.uid);
  const plan = f.plan.value === 'lesson' ? 'lesson' : 'monthly';
  const fee = planFee(s, plan);
  await busy(f.querySelector('[value=save]'), async () => {
    try {
      // Remember whether they pay monthly or per lesson, so next time it's already picked.
      if ((s.payPlan || 'monthly') !== plan) { await api.saveProfile(s.id, { payPlan: plan }); s.payPlan = plan; }
      await api.addPayment({ uid: s.id, name: s.name, feeId: fee.id || '', feeName: fee.name, amount, month: pay.month, kind: plan, method: f.method.value, by: savedName() || state.user.email });
      $('#paid-dialog').close();
      toast(`${s.name} marked as paid`);
    } catch (err) { showError(f, errorText(err)); }
  });
});
$('#unmatched').addEventListener('click', async e => {
  const b = e.target.closest('[data-unpay]');
  if (b && confirm('Remove this payment record?')) { try { await api.deletePayment(b.dataset.unpay); } catch (err) { toast(errorText(err), 'bad'); } }
});
$('#remind-all').addEventListener('click', e => busy(e.currentTarget, async () => {
  const unpaid = paidRows().filter(r => !noReminders(r.s) && !r.pmt).map(r => r.s);
  if (!unpaid.length || !confirm(`Send a payment reminder to ${unpaid.length} student${unpaid.length === 1 ? '' : 's'}?`)) return;
  let n = 0;
  for (const s of unpaid) { try { await remind(s); n++; } catch (err) { console.warn(err); } }
  toast(`Reminder sent to ${n} student${n === 1 ? '' : 's'}`);
  drawPaid();
}));
$('#auto-remind').addEventListener('change', () => { pay.dirty = true; toast('Press Save to keep this setting'); });
const opts = (map, v, blank) => (blank ? `<option value="">${blank}</option>` : '') + Object.entries(map).map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('');
function drawFees() {
  $('#fee-rows').innerHTML = pay.fees.map((f, i) => `<tr data-i="${i}">
    <td data-th="Group"><select data-k="group">${opts(FEE_GROUPS, f.group || 'other')}</select></td>
    <td data-th="Fee"><input data-k="name" value="${esc(f.name)}" maxlength="80" aria-label="Fee name"></td>
    <td data-th="Price"><input data-k="price" type="number" min="0" step="0.5" value="${esc(f.price)}" aria-label="Price in pounds"></td>
    <td data-th="Per"><input data-k="per" value="${esc(f.per || '')}" maxlength="20" placeholder="e.g. month" aria-label="Per"></td>
    <td data-th="Note"><input data-k="note" value="${esc(f.note || '')}" maxlength="100" aria-label="Note"></td>
    <td data-th="Level"><select data-k="level">${opts(FEE_LEVELS, f.level || '', 'Any')}</select></td>
    <td><button type="button" class="linkish" data-copy="${i}">Copy link</button> <button type="button" class="linkish danger" data-delfee="${i}">Remove</button></td>
  </tr>`).join('') || '<tr><td colspan="7" class="muted">No fees — add one.</td></tr>';
}
$('#fee-rows').addEventListener('input', e => {
  const el = e.target.closest('[data-k]');
  if (!el) return;
  const f = pay.fees[+el.closest('tr').dataset.i];
  f[el.dataset.k] = el.dataset.k === 'price' ? Number(el.value) : el.value.trim();
  if (el.dataset.k === 'level' && !el.value) delete f.level;
  pay.dirty = true;
});
$('#paypal-account').addEventListener('input', () => { pay.dirty = true; });
$('#fee-rows').addEventListener('click', async e => {
  const del = e.target.closest('[data-delfee]');
  const copy = e.target.closest('[data-copy]');
  if (del) { pay.fees.splice(+del.dataset.delfee, 1); pay.dirty = true; drawFees(); }
  if (copy) {
    const paypal = $('#paypal-account').value.trim();
    if (!paypal) return toast('Add your PayPal account first', 'bad');
    const link = paypalLink(paypal, pay.fees[+copy.dataset.copy]);
    try { await navigator.clipboard.writeText(link); toast('PayPal link copied — paste it into a message or notice'); }
    catch { prompt('Copy this PayPal link:', link); }
  }
});
$('#add-fee').addEventListener('click', () => {
  pay.fees.push({ id: 'f' + Date.now().toString(36), group: 'other', name: 'New fee', price: 10, per: '', note: '' });
  pay.dirty = true; drawFees();
  $('#fee-rows tr:last-child [data-k=name]').select();
});
$('#reset-fees').addEventListener('click', () => {
  if (!confirm('Replace the list with the prices from the website’s Fees page?')) return;
  pay.fees = structuredClone(DEFAULT_FEES); pay.dirty = true; drawFees();
});
$('#save-payments').addEventListener('click', e => busy(e.currentTarget, async () => {
  const paypal = $('#paypal-account').value.trim();
  const bad = pay.fees.find(f => !f.name || !(f.price > 0));
  if (bad) return toast('Every fee needs a name and a price above £0', 'bad');
  if (paypal && !/^(\S+@\S+\.\S+|[A-Z0-9]{10,16})$/i.test(paypal)) return toast('That doesn’t look like a PayPal email or merchant ID', 'bad');
  try {
    await api.savePayments({ paypal, fees: pay.fees, autoRemind: $('#auto-remind').checked });
    pay.dirty = false;
    toast(paypal ? 'Saved — students can now pay with PayPal' : 'Saved. Add your PayPal account so students can pay.');
  } catch (err) { toast(errorText(err), 'bad'); }
}));

// ---- homework ----
function drawHomeworkTargets() {
  const sel = $('#hw-target');
  const keep = sel.value;
  const students = state.students.filter(s => s.role === 'student');
  sel.innerHTML = '<optgroup label="Groups">' + Object.entries(AUDIENCES).map(([k, v]) => `<option value="a:${k}">${v}</option>`).join('') + '</optgroup>'
    + (students.length ? '<optgroup label="One student">' + students.map(s => `<option value="s:${esc(s.id)}">${esc(s.name)}</option>`).join('') + '</optgroup>' : '');
  if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
}
function hwTargets(h) { return state.students.filter(s => s.role === 'student' && homeworkIsFor(h, s.id, s)); }
function drawHomeworkAdmin() {
  const box = $('#hw-admin');
  if (!box) return;
  box.innerHTML = state.homework.length ? state.homework.map(h => {
    const who = hwTargets(h);
    const done = who.filter(s => (s.homeworkDone || {})[h.id]);
    const todo = who.filter(s => !(s.homeworkDone || {})[h.id]);
    const pct = who.length ? Math.round(done.length / who.length * 100) : 0;
    const forWho = h.student ? (state.students.find(s => s.id === h.student) || {}).name || 'One student' : AUDIENCES[h.audience] || 'Everyone';
    return `<article class="card">
      <header class="notice-head"><span class="aud eyebrow">${esc(forWho)}${h.due ? ' · due ' + shortDate(h.due) : ''}</span></header>
      <h3>${esc(h.title)}</h3>
      ${h.details ? `<p class="muted">${esc(h.details).replace(/\n/g, '<br>')}</p>` : ''}
      <div class="hw-progress" aria-hidden="true"><span style="width:${pct}%"></span></div>
      <p class="fine"><b>${done.length} of ${who.length}</b> done · set ${timeAgo(h.createdAt)}${h.from ? ' by ' + esc(h.from) : ''}${h.editedAt ? ' · edited' : ''}</p>
      ${who.length ? `<details><summary>Who’s done it</summary><ul>
        ${done.map(s => `<li class="done">✓ ${esc(s.name)}</li>`).join('')}${todo.map(s => `<li>${esc(s.name)} — not yet</li>`).join('')}</ul></details>` : ''}
      <p class="row-actions"><button class="linkish" data-edithw="${esc(h.id)}">Edit</button> <button class="linkish danger" data-delhw="${esc(h.id)}">Delete</button></p>
    </article>`;
  }).join('') : '<div class="empty"><span aria-hidden="true">宿</span><p>No homework set yet.</p></div>';
}
// Editing homework: the Set homework form fills in with it and saves the changes instead.
let editingHw = null;
function hwFormMode(h) {
  const form = $('#form-homework');
  editingHw = h ? h.id : null;
  $('#hw-form-title').textContent = h ? 'Edit homework' : 'Set homework';
  $('#hw-submit').textContent = h ? 'Save changes' : 'Send homework';
  $('#hw-cancel').hidden = !h;
  showError(form);
  if (!h) { form.title.value = ''; form.details.value = ''; form.due.value = ''; return; }
  const target = h.student ? 's:' + h.student : 'a:' + (h.audience || 'all');
  if (![...form.target.options].some(o => o.value === target)) form.target.add(new Option(h.student ? 'One student' : AUDIENCES[h.audience] || 'Everyone', target));
  form.target.value = target;
  form.title.value = h.title || ''; form.details.value = h.details || ''; form.due.value = h.due || ''; form.from.value = h.from || '';
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  form.title.focus({ preventScroll: true });
}
$('#hw-cancel').addEventListener('click', () => hwFormMode(null));
$('#hw-admin').addEventListener('click', async e => {
  const ed = e.target.closest('[data-edithw]');
  if (ed) { const h = state.homework.find(x => x.id === ed.dataset.edithw); if (h) hwFormMode(h); return; }
  const b = e.target.closest('[data-delhw]');
  if (!b || !confirm('Delete this homework for everyone?')) return;
  try { await api.deleteHomework(b.dataset.delhw); if (editingHw === b.dataset.delhw) hwFormMode(null); toast('Homework deleted'); } catch (err) { toast(errorText(err), 'bad'); }
});
$('#refresh-hw').addEventListener('click', e => busy(e.currentTarget, loadStudents));
$('#form-homework').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  showError(form);
  const [kind, val] = form.target.value.split(':');
  const h = { title: form.title.value.trim(), details: form.details.value.trim(), due: form.due.value || '', from: form.from.value.trim(), ...(kind === 's' ? { student: val, audience: 'all' } : { student: '', audience: val }) };
  if (!h.title) return showError(form, 'Please say what the homework is.');
  await busy(form.querySelector('[type=submit]'), async () => {
    try {
      if (editingHw) {
        await api.updateHomework(editingHw, h);
        hwFormMode(null);
        toast('Homework updated');
      } else {
        await api.addHomework(h);
        form.title.value = ''; form.details.value = ''; form.due.value = '';
        toast('Homework sent — ' + hwTargets({ ...h, id: '' }).length + ' student(s) will see it');
      }
      try { localStorage.setItem(NAME_KEY, h.from); } catch { /* storage blocked */ }
    } catch (err) { showError(form, errorText(err)); }
  });
});
function drawChatList() {
  const q = $('#chat-search').value.trim().toLowerCase();
  const chats = Object.fromEntries(state.chats.map(c => [c.id, c]));
  const students = state.students.filter(s => s.role === 'student')
    .filter(s => !q || [s.name, s.guardian, s.email].some(v => (v || '').toLowerCase().includes(q)));
  // One private chat per student, shared by every Sensei.
  const rows = students.map(s => ({ tid: s.id, s, chat: chats[s.id] })).sort((a, b) => ((b.chat && b.chat.lastAt) || 0) - ((a.chat && a.chat.lastAt) || 0) || (a.s.name || '').localeCompare(b.s.name || ''));
  $('#chat-list').innerHTML = rows.length ? rows.map(({ tid, s, chat }) => `
    <li><button type="button" class="chat-item${unreadChat(chat) ? ' is-unread' : ''}${state.open === tid ? ' is-open' : ''}" data-chat="${esc(tid)}">
      <b>${esc(s.name)}${unreadChat(chat) ? ` <span class="unread-n">${unreadCount(chat)}</span>` : ''}</b>${chat ? `<time>${timeAgo(chat.lastAt)}</time>` : ''}
      <small>${chat ? (chat.lastFrom === 'coach' ? 'Sensei: ' : '') + esc(chat.lastText) : esc(s.guardian ? 'Parent: ' + s.guardian : 'No messages yet')}</small>
    </button></li>`).join('') : '<li class="muted fine">No accepted students yet.</li>';
}
$('#chat-search').addEventListener('input', drawChatList);
$('#chat-list').addEventListener('click', e => {
  const b = e.target.closest('[data-chat]');
  if (b) openChat(b.dataset.chat);
});
$('#chat-back').addEventListener('click', closeChat);

function openChat(tid) {
  closeChat();
  const uid = threadParts(tid).student;
  const s = state.students.find(x => x.id === uid);
  state.open = tid;
  $('#chat-name').textContent = s ? s.name : 'Student';
  $('#chat-sub').innerHTML = s ? [s.guardian && 'Parent: ' + esc(s.guardian), (s.disciplines || []).map(d => DISCIPLINES[d]).join(', '), DOJOS[s.dojo], GRADES[s.grade]].filter(Boolean).join(' · ') : '';
  $('#chat-empty').hidden = true;
  $('#chat-open').hidden = false;
  fadeIn($('#chat-open'));
  $('#menu-layout').classList.add('is-open');
  state.stopThread = api.watchThread(tid, list => { state.thread = list; drawThread(); markOpenRead(); });
  drawThreadPick();
  // The head Sensei can read other Sensei's private chats but not reply in them.
  const canSend = myChat(tid);
  $('#form-reply').hidden = !canSend;
  $('#chat-readonly').hidden = canSend;
  drawChatList();
  $('#reply-text').focus();
}
function closeChat() {
  if (state.stopThread) state.stopThread();
  state.stopThread = null; state.open = null; state.thread = [];
  $('#chat-open').hidden = true;
  $('#chat-empty').hidden = false;
  $('#menu-layout').classList.remove('is-open');
  drawChatList();
}
wireEdits($('#chat-feed'), {
  find: id => state.thread.find(m => m.id === id),
  save: (id, text) => api.editMessage(state.open, id, text),
  redraw: () => drawThread(),
  fail: err => toast(errorText(err), 'bad'),
});
function drawThread() {
  const feed = $('#chat-feed');
  feed.innerHTML = state.thread.length
    ? state.thread.map(m => messageHTML(m, m.from === 'coach', false, mineCoach(m))).join('')
    : '<p class="muted fine center">No messages yet. Say hello — the student and their family will see it in their EmptyHands chats.</p>';
  if (!editing.id) feed.scrollTop = feed.scrollHeight;
}
// There's only the one chat with each student now, so no switching.
function drawThreadPick() {
  $('#thread-pick').hidden = true;
  $('#thread-pick').innerHTML = '';
}
$('#thread-pick').addEventListener('click', e => {
  const b = e.target.closest('[data-thread]');
  if (b && b.dataset.thread !== state.open) openChat(b.dataset.thread);
});
function markOpenRead() {
  const c = state.chats.find(x => x.id === state.open);
  if (state.view === 'menu' && !document.hidden && unreadChat(c) && myChat(state.open)) api.markChatRead(state.open, 'coach').catch(console.warn);
}
document.addEventListener('visibilitychange', () => {
  if (state.open) markOpenRead();
  // Back on the "not a Sensei account" or "confirm your email" screen: check again.
  if (!document.hidden && state.user && !$('#view-denied').hidden) recheck();
});

const replyText = $('#reply-text');
replyText.addEventListener('input', () => { replyText.style.height = 'auto'; replyText.style.height = Math.min(replyText.scrollHeight, 160) + 'px'; });
replyText.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) { e.preventDefault(); $('#form-reply').requestSubmit(); } });
$('#form-reply').addEventListener('submit', async e => {
  e.preventDefault();
  const text = replyText.value.trim();
  if (!text || !state.open) return;
  const author = $('#reply-from').value.trim() || 'Sensei';
  const s = state.students.find(x => x.id === threadParts(state.open).student);
  await busy(e.target.querySelector('[type=submit]'), async () => {
    try {
      await api.sendMessage(state.open, s ? s.name : '', { text, from: 'coach', author, uid: state.user.uid });
      try { localStorage.setItem(NAME_KEY, author); } catch { /* storage blocked */ }
      replyText.value = ''; replyText.style.height = 'auto';
    } catch (err) { toast(errorText(err), 'bad'); }
  });
});

// ---- notices ----
$('#audience').innerHTML = Object.entries(AUDIENCES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
const reach = a => state.students.filter(s => s.role === 'student' && noticeIsFor({ audience: a }, s)).length;
function drawReach() {
  const n = reach($('#audience').value);
  $('#reach').textContent = `Goes to ${n} registered student${n === 1 ? '' : 's'}.`;
}
$('#audience').addEventListener('change', drawReach);

$('#form-notice').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  showError(form);
  const n = { title: form.title.value.trim(), body: form.body.value.trim(), audience: form.audience.value, from: form.from.value.trim() };
  if (!n.title || !n.body) return showError(form, 'Please add a title and a message.');
  await busy(form.querySelector('[type=submit]'), async () => {
    try {
      await api.addNotification(n);
      try { localStorage.setItem(NAME_KEY, n.from); } catch { /* storage blocked */ }
      form.title.value = ''; form.body.value = '';
      toast('Notice sent to ' + AUDIENCES[n.audience].toLowerCase());
    } catch (err) { showError(form, errorText(err)); }
  });
});

function drawSent() {
  $('#sent-list').innerHTML = state.notices.length ? state.notices.map(n => `
    <article class="notice">
      <header><span class="aud">${esc(AUDIENCES[n.audience] || 'Everyone')}</span><time>${timeAgo(n.createdAt)}</time></header>
      <h3>${esc(n.title)}</h3>
      <p>${esc(n.body).replace(/\n/g, '<br>')}</p>
      <footer>${n.from ? '— ' + esc(n.from) : ''}<button class="linkish danger" data-del="${esc(n.id)}">Delete</button></footer>
    </article>`).join('') : '<div class="empty"><span aria-hidden="true">便</span><p>No notices sent yet.</p></div>';
}
$('#sent-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-del]');
  if (!b || !confirm('Delete this notice for everyone?')) return;
  try { await api.deleteNotification(b.dataset.del); toast('Notice deleted'); } catch (err) { toast(errorText(err), 'bad'); }
});

// ---- students ----
$('#student-filter').innerHTML = '<option value="all">All students</option>'
  + Object.entries(AUDIENCES).filter(([k]) => k !== 'all').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')
  + '<option value="removed">Removed</option><option value="declined">Declined requests</option>';
$('#student-link').href = $('#student-link').textContent = STUDENT_URL;

async function loadStudents() {
  try { state.students = await api.listStudents(); } catch (err) { toast(errorText(err), 'bad'); }
  state.students.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const active = state.students.filter(s => s.role === 'student').length;
  $('#student-count').textContent = active || '';
  drawHome();
  drawStudents();
  drawReach();
  drawChatList();
  drawHomeworkTargets();
  drawHomeworkAdmin();
  if (pay.month) drawPaid();
  ensureStudentNumbers();
}
// Every accepted student gets a student number. A number Sensei already typed on their licence or Tai Chi
// record (e.g. EH0002014) is kept; new numbers carry on from the highest, oldest members first.
let numbering = false;
async function ensureStudentNumbers() {
  const missing = state.students.filter(s => s.role === 'student' && !s.studentNo);
  if (!missing.length || numbering) return;
  numbering = true;
  try {
    const keep = {};
    await Promise.all(missing.map(async s => {
      const [l, t] = await Promise.all([api.getLicence(s.id).catch(() => null), api.getTaichi(s.id).catch(() => null)]);
      const m = String((l && l.membershipNo) || (t && t.membershipNo) || '').trim().match(/^EH\s*0*(\d{1,7})$/i);
      if (m && +m[1]) keep[s.id] = +m[1];
    }));
    const taken = new Set(state.students.map(s => s.studentNo).filter(Boolean));
    const order = [...missing].sort((a, b) => (keep[b.id] ? 1 : 0) - (keep[a.id] ? 1 : 0) || (a.acceptedAt || a.createdAt || 0) - (b.acceptedAt || b.createdAt || 0));
    for (const s of order) {
      const k = keep[s.id] && !taken.has(keep[s.id]) ? keep[s.id] : 0;
      s.studentNo = await api.assignStudentNo(s.id, k);
      if (s.studentNo) taken.add(s.studentNo);
    }
    drawStudents();
  } catch (err) { console.warn('student numbers', err); } finally { numbering = false; }
}
function filteredStudents() {
  const q = $('#student-search').value.trim().toLowerCase();
  const f = $('#student-filter').value;
  return state.students.filter(s => (f === 'removed' || f === 'declined' ? s.role === f : s.role === 'student' && noticeIsFor({ audience: f }, s))
    && (!q || [s.name, s.email, s.phone, s.guardian, studentNoText(s.studentNo)].some(v => (v || '').toLowerCase().includes(q))));
}
function drawStudents() {
  const list = filteredStudents();
  const active = state.students.filter(s => s.role === 'student').length;
  $('#students-title').textContent = `${active} student${active === 1 ? '' : 's'}`;
  $('#students-empty').hidden = state.students.length > 0;
  $('#student-rows').innerHTML = list.map(s => `<tr>
    <td data-th="Name"><b>${esc(s.name)}</b>${s.studentNo ? `<small class="student-no">${studentNoText(s.studentNo)}</small>` : ''}${s.guardian ? `<small>Parent: ${esc(s.guardian)}</small>` : ''}</td>
    <td data-th="Classes">${(s.disciplines || []).map(d => `<span class="tag">${DISCIPLINES[d] || esc(d)}</span>`).join(' ')}</td>
    <td data-th="Dojo">${DOJOS[s.dojo] || '—'}</td>
    <td data-th="Belt">${s.role === 'student'
      ? `<select class="belt-select" data-belt="${esc(s.id)}" aria-label="Belt for ${esc(s.name)}">${Object.entries(GRADES).map(([k, v]) => `<option value="${k}"${k === (s.grade || 'none') ? ' selected' : ''}>${v}</option>`).join('')}</select>`
      : GRADES[s.grade] || '—'}${s.role === 'student' ? feeLine(s) : ''}</td>
    <td data-th="Contact"><a href="mailto:${esc(s.email)}">${esc(s.email)}</a>${s.phone ? `<small><a href="tel:${esc(s.phone)}">${esc(s.phone)}</a></small>` : ''}</td>
    <td data-th="Joined">${s.createdAt ? new Date(s.createdAt).toLocaleDateString('en-GB') : '—'}</td>
    <td>${s.role !== 'student'
      ? `<button class="linkish" data-restore="${esc(s.id)}">${s.role === 'declined' ? 'Accept' : 'Restore'}</button>`
      : `<button class="linkish" data-licence="${esc(s.id)}">Licence</button>${(s.disciplines || []).includes('taichi') ? ` · <button class="linkish" data-taichi="${esc(s.id)}">Tai Chi record</button>` : ''} · <button class="linkish danger" data-remove="${esc(s.id)}">Remove</button>`}</td>
  </tr>`).join('') || (state.students.length ? '<tr><td colspan="7" class="muted">No students match.</td></tr>' : '');
}
$('#student-search').addEventListener('input', drawStudents);
$('#student-filter').addEventListener('change', drawStudents);
$('#refresh-students').addEventListener('click', e => busy(e.currentTarget, loadStudents));
// Sensei changes a student's belt (e.g. after a grading). The student sees it straight away.
$('#student-rows').addEventListener('change', async e => {
  const sel = e.target.closest('[data-belt]');
  if (!sel) return;
  const s = state.students.find(x => x.id === sel.dataset.belt);
  const before = s.grade || 'none';
  if (!confirm(`Change ${s.name}’s belt from ${GRADES[before]} to ${GRADES[sel.value]}?`)) { sel.value = before; return; }
  sel.disabled = true;
  try {
    await api.saveProfile(s.id, { grade: sel.value, gradeChangedAt: Date.now() });
    s.grade = sel.value;
    toast(`${s.name} is now ${GRADES[sel.value]}`);
    drawReach(); drawHomeworkAdmin(); drawStudents(); drawPaid(); // brown belt and above get "Set fee"
    if (state.open && threadParts(state.open).student === s.id) openChat(state.open);
  } catch (err) { sel.value = before; toast(errorText(err), 'bad'); }
  sel.disabled = false;
});
$('#student-rows').addEventListener('click', async e => {
  const rm = e.target.closest('[data-remove]');
  const rs = e.target.closest('[data-restore]');
  const id = (rm || rs || {}).dataset;
  if (!id) return;
  const uid = id.remove || id.restore;
  const s = state.students.find(x => x.id === uid);
  if (rm && !confirm(`Remove ${s.name}? They will no longer see notices or messages in the app.`)) return;
  const was = s.role;
  try {
    await api.saveProfile(uid, { role: rm ? 'removed' : 'student' });
    s.role = rm ? 'removed' : 'student';
    toast(rm ? s.name + ' removed' : s.name + (was === 'declined' ? ' accepted' : ' restored'));
    loadStudents();
  } catch (err) { toast(errorText(err), 'bad'); }
});
$('#export-students').addEventListener('click', () => {
  const cols = ['name', 'guardian', 'email', 'phone', 'disciplines', 'dojo', 'belt', 'joined'];
  const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = filteredStudents().map(s => [s.name, s.guardian, s.email, s.phone, (s.disciplines || []).map(d => DISCIPLINES[d]).join('; '),
    DOJOS[s.dojo], GRADES[s.grade], s.createdAt ? new Date(s.createdAt).toISOString().slice(0, 10) : ''].map(cell).join(','));
  download('emptyhands-students.csv', [cols.join(','), ...rows].join('\r\n'), 'text/csv');
});

// ---- calendar editor ----
async function loadYear(year) {
  const saved = await api.getCalendar(year).catch(() => null);
  const cal = saved || await loadCalendar(api, year);
  ed.year = +year;
  ed.days = (cal && cal.days) || {};
  ed.timings = (cal && cal.timings) || ed.timings;
  ed.pdf = (cal && cal.pdf) || '';
  ed.published = !!cal; // the bundled 2026 dates count: students already see them
  ed.dirty = false;
  // Registers taken this year, shown on the calendar and when a date is tapped.
  if (ed.attStop) ed.attStop();
  ed.att = {};
  ed.attStop = api.watchAttendanceYear(ed.year, list => { ed.att = Object.fromEntries(list.map(d => [d.date, d.present || []])); drawEditor(); });
  drawEditor();
  drawHome();
}
function setDirty() { ed.dirty = true; drawEditor(); }

async function drawEditor() {
  $('#ed-year').textContent = ed.year;
  const years = await calendarYears(api);
  $('#ed-year-select').innerHTML = [...new Set([...years, ed.year])].sort().map(y => `<option${y === ed.year ? ' selected' : ''}>${y}</option>`).join('');
  const status = ed.dirty ? ['Unpublished changes', 'warn'] : ed.published ? ['Published', 'ok'] : ['Draft — not published', 'warn'];
  $('#ed-status').textContent = status[0];
  $('#ed-status').className = 'pill ' + status[1];
  $('#publish').disabled = !ed.dirty && ed.published;
  const counts = {};
  Object.values(ed.days).forEach(d => { if (d.type) counts[d.type] = (counts[d.type] || 0) + 1; });
  $('#ed-legend').innerHTML = legendHTML(counts);
  const marks = Object.fromEntries(Object.keys(ed.att || {}).map(k => [k, 'reg']));
  renderYear($('#ed-grid'), ed.year, { days: ed.days, editable: true, onDay: editDay, marks });
  if (document.activeElement !== $('#ed-timings')) $('#ed-timings').value = ed.timings.join('\n');
  if (document.activeElement !== $('#ed-pdf')) $('#ed-pdf').value = ed.pdf;
}

function editDay(key) {
  const brush = $('[name=brush]:checked').value;
  if (brush === 'register') return showRegisterDay(key);
  const entry = { ...(ed.days[key] || {}) };
  if (brush === 'note') {
    $('#note-when').textContent = longDate(key);
    $('#form-note').note.value = entry.note || '';
    $('#note-dialog').dataset.key = key;
    $('#note-dialog').showModal();
    return;
  }
  if (brush === 'clear') delete ed.days[key];
  else {
    if (entry.type === brush) delete entry.type; else entry.type = brush;
    if (entry.type || entry.note) ed.days[key] = entry; else delete ed.days[key];
  }
  setDirty();
}
$('#note-dialog').addEventListener('close', () => {
  const dlg = $('#note-dialog');
  if (dlg.returnValue !== 'save') return;
  const key = dlg.dataset.key;
  const note = $('#form-note').note.value.trim();
  const entry = { ...(ed.days[key] || {}) };
  if (note) entry.note = note; else delete entry.note;
  if (entry.type || entry.note) ed.days[key] = entry; else delete ed.days[key];
  setDirty();
});

$('#ed-timings').addEventListener('input', e => { ed.timings = e.target.value.split('\n').map(s => s.trim()).filter(Boolean); ed.dirty = true; drawStatusOnly(); });
$('#ed-pdf').addEventListener('input', e => { ed.pdf = e.target.value.trim(); ed.dirty = true; drawStatusOnly(); });
function drawStatusOnly() { $('#ed-status').textContent = 'Unpublished changes'; $('#ed-status').className = 'pill warn'; $('#publish').disabled = false; }

$('#ed-year-select').addEventListener('change', async e => {
  if (ed.dirty && !confirm('Discard your unpublished changes to ' + ed.year + '?')) { e.target.value = ed.year; return; }
  await loadYear(+e.target.value);
});
$('#publish').addEventListener('click', e => busy(e.currentTarget, async () => {
  try {
    await api.saveCalendar(ed.year, { days: ed.days, timings: ed.timings, pdf: ed.pdf });
    if (state.calYears && !state.calYears.includes(ed.year)) state.calYears.push(ed.year);
    ed.dirty = false; ed.published = true;
    drawEditor();
    toast(`${ed.year} calendar published — students can see it now`);
  } catch (err) { toast(errorText(err), 'bad'); }
}));

function thursdays(year) {
  const out = [];
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) if (d.getDay() === 4) out.push(keyOf(d));
  return out;
}
$('#fill-thursdays').addEventListener('click', () => {
  thursdays(ed.year).forEach(k => { if (!ed.days[k] || !ed.days[k].type) ed.days[k] = { ...(ed.days[k] || {}), type: 'training' }; });
  setDirty();
});
$('#clear-all').addEventListener('click', () => {
  if (!confirm(`Clear every date in ${ed.year}? (Nothing changes for students until you publish.)`)) return;
  ed.days = {};
  setDirty();
});
$('#new-year').addEventListener('click', () => {
  const f = $('#form-year');
  f.year.value = Math.max(ed.year, new Date().getFullYear()) + 1;
  $('#year-dialog').showModal();
});
$('#year-dialog').addEventListener('close', async () => {
  const dlg = $('#year-dialog');
  const f = $('#form-year');
  if (dlg.returnValue !== 'create') return;
  const year = +f.year.value;
  if (!(year >= 2020 && year <= 2100)) return toast('Please enter a valid year', 'bad');
  if (ed.dirty && !confirm('Discard your unpublished changes to ' + ed.year + '?')) return;
  const existing = await api.getCalendar(year).catch(() => null);
  if (existing) { toast(year + ' already exists — opening it'); return loadYear(year); }
  const timings = f.copyTimings.checked ? ed.timings : [];
  ed.year = year;
  ed.days = f.thursdays.checked ? Object.fromEntries(thursdays(year).map(k => [k, { type: 'training' }])) : {};
  ed.timings = timings;
  ed.pdf = '';
  ed.published = false;
  ed.dirty = true;
  drawEditor();
  toast(`Draft ${year} calendar created — mark closures and events, then Publish`);
});
addEventListener('beforeunload', e => { if (ed.dirty) { e.preventDefault(); e.returnValue = ''; } });

// ---- coaches ----
async function drawCoaches() {
  $('#owners').innerHTML = OWNER_EMAILS.map(e => `<li>${esc(e)}</li>`).join('');
  const list = await api.getCoaches().catch(() => []);
  // Only the head Sensei adds or removes Sensei (the security rules agree).
  $('#coach-add').hidden = !state.isHead;
  $('#coach-headonly').hidden = !!state.isHead;
  $('#coach-list').innerHTML = list.length
    ? list.map(e => `<li>${esc(e)}${state.isHead ? ` <button type="button" class="linkish danger" data-uncoach="${esc(e)}">Remove</button>` : ''}</li>`).join('')
    : '<li class="muted">No extra Sensei yet.</li>';
}
$('#form-coaches').addEventListener('submit', async e => {
  e.preventDefault();
  if (!state.isHead) return;
  const email = e.target.email.value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Please enter a valid email', 'bad');
  try {
    const list = await api.getCoaches();
    if (!list.includes(email)) await api.saveCoaches([...list, email]);
    e.target.email.value = '';
    toast(email + ' can now create a Sensei account (they’ll confirm their email once)');
    drawCoaches();
  } catch (err) { toast(errorText(err), 'bad'); }
});
$('#coach-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-uncoach]');
  if (!b || !confirm('Remove ' + b.dataset.uncoach + ' as a Sensei?')) return;
  try { await api.saveCoaches((await api.getCoaches()).filter(x => x !== b.dataset.uncoach)); drawCoaches(); } catch (err) { toast(errorText(err), 'bad'); }
});

// ---- start ----
(async () => {
  $('#demo-banner').hidden = !DEMO;
  try { api = await backend(); } catch (err) {
    $('#loading').innerHTML = '<p class="muted">Couldn’t connect. Check your internet connection and reload.</p>';
    console.error(err);
    return;
  }
  api.onAuth(onAuth);
})();

// ---- Licences: each student's details and belt record, like the paper licence ----
const lic = { uid: null };
const licStudents = () => state.students.filter(s => s.role === 'student');
async function drawLicences() {
  const list = licStudents();
  $('#lic-empty').hidden = !!list.length;
  $('#form-licence').hidden = !list.length;
  $('#lic-print').hidden = !list.length;
  $('#lic-student').hidden = !list.length;
  if (!list.length) return;
  if (!list.some(s => s.id === lic.uid)) lic.uid = list[0].id;
  $('#lic-student').innerHTML = list.map(s => `<option value="${esc(s.id)}"${s.id === lic.uid ? ' selected' : ''}>${esc(s.name || s.email)}${s.studentNo ? ' · ' + studentNoText(s.studentNo) : ''}</option>`).join('');
  await openLicence(lic.uid);
}
async function openLicence(uid) {
  lic.uid = uid;
  const s = state.students.find(x => x.id === uid);
  $('#lic-sheet').innerHTML = '<p class="muted">Loading…</p>';
  let data = null;
  try { data = await api.getLicence(uid); } catch (err) { toast(errorText(err), 'bad'); }
  if (lic.uid !== uid) return; // switched student while loading
  $('#lic-sheet').innerHTML = licenceHTML(data, s, { edit: true, logo: 'assets/img/logo-light.png' });
}
$('#lic-student').addEventListener('change', e => openLicence(e.target.value));
$('#lic-print').addEventListener('click', () => print());
$('#form-licence').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const s = state.students.find(x => x.id === lic.uid);
  showError(form);
  await busy(form.querySelector('[type=submit]'), async () => {
    try {
      await api.saveLicence(lic.uid, licenceFromForm(form));
      toast(`${s ? s.name : 'Student'}’s licence saved`);
    } catch (err) { showError(form, errorText(err)); }
  });
});
$('#student-rows').addEventListener('click', e => {
  const b = e.target.closest('[data-licence]');
  if (!b) return;
  lic.uid = b.dataset.licence;
  show('licences');
  history.replaceState(null, '', '#licences');
});

// ---- Tai Chi records: each Tai Chi student's level, shown in their app with the syllabus ----
const tcr = { uid: null };
const tcStudents = () => state.students.filter(s => s.role === 'student' && (s.disciplines || []).includes('taichi'));
async function drawTaichiRecords() {
  const list = tcStudents();
  $('#tc-empty').hidden = !!list.length;
  $('#form-taichi').hidden = !list.length; $('#tc-print').hidden = !list.length; $('#tc-student').hidden = !list.length;
  if (!list.length) return;
  if (!list.some(s => s.id === tcr.uid)) tcr.uid = list[0].id;
  $('#tc-student').innerHTML = list.map(s => `<option value="${esc(s.id)}"${s.id === tcr.uid ? ' selected' : ''}>${esc(s.name || s.email)}${s.studentNo ? ' · ' + studentNoText(s.studentNo) : ''}</option>`).join('');
  await openTaichi(tcr.uid);
}
async function openTaichi(uid) {
  tcr.uid = uid;
  const s = state.students.find(x => x.id === uid);
  $('#tc-sheet').innerHTML = '<p class="muted">Loading…</p>';
  let data = null;
  try { data = await api.getTaichi(uid); } catch (err) { toast(errorText(err), 'bad'); }
  if (tcr.uid !== uid) return;
  $('#tc-sheet').innerHTML = taichiRecordHTML(data, s, { edit: true, logo: 'assets/img/logo-light.png' });
}
$('#tc-student').addEventListener('change', e => openTaichi(e.target.value));
$('#tc-print').addEventListener('click', () => print());
// show the level's status straight away when Sensei picks a new one
$('#tc-sheet').addEventListener('change', e => {
  if (e.target.name !== 'level') return;
  const form = $('#form-taichi'), s = state.students.find(x => x.id === tcr.uid);
  $('#tc-sheet').innerHTML = taichiRecordHTML(taichiFromForm(form), s, { edit: true, logo: 'assets/img/logo-light.png' });
});
$('#form-taichi').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, s = state.students.find(x => x.id === tcr.uid), d = taichiFromForm(form);
  showError(form);
  await busy(form.querySelector('[type=submit]'), async () => {
    try {
      await api.saveTaichi(tcr.uid, d);
      toast(`${s ? s.name : 'Student'}’s Tai Chi record saved${d.level ? ': ' + taichiLevelName(d.level) : ''}`);
    } catch (err) { showError(form, errorText(err)); }
  });
});
$('#student-rows').addEventListener('click', e => {
  const b = e.target.closest('[data-taichi]');
  if (!b) return;
  tcr.uid = b.dataset.taichi;
  show('taichirecords');
  history.replaceState(null, '', '#taichirecords');
});

// ---- Medals: Sensei award them; each student gets a notification ----
$('#medal-pick').insertAdjacentHTML('beforeend', Object.entries(MEDALS).map(([k, m], i) =>
  `<label class="chip"><input type="radio" name="medal" value="${k}"${i ? '' : ' checked'}> <span aria-hidden="true">${m.icon}</span> ${m.label}</label>`).join(''));
$('#medal-reasons').innerHTML = MEDAL_REASONS.map(r => `<button type="button" class="chip" data-reason="${esc(r)}">${esc(r)}</button>`).join('');
$('#medal-reasons').addEventListener('click', e => {
  const b = e.target.closest('[data-reason]');
  if (b) { const t = $('#form-award [name=title]'); t.value = b.dataset.reason; t.focus(); }
});
const awardPicked = new Set();
function drawAwardStudents() {
  const q = $('#award-search').value.trim().toLowerCase();
  const list = state.students.filter(s => s.role === 'student' && (!q || (s.name || '').toLowerCase().includes(q)));
  $('#award-students').innerHTML = list.map(s => `<li><label class="check"><input type="checkbox" value="${esc(s.id)}"${awardPicked.has(s.id) ? ' checked' : ''}> ${esc(s.name || s.email)} <small class="muted">${esc(GRADES[s.grade] || '')}</small></label></li>`).join('')
    || '<li class="muted fine">No accepted students yet.</li>';
}
$('#award-search').addEventListener('input', drawAwardStudents);
$('#award-students').addEventListener('change', e => { if (e.target.checked) awardPicked.add(e.target.value); else awardPicked.delete(e.target.value); });
$('#award-all').addEventListener('click', () => { state.students.filter(s => s.role === 'student').forEach(s => awardPicked.add(s.id)); drawAwardStudents(); });
$('#award-none').addEventListener('click', () => { awardPicked.clear(); drawAwardStudents(); });
$('#form-award').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  showError(form);
  const titleInput = $('[name=title]', form);
  const title = titleInput.value.trim();
  const who = state.students.filter(s => s.role === 'student' && awardPicked.has(s.id));
  if (!title) return showError(form, 'Say what the medal is for.');
  if (!who.length) return showError(form, 'Choose at least one student.');
  const medal = form.medal.value;
  const note = form.note.value.trim();
  const from = form.from.value.trim() || 'Sensei';
  await busy(form.querySelector('[type=submit]'), async () => {
    try {
      await api.giveAwards(who.map(s => ({ uid: s.id, studentName: s.name || '', title, medal, note, from })));
      toast(`${MEDALS[medal].icon} Medal awarded to ${who.length === 1 ? who[0].name : who.length + ' students'}`);
      titleInput.value = ''; form.note.value = '';
      awardPicked.clear(); drawAwardStudents();
    } catch (err) { showError(form, errorText(err)); }
  });
});
function drawAwards() {
  const list = state.awards || [];
  $('#award-list').innerHTML = list.length ? list.map(a => medalHTML(a, true)).join('') : '<p class="muted fine">No medals awarded yet.</p>';
}
$('#award-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-delaward]');
  if (!b || !confirm('Remove this medal? The student will no longer see it.')) return;
  try { await api.deleteAward(b.dataset.delaward); } catch (err) { toast(errorText(err), 'bad'); }
});

// ---- Home: dashboard with highlights, quick actions and what needs attention ----
$('#menu-open').addEventListener('click', () => $('#side-menu').showModal());
document.addEventListener('click', e => { if (e.target.closest('[data-open-menu]')) $('#side-menu').showModal(); });
$('#menu-close').addEventListener('click', () => $('#side-menu').close());
$('#side-signout').addEventListener('click', () => { $('#side-menu').close(); $('#signout').click(); });
$('#side-menu').addEventListener('click', e => { if (e.target === $('#side-menu') || e.target.closest('.side-site')) $('#side-menu').close(); });

function nextClassDay() {
  const today = todayKey();
  return Object.entries(ed.days || {}).filter(([k, d]) => k >= today && ['training', 'blackbelt', 'grading'].includes(d.type))
    .sort(([a], [b]) => a.localeCompare(b)).map(([key, d]) => ({ key, ...d }))[0];
}
let heroTimer;
// From November, next year's calendar should be published (and this year's, if it somehow isn't).
function calNeeded() {
  if (!state.calYears) return 0;
  const now = new Date();
  const year = now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();
  return state.calYears.includes(year) ? 0 : year;
}
function drawHome() {
  if (!state.user || state.view !== 'home') return;
  const students = (state.students || []).filter(s => s.role === 'student');
  const requests = state.requests || [];
  const unreadChats = (state.chats || []).filter(unreadChat);
  const unreadMsgs = unreadChats.reduce((n, c) => n + unreadCount(c), 0);
  const unpaid = students.filter(s => !noReminders(s) && !(state.monthPay || []).some(x => x.uid === s.id && countsAsPaid(x, s)));
  const next = nextClassDay();
  const hour = new Date().getHours();
  const name = (savedName() || 'Sensei').split(' ')[0];
  $('#hero-count').innerHTML = `${students.length} student${students.length === 1 ? '' : 's'} <span aria-hidden="true">›</span>`;

  const slides = [];
  if (requests.length) slides.push({ title: 'New students!', text: `${requests.length} join request${requests.length === 1 ? '' : 's'} waiting for you`, art: '<span class="hero-kanji">入</span>', go: 'requests' });
  if (unreadMsgs) slides.push({ title: 'Messages', text: `${unreadMsgs} unread from ${unreadChats.length} student${unreadChats.length === 1 ? '' : 's'}`, art: '<span class="hero-kanji">話</span>', go: 'menu' });
  slides.push({ title: `${hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}, ${esc(name)}`, text: longDate(todayKey()), art: '<img src="assets/img/logo-light.png" alt="">', go: 'students' });
  if (next) slides.push({ title: whenText(next.key) === 'Today' ? 'Class today' : 'Next class', text: `${TYPES[next.type].label}, ${shortDate(next.key)}`, art: '<span class="hero-kanji">道</span>', go: 'calendar' });
  if (unpaid.length && students.length) slides.push({ title: 'Fees', text: `${unpaid.length} of ${students.length} haven’t paid for ${monthName(monthKey())}`, art: '<span class="hero-kanji">£</span>', go: 'payments' });
  const box = $('#hero-slides');
  const was = Math.round(box.scrollLeft / Math.max(box.clientWidth, 1));
  box.innerHTML = slides.map(sl => `<button type="button" class="hero-slide" data-go="${sl.go}">
      <span class="hero-text"><b>${sl.title}</b><span>${sl.text} <span aria-hidden="true">›</span></span></span>
      <span class="hero-art">${sl.art}</span></button>`).join('');
  const at = Math.min(was, slides.length - 1);
  $('#hero-dots').innerHTML = slides.length > 1 ? slides.map((_, i) => `<button type="button" aria-label="Highlight ${i + 1}" data-dot="${i}"${i === at ? ' aria-current="true"' : ''}></button>`).join('') : '';
  box.scrollLeft = at * box.clientWidth;
  clearInterval(heroTimer);
  if (slides.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    heroTimer = setInterval(() => {
      if (state.view !== 'home' || document.hidden) return;
      const i = (Math.round(box.scrollLeft / box.clientWidth) + 1) % slides.length;
      box.scrollTo({ left: i * box.clientWidth, behavior: 'smooth' });
    }, 6000);
  }

  const todo = [
    ...requests.map(r => ({ go: 'requests', icon: '入', b: `${esc(r.name)} wants to join`, small: [DOJOS[r.dojo], GRADES[r.grade]].filter(Boolean).join(' · ') })),
    ...unreadChats.map(c => ({ chat: c.id, icon: '話', b: `${esc(c.name || 'A student')}: ${unreadCount(c)} new message${unreadCount(c) === 1 ? '' : 's'}`, small: esc(c.lastText || '') })),
    ...(unpaid.length && students.length ? [{ go: 'payments', icon: '£', b: `${unpaid.length} unpaid for ${monthName(monthKey())}`, small: unpaid.slice(0, 4).map(s => esc(s.name)).join(', ') + (unpaid.length > 4 ? '…' : '') }] : []),
    ...(calNeeded() ? [{ go: 'calendar', icon: '道', b: `Publish the ${calNeeded()} calendar`, small: 'Until you do, students see every Thursday as a class, with no closures or gradings.' }] : []),
  ];
  $('#home-todo').innerHTML = todo.length ? todo.slice(0, 8).map(t => `<button type="button" class="todo-item"${t.go ? ` data-go="${t.go}"` : ` data-openchat="${esc(t.chat)}"`}>
      <span class="quick-icon">${t.icon}</span><span><b>${t.b}</b><small>${t.small}</small></span><span class="sched-go" aria-hidden="true">›</span></button>`).join('')
    : '<p class="muted">All caught up. No requests, unread messages or unpaid fees.</p>';

  const calIcon = '<span class="sched-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h2M12 14h2M8 17h2M12 17h2"/></svg></span>';
  $('#home-next').innerHTML = next
    ? `${calIcon}<span class="sched-text"><b>${whenText(next.key)}: ${TYPES[next.type].label}</b><small>${esc(next.note || TYPES[next.type].note)} · ${shortDate(next.key)}</small></span><span class="sched-go" aria-hidden="true">›</span>`
    : `${calIcon}<span class="sched-text"><b>No classes left on the ${ed.year} calendar</b><small>Add next year’s dates in the calendar editor.</small></span><span class="sched-go" aria-hidden="true">›</span>`;

  const recent = (state.awards || []).slice(0, 3);
  $('#home-medals').innerHTML = recent.length ? recent.map(a => medalHTML({ ...a, title: `${a.studentName || 'Student'}: ${a.title}` })).join('')
    : '<p class="muted fine">No medals yet. Tap <b>Award medal</b> above to give one.</p>';
}
$('#hero-slides').addEventListener('scroll', () => {
  const box = $('#hero-slides');
  const i = Math.round(box.scrollLeft / Math.max(box.clientWidth, 1));
  $$('#hero-dots button').forEach((d, j) => d.toggleAttribute('aria-current', i === j));
}, { passive: true });
$('#hero-dots').addEventListener('click', e => {
  const d = e.target.closest('[data-dot]');
  if (d) $('#hero-slides').scrollTo({ left: +d.dataset.dot * $('#hero-slides').clientWidth, behavior: 'smooth' });
});
// ---- Reported messages (head Sensei only) ----
const REPORT_WHERE = { group: 'Group chat', journal: 'Training journal', chat: 'Private chat' };
// Where a reported message was: e.g. 'Yoga group chat' or 'Karate training journal'.
function reportWhere(r) {
  const ch = (r.path || '').split('/')[1];
  if (CLASS_CHATS[ch]) return classChatName(ch) + ' group chat';
  if (CLASS_JOURNALS[ch]) return classChatName(ch) + ' training journal';
  return REPORT_WHERE[r.where] || 'Chat';
}
function drawReports() {
  const list = state.reports || [];
  $('#home-reports').hidden = !list.length;
  $('#report-list').innerHTML = list.map(r => `<article class="card report">
      <p class="eyebrow">${esc(reportWhere(r))} · reported ${timeAgo(r.createdAt)}</p>
      <p><b>${esc(r.byName || 'Someone')}</b> reported a message from <b>${esc(r.author || 'someone')}</b>${r.reason ? ': ' + esc(r.reason) : ''}</p>
      <blockquote class="report-text">${esc(r.text || '').replace(/\n/g, '<br>')}</blockquote>
      <p class="row-actions"><button type="button" class="linkish danger" data-rep-del="${esc(r.id)}">Delete the message</button>
        ${r.where === 'chat' ? ` · <button type="button" class="linkish" data-openchat="${esc((r.path || '').split('/')[1] || '')}">Open the chat</button>` : ''}
        · <button type="button" class="linkish" data-rep-dismiss="${esc(r.id)}">Dismiss</button></p>
    </article>`).join('');
}
$('#report-list').addEventListener('click', async e => {
  const del = e.target.closest('[data-rep-del]');
  const dismiss = e.target.closest('[data-rep-dismiss]');
  const open = e.target.closest('[data-openchat]');
  if (open) { show('menu'); history.replaceState(null, '', '#menu'); openChat(open.dataset.openchat); return; }
  const r = (state.reports || []).find(x => x.id === (del || dismiss || {}).dataset?.[del ? 'repDel' : 'repDismiss']);
  if (!r) return;
  if (del && !confirm('Delete this message for everyone?')) return;
  try {
    if (del && r.path) await api.deleteAt(r.path);
    await api.deleteReport(r.id);
    toast(del ? 'Message deleted' : 'Report dismissed');
  } catch (err) { toast(errorText(err), 'bad'); }
});

$('#home-todo').addEventListener('click', e => {
  const b = e.target.closest('[data-openchat]');
  if (!b) return;
  show('menu'); history.replaceState(null, '', '#menu');
  openChat(b.dataset.openchat);
});

// ---- Register: who came to each class ----
const reg = { date: null, present: new Set(), saved: null, month: null, days: [], stop: null, dirty: false };
// Today if it's a class day, else the most recent class day on the calendar (or today).
function defaultRegDate() {
  const today = todayKey();
  const past = Object.entries(ed.days || {}).filter(([k, d]) => k <= today && ['training', 'blackbelt', 'grading'].includes(d.type)).map(([k]) => k).sort();
  return (ed.days[today] && ed.days[today].type && ed.days[today].type !== 'closed') ? today : past.pop() || today;
}
const regStudents = () => {
  const cls = $('#reg-class').value;
  return (state.students || []).filter(s => s.role === 'student' && (!cls || (s.disciplines || []).includes(cls)));
};
async function openRegister() {
  if (!reg.date) { reg.date = defaultRegDate(); $('#reg-date').value = reg.date; }
  if (!reg.month) pickRegMonth(reg.date.slice(0, 7));
  await loadRegister();
}
async function loadRegister() {
  reg.date = $('#reg-date').value || todayKey();
  const d = await api.getAttendance(reg.date).catch(err => { toast(errorText(err), 'bad'); return null; });
  reg.saved = d;
  reg.present = new Set((d && d.present) || []);
  reg.dirty = false;
  drawRegister();
}
function drawRegister() {
  const q = $('#reg-search').value.trim().toLowerCase();
  const list = regStudents();
  const shown = list.filter(s => !q || (s.name || '').toLowerCase().includes(q));
  const day = ed.days[reg.date];
  $('#reg-title').textContent = `Who came on ${shortDate(reg.date)}?`;
  const here = list.filter(s => reg.present.has(s.id)).length;
  $('#reg-status').textContent = `${here} of ${list.length} here` + (day && day.type ? ` · ${TYPES[day.type].label}` : '')
    + (reg.saved ? ' · saved' : ' · not saved yet') + (reg.dirty ? ' · unsaved changes' : '');
  $('#reg-list').innerHTML = shown.map(s => `<li><button type="button" class="reg-row${reg.present.has(s.id) ? ' is-here' : ''}" data-reg="${esc(s.id)}" aria-pressed="${reg.present.has(s.id)}">
      <span class="reg-tick" aria-hidden="true">✓</span><span><b>${esc(s.name || s.email)}</b><small>${esc(GRADES[s.grade] || '')}</small></span></button></li>`).join('')
    || '<li class="muted fine">No students in this class yet.</li>';
}
$('#reg-list').addEventListener('click', e => {
  const b = e.target.closest('[data-reg]');
  if (!b) return;
  const id = b.dataset.reg;
  if (reg.present.has(id)) reg.present.delete(id); else reg.present.add(id);
  reg.dirty = true;
  drawRegister();
});
$('#reg-all').addEventListener('click', () => { regStudents().forEach(s => reg.present.add(s.id)); reg.dirty = true; drawRegister(); });
$('#reg-none').addEventListener('click', () => { regStudents().forEach(s => reg.present.delete(s.id)); reg.dirty = true; drawRegister(); });
$('#reg-search').addEventListener('input', drawRegister);
$('#reg-class').addEventListener('change', drawRegister);
$('#reg-date').addEventListener('change', async () => {
  if (reg.dirty && !confirm('You haven’t saved this register. Switch date anyway?')) { $('#reg-date').value = reg.date; return; }
  await loadRegister();
  if ($('#reg-date').value.slice(0, 7) !== reg.month) pickRegMonth($('#reg-date').value.slice(0, 7));
});
$('#form-register').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  showError(form);
  // Keep anyone already marked who isn't in the current class filter.
  await busy(form.querySelector('[type=submit]'), async () => {
    try {
      await api.saveAttendance(reg.date, [...reg.present], savedName() || 'Sensei');
      reg.saved = { present: [...reg.present] };
      reg.dirty = false;
      toast(`Register saved: ${reg.present.size} here on ${shortDate(reg.date)}`);
      drawRegister();
    } catch (err) { showError(form, errorText(err)); }
  });
});

function pickRegMonth(m) {
  reg.month = m;
  const months = [];
  for (let i = 0; i < 6; i++) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(monthKey(d)); }
  if (!months.includes(m)) months.unshift(m);
  $('#reg-month').innerHTML = months.map(k => `<option value="${k}"${k === m ? ' selected' : ''}>${monthName(k)}</option>`).join('');
  if (reg.stop) reg.stop();
  reg.stop = api.watchAttendanceMonth(m, list => { reg.days = list; drawRegSummary(); });
}
$('#reg-month').addEventListener('change', e => pickRegMonth(e.target.value));
function perfectStudents() {
  const sessions = reg.days.length;
  return sessions ? (state.students || []).filter(s => s.role === 'student' && reg.days.every(d => (d.present || []).includes(s.id))) : [];
}
function drawRegSummary() {
  const sessions = reg.days.length;
  $('#reg-month-info').textContent = sessions ? `${sessions} register${sessions === 1 ? '' : 's'} taken in ${monthName(reg.month)}.` : `No registers taken in ${monthName(reg.month)} yet.`;
  const rows = (state.students || []).filter(s => s.role === 'student')
    .map(s => ({ s, n: reg.days.filter(d => (d.present || []).includes(s.id)).length }))
    .sort((a, b) => b.n - a.n || (a.s.name || '').localeCompare(b.s.name || ''));
  $('#reg-summary').innerHTML = sessions ? rows.map(({ s, n }) => `<tr><td data-th="Student">${esc(s.name)}</td><td data-th="Classes">${n} of ${sessions}</td>
      <td data-th="Attendance"><span class="att-bar"><span style="width:${Math.round(n / sessions * 100)}%"></span></span> ${Math.round(n / sessions * 100)}%${n === sessions ? ' 🥇' : ''}</td></tr>`).join('') : '';
  const perfect = perfectStudents();
  $('#reg-medal').hidden = !perfect.length;
  $('#reg-medal').textContent = `🥇 Award perfect attendance medals (${perfect.length})`;
}
// Opens Medals with the perfect-attendance students ticked and the reason filled in.
$('#reg-medal').addEventListener('click', () => {
  const perfect = perfectStudents();
  awardPicked.clear();
  perfect.forEach(s => awardPicked.add(s.id));
  show('medals');
  history.replaceState(null, '', '#medals');
  const f = $('#form-award');
  $('[name=title]', f).value = `Perfect attendance – ${monthName(reg.month).replace(/ \d{4}$/, '')}`;
  f.querySelector('input[name=medal][value=gold]').checked = true;
  if (!f.note.value) f.note.value = 'You came to every class this month. Well done!';
  drawAwardStudents();
  toast(`${perfect.length} student${perfect.length === 1 ? '' : 's'} ticked. Check and tap Award medal.`);
});

// The register for one date, from the calendar: ✓ who was there and ✗ who wasn't.
function showRegisterDay(key) {
  const present = (ed.att || {})[key];
  const end = new Date(key + 'T23:59:59').getTime();
  const students = (state.students || []).filter(s => s.role === 'student' && (!s.createdAt || s.createdAt <= end));
  const day = ed.days[key];
  $('#regd-when').textContent = day && day.type ? TYPES[day.type].label : 'Register';
  $('#regd-title').textContent = longDate(key);
  if (!present) {
    $('#regd-sum').textContent = 'No register taken for this date yet.';
    $('#regd-list').innerHTML = '';
  } else {
    const here = students.filter(s => present.includes(s.id));
    const away = students.filter(s => !present.includes(s.id));
    $('#regd-sum').textContent = `${here.length} there · ${away.length} not there`;
    $('#regd-list').innerHTML = [...here.map(s => [s, true]), ...away.map(s => [s, false])]
      .map(([s, ok]) => `<li class="regd ${ok ? 'is-here' : 'is-away'}"><span aria-hidden="true">${ok ? '✓' : '✗'}</span> ${esc(s.name || s.email)}<span class="sr-only">${ok ? ' was there' : ' was not there'}</span></li>`).join('');
  }
  $('#reg-dialog').dataset.key = key;
  $('#reg-dialog').showModal();
}
$('#regd-edit').addEventListener('click', async () => {
  const key = $('#reg-dialog').dataset.key;
  $('#reg-dialog').close();
  reg.date = key;
  $('#reg-date').value = key;
  if (key.slice(0, 7) !== reg.month) pickRegMonth(key.slice(0, 7));
  show('register'); // loads the register for that date
  history.replaceState(null, '', '#register');
});

// ---- Sensei names (shown to students when they choose who to message) ----
async function loadSenseis() {
  const doc = await api.getCoachSettings().catch(() => ({}));
  state.senseis = senseiList(OWNER_EMAILS, doc);
  const mine = (doc.names || {})[state.myKey];
  $('#form-myname [name=name]').value = mine || savedName();
  // First time: use the name this Sensei already signs messages with.
  if (!mine && savedName()) api.saveSenseiName(state.myKey, savedName()).catch(console.warn);
  drawChatList();
}
$('#form-myname').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('[name=name]', e.target).value.trim();
  if (!name) return;
  try {
    await api.saveSenseiName(state.myKey, name);
    try { localStorage.setItem(NAME_KEY, name); } catch { /* storage blocked */ }
    toast('Saved. Students will see you as ' + name);
    loadSenseis();
  } catch (err) { toast(errorText(err), 'bad'); }
});
