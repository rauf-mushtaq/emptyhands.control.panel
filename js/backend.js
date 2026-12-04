// Data layer. Uses Firebase (Auth + Firestore) when js/config.js has a config,
// otherwise a demo store in localStorage with the same interface.
import { firebaseConfig, OWNER_EMAILS } from './config.js';
import { threadParts } from './common.js';

export const DEMO = !firebaseConfig.apiKey;
const OWNERS = OWNER_EMAILS.map(e => e.trim().toLowerCase());

let api;
export async function backend() {
  if (!api) api = DEMO ? demoBackend() : await firebaseBackend();
  return api;
}

// A coach is an owner or listed in settings/coaches. A Sensei account made after a head Sensei
// listed its email must confirm the email once ('verify'), so no one else can claim it; accounts
// that existed before this check (settings/coaches.uids) don't need to.
export async function isCoach(user) {
  if (!user) return false;
  const b = await backend();
  if (DEMO) return b.isDemoCoach(user);
  if (OWNERS.includes(user.email)) return true;
  try {
    const s = await b.getCoachSettings();
    if (!(s.emails || []).map(e => e.toLowerCase()).includes(user.email)) return false;
    return user.emailVerified || (s.uids || []).includes(user.uid) ? true : 'verify';
  } catch { return false; }
}

export function errorText(err) {
  const code = (err && err.code) || '';
  return ({
    'auth/email-already-in-use': 'An account with that email already exists — try signing in.',
    'auth/invalid-email': 'That email address doesn’t look right.',
    'auth/weak-password': 'Please choose a password of at least 6 characters.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/user-not-found': 'Email or password is incorrect.',
    'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
    'auth/network-request-failed': 'You appear to be offline. Check your connection and try again.',
    'auth/requires-recent-login': 'For your security, please sign out and in again first.',
    'permission-denied': 'You don’t have permission to do that.',
  })[code] || (err && err.message) || 'Something went wrong. Please try again.';
}

async function firebaseBackend() {
  const { initializeApp, A, F } = await import('./firebase-sdk.js');
  const app = initializeApp(firebaseConfig);
  // initializeAuth rather than getAuth: getAuth loads a popup/redirect helper that
  // never finishes inside the iOS app's web view.
  const auth = A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] });
  const db = F.getFirestore(app);
  const ref = (...p) => F.doc(db, ...p);
  const wrap = u => u && { uid: u.uid, email: (u.email || '').toLowerCase(), emailVerified: !!u.emailVerified };
  const rows = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const millis = t => (t && t.toMillis ? t.toMillis() : Date.now());

  return {
    onAuth: cb => A.onAuthStateChanged(auth, u => cb(wrap(u))),
    signUp: async (email, pw) => wrap((await A.createUserWithEmailAndPassword(auth, email.trim(), pw)).user),
    signIn: async (email, pw) => wrap((await A.signInWithEmailAndPassword(auth, email.trim(), pw)).user),
    signOut: () => A.signOut(auth),
    resetPassword: email => A.sendPasswordResetEmail(auth, email.trim()),
    reloadUser: async () => {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      return wrap(auth.currentUser);
    },
    reauthenticate: pw => A.reauthenticateWithCredential(auth.currentUser, A.EmailAuthProvider.credential(auth.currentUser.email, pw)),
    deleteAccount: () => A.deleteUser(auth.currentUser),
    sendVerification: () => A.sendEmailVerification(auth.currentUser),

    getProfile: async uid => { const s = await F.getDoc(ref('users', uid)); return s.exists() ? s.data() : null; },
    saveProfile: (uid, data) => F.setDoc(ref('users', uid), data, { merge: true }),
    deleteProfile: uid => F.deleteDoc(ref('users', uid)),
    addPushToken: (uid, token) => F.updateDoc(ref('users', uid), { pushTokens: F.arrayUnion(token) }),
    removePushToken: (uid, token) => F.updateDoc(ref('users', uid), { pushTokens: F.arrayRemove(token) }),
    setClassReminders: (uid, on) => F.updateDoc(ref('users', uid), { classReminders: !!on }),
    // Students they've blocked ({ uid: name }): their group chat and journal posts are hidden.
    setBlocked: (uid, blocked) => F.updateDoc(ref('users', uid), { blocked }),
    acceptRules: uid => F.updateDoc(ref('users', uid), { rulesAccepted: Date.now() }),
    // Reported messages go to the head Sensei (reports/{id}).
    reportMessage: r => F.addDoc(F.collection(db, 'reports'), { ...r, createdAt: F.serverTimestamp() }),
    watchReports: cb => F.onSnapshot(F.query(F.collection(db, 'reports'), F.orderBy('createdAt', 'desc'), F.limit(100)),
      snap => cb(rows(snap).map(r => ({ ...r, createdAt: millis(r.createdAt) }))), err => console.error(err)),
    deleteReport: id => F.deleteDoc(ref('reports', id)),
    // Deletes a message by its path, e.g. channels/group/messages/{id} or chats/{tid}/messages/{id}.
    deleteAt: path => F.deleteDoc(F.doc(db, path)),
    // A Sensei's devices, so the Cloud Functions can notify them.
    addCoachDevice: (uid, email, token) => F.setDoc(ref('coachDevices', uid), { email, pushTokens: F.arrayUnion(token), updatedAt: Date.now() }, { merge: true }),
    removeCoachDevice: (uid, email, token) => F.setDoc(ref('coachDevices', uid), { email, pushTokens: F.arrayRemove(token), updatedAt: Date.now() }, { merge: true }),
    listStudents: async () => rows(await F.getDocs(F.query(F.collection(db, 'users'), F.where('role', 'in', ['student', 'removed', 'declined'])))),
    watchProfile: (uid, cb) => F.onSnapshot(ref('users', uid), s => cb(s.exists() ? s.data() : null), err => console.error(err)),
    watchRequests: cb => F.onSnapshot(F.query(F.collection(db, 'users'), F.where('role', '==', 'pending')),
      snap => cb(rows(snap)), err => console.error(err)),

    // EmptyHands menu: one private thread per student, shared by all coaches.
    // chats/{uid} holds a summary (for the coach's list and unread counts); messages live under it.
    // key: only the shared chats and this Sensei's private ones (the head Sensei passes null for all).
    watchChats: (cb, key) => F.onSnapshot(key
      ? F.query(F.collection(db, 'chats'), F.where('sensei', 'in', ['all', key]), F.limit(500))
      : F.query(F.collection(db, 'chats'), F.orderBy('lastAt', 'desc'), F.limit(500)),
      snap => cb(rows(snap).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0))), err => console.error(err)),
    watchChat: (uid, cb) => F.onSnapshot(ref('chats', uid), s => cb(s.exists() ? s.data() : null), err => console.error(err)),
    watchThread: (uid, cb) => F.onSnapshot(
      F.query(F.collection(db, 'chats', uid, 'messages'), F.orderBy('createdAt'), F.limitToLast(300)),
      snap => cb(rows(snap).map(m => ({ ...m, createdAt: millis(m.createdAt) }))),
      err => console.error(err)),
    // tid is a thread id (see threadId() in common.js): the shared chat or one with a single Sensei.
    sendMessage: async (tid, studentName, m) => {
      const now = Date.now();
      const { student, key } = threadParts(tid);
      await F.addDoc(F.collection(db, 'chats', tid, 'messages'), { ...m, createdAt: F.serverTimestamp() });
      // coachUnread counts the student's messages Sensei hasn't read yet (for the panel's badge).
      await F.setDoc(ref('chats', tid), { name: studentName, sensei: key, student, lastAt: now, lastFrom: m.from, lastText: m.text.slice(0, 140), [m.from + 'ReadAt']: now,
        ...(m.from === 'student' ? { coachUnread: F.increment(1) } : {}) }, { merge: true });
    },
    markChatRead: (uid, who, at = Date.now()) => F.setDoc(ref('chats', uid), { [who + 'ReadAt']: at, ...(who === 'coach' ? { coachUnread: 0 } : {}) }, { merge: true }),

    // Class group chats and training journals (channels/group-karate, journal-karate, …).
    watchChannel: (ch, cb) => F.onSnapshot(
      F.query(F.collection(db, 'channels', ch, 'messages'), F.orderBy('createdAt'), F.limitToLast(300)),
      snap => cb(rows(snap).map(m => ({ ...m, createdAt: millis(m.createdAt) }))),
      err => console.error(err)),
    postChannel: (ch, m) => F.addDoc(F.collection(db, 'channels', ch, 'messages'), { ...m, createdAt: F.serverTimestamp() }),
    deleteChannelMessage: (ch, id) => F.deleteDoc(ref('channels', ch, 'messages', id)),
    // Authors can change what they wrote; it's then marked as edited.
    editChannelMessage: (ch, id, text) => F.updateDoc(ref('channels', ch, 'messages', id), { text, editedAt: F.serverTimestamp() }),
    editMessage: (uid, id, text) => F.updateDoc(ref('chats', uid, 'messages', id), { text, editedAt: F.serverTimestamp() }),

    // Sensei's homework. Each student ticks items off in users/{uid}.homeworkDone.
    // Sensei sees all homework. A student (uid + their groups) only asks for what the security
    // rules let them read: homework set for them, and group homework for their groups.
    watchHomework: (cb, uid, audiences) => {
      const out = h => ({ ...h, createdAt: millis(h.createdAt) });
      if (!uid) return F.onSnapshot(F.query(F.collection(db, 'homework'), F.orderBy('createdAt', 'desc'), F.limit(200)),
        snap => cb(rows(snap).map(out)), err => console.error(err));
      const parts = { mine: [], group: [] };
      const emit = () => cb([...parts.mine, ...parts.group].map(out).sort((a, b) => b.createdAt - a.createdAt));
      const col = F.collection(db, 'homework');
      const stops = [
        F.onSnapshot(F.query(col, F.where('student', '==', uid)), snap => { parts.mine = rows(snap); emit(); }, err => console.error(err)),
        F.onSnapshot(F.query(col, F.where('student', '==', ''), F.where('audience', 'in', audiences)), snap => { parts.group = rows(snap); emit(); }, err => console.error(err)),
      ];
      return () => stops.forEach(stop => stop());
    },
    addHomework: h => F.addDoc(F.collection(db, 'homework'), { ...h, createdAt: F.serverTimestamp() }),
    updateHomework: (id, h) => F.updateDoc(ref('homework', id), { ...h, editedAt: F.serverTimestamp() }),
    deleteHomework: id => F.deleteDoc(ref('homework', id)),
    setHomeworkDone: (uid, id, done) => F.updateDoc(ref('users', uid), new F.FieldPath('homeworkDone', id), done ? Date.now() : F.deleteField()),

    // Sensei sees every notice; a student passes their groups and gets only those notices.
    watchNotifications: (cb, audiences) => F.onSnapshot(
      audiences
        ? F.query(F.collection(db, 'notifications'), F.where('audience', 'in', audiences), F.limit(200))
        : F.query(F.collection(db, 'notifications'), F.orderBy('createdAt', 'desc'), F.limit(200)),
      snap => cb(rows(snap).map(n => ({ ...n, createdAt: millis(n.createdAt) })).sort((a, b) => b.createdAt - a.createdAt)),
      err => console.error(err)),
    addNotification: n => F.addDoc(F.collection(db, 'notifications'), { ...n, createdAt: F.serverTimestamp() }),
    deleteNotification: id => F.deleteDoc(ref('notifications', id)),

    getCalendar: async year => { const s = await F.getDoc(ref('calendars', String(year))); return s.exists() ? s.data() : null; },
    saveCalendar: (year, data) => F.setDoc(ref('calendars', String(year)), { ...data, year: +year, updatedAt: Date.now() }),
    listCalendarYears: async () => (await F.getDocs(F.collection(db, 'calendars'))).docs.map(d => +d.id),

    getCoaches: async () => { const s = await F.getDoc(ref('settings', 'coaches')); return s.exists() ? s.data().emails || [] : []; },

    // Medals Sensei award (awards/{id}, one per student); each student reads their own.
    // Attendance register: attendance/{yyyy-mm-dd} lists the uids present. Students read the days they attended.
    getAttendance: async date => { const s = await F.getDoc(ref('attendance', date)); return s.exists() ? s.data() : null; },
    // registerDays/{date} (no names) lets students see which days had a register, to mark ✗ when absent.
    saveAttendance: async (date, present, by) => {
      const batch = F.writeBatch(db);
      batch.set(ref('attendance', date), { date, month: date.slice(0, 7), present, by, updatedAt: Date.now() });
      batch.set(ref('registerDays', date), { date });
      await batch.commit();
    },
    watchRegisterDays: (year, cb) => F.onSnapshot(F.query(F.collection(db, 'registerDays'), F.where('date', '>=', year + '-01-01'), F.where('date', '<=', year + '-12-31')),
      snap => cb(rows(snap).map(d => d.date)), err => console.error(err)),
    watchAttendanceYear: (year, cb) => F.onSnapshot(F.query(F.collection(db, 'attendance'), F.where('date', '>=', year + '-01-01'), F.where('date', '<=', year + '-12-31')),
      snap => cb(rows(snap)), err => console.error(err)),
    watchAttendanceMonth: (month, cb) => F.onSnapshot(F.query(F.collection(db, 'attendance'), F.where('month', '==', month)),
      snap => cb(rows(snap)), err => console.error(err)),
    watchMyAttendance: (uid, cb) => F.onSnapshot(F.query(F.collection(db, 'attendance'), F.where('present', 'array-contains', uid)),
      snap => cb(rows(snap).map(d => d.date).sort().reverse()), err => console.error(err)),
    watchMyAwards: (uid, cb) => F.onSnapshot(F.query(F.collection(db, 'awards'), F.where('uid', '==', uid)),
      snap => cb(rows(snap).map(a => ({ ...a, createdAt: millis(a.createdAt) })).sort((a, b) => b.createdAt - a.createdAt)), err => console.error(err)),
    watchAwards: cb => F.onSnapshot(F.query(F.collection(db, 'awards'), F.orderBy('createdAt', 'desc'), F.limit(300)),
      snap => cb(rows(snap).map(a => ({ ...a, createdAt: millis(a.createdAt) }))), err => console.error(err)),
    giveAwards: async list => {
      const batch = F.writeBatch(db);
      list.forEach(a => batch.set(F.doc(F.collection(db, 'awards')), { ...a, createdAt: F.serverTimestamp() }));
      await batch.commit();
    },
    deleteAward: id => F.deleteDoc(ref('awards', id)),
    // Grading results Sensei shares with students (results/{gradingId}_{uid}): each student reads only
    // their own marks, result and comments.
    watchMyResults: (uid, cb) => F.onSnapshot(F.query(F.collection(db, 'results'), F.where('uid', '==', uid)),
      snap => cb(rows(snap).map(r => ({ ...r, sharedAt: millis(r.sharedAt) })).sort((a, b) => (b.date || '').localeCompare(a.date || ''))), err => console.error(err)),
    shareResults: async (gradingId, list) => {
      const old = await F.getDocs(F.query(F.collection(db, 'results'), F.where('gradingId', '==', gradingId)));
      const keep = new Set(list.map(r => gradingId + '_' + r.uid));
      const batch = F.writeBatch(db);
      old.docs.forEach(d => { if (!keep.has(d.id)) batch.delete(d.ref); });
      list.forEach(r => batch.set(ref('results', gradingId + '_' + r.uid), { ...r, gradingId, sharedAt: F.serverTimestamp() }));
      await batch.commit();
    },
    unshareResults: async gradingId => {
      const old = await F.getDocs(F.query(F.collection(db, 'results'), F.where('gradingId', '==', gradingId)));
      const batch = F.writeBatch(db);
      old.docs.forEach(d => batch.delete(d.ref));
      await batch.commit();
    },
    // Grading record sheets (gradings/{id}): Sensei only. One sheet per grading, with a row per student.
    watchGradings: cb => F.onSnapshot(F.query(F.collection(db, 'gradings'), F.orderBy('date', 'desc'), F.limit(200)),
      snap => cb(rows(snap).map(g => ({ ...g, updatedAt: millis(g.updatedAt) }))), err => console.error(err)),
    saveGrading: async (id, g) => {
      if (id) { await F.setDoc(ref('gradings', id), { ...g, updatedAt: F.serverTimestamp() }); return id; }
      const d = await F.addDoc(F.collection(db, 'gradings'), { ...g, createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() });
      return d.id;
    },
    deleteGrading: id => F.deleteDoc(ref('gradings', id)),

    // Student licences (licences/{uid}): Sensei fill them in; each student can read their own.
    getLicence: async uid => { const s = await F.getDoc(ref('licences', uid)); return s.exists() ? s.data() : null; },
    saveLicence: (uid, data) => F.setDoc(ref('licences', uid), { ...data, updatedAt: Date.now() }),
    watchLicence: (uid, cb) => F.onSnapshot(ref('licences', uid), s => cb(s.exists() ? s.data() : null), () => cb(null)),
    // Tai Chi student records (taichi/{uid}): Sensei set the level; each student can read their own.
    getTaichi: async uid => { const s = await F.getDoc(ref('taichi', uid)); return s.exists() ? s.data() : null; },
    // Student numbers: the next number from settings/counters, in one transaction, so two Sensei can't hand out
    // the same one. `keep` is a number the student already has (typed on their licence before numbering).
    assignStudentNo: (uid, keep = 0) => F.runTransaction(db, async tx => {
      const cRef = ref('settings', 'counters'), uRef = ref('users', uid);
      const c = await tx.get(cRef), u = await tx.get(uRef);
      if (!u.exists()) return null;
      if (u.data().studentNo) return u.data().studentNo;
      const last = c.exists() ? (c.data().studentNo || 0) : 0, n = keep || last + 1;
      tx.set(cRef, { studentNo: Math.max(last, n) }, { merge: true }); tx.update(uRef, { studentNo: n });
      return n;
    }),
    saveTaichi: (uid, data) => F.setDoc(ref('taichi', uid), { ...data, updatedAt: Date.now() }),
    watchTaichi: (uid, cb) => F.onSnapshot(ref('taichi', uid), s => cb(s.exists() ? s.data() : null), () => cb(null)),

    saveCoaches: emails => F.setDoc(ref('settings', 'coaches'), { emails }, { merge: true }),
    getCoachSettings: async () => { const s = await F.getDoc(ref('settings', 'coaches')); return s.exists() ? s.data() : {}; },
    saveSenseiName: (key, name) => F.setDoc(ref('settings', 'coaches'), { names: { [key]: name } }, { merge: true }),
    getPayments: async () => { const s = await F.getDoc(ref('settings', 'payments')); return s.exists() ? s.data() : null; },
    // Whether card / Apple Pay payments are on (written by the deploy when there's a Stripe key).
    getCards: async () => { const s = await F.getDoc(ref('settings', 'cards')); return s.exists() ? s.data() : null; },
    // The signed-in user's token, so a Cloud Function can check who's asking.
    idToken: () => auth.currentUser.getIdToken(),
    // Payment records: written by Sensei (cash etc.) or the paypalIpn / cardPayments functions; students read their own.
    watchMyPayments: (uid, cb) => F.onSnapshot(F.query(F.collection(db, 'payments'), F.where('uid', '==', uid)),
      snap => cb(rows(snap).sort((a, b) => b.at - a.at)), err => console.error(err)),
    watchPaymentsForMonth: (month, cb) => F.onSnapshot(F.query(F.collection(db, 'payments'), F.where('month', '==', month)),
      snap => cb(rows(snap)), err => console.error(err)),
    addPayment: p => F.addDoc(F.collection(db, 'payments'), { ...p, at: Date.now() }),
    deletePayment: id => F.deleteDoc(ref('payments', id)),
    savePayments: data => F.setDoc(ref('settings', 'payments'), { ...data, updatedAt: Date.now() }),
  };
}

function demoBackend() {
  const K = 'eh-demo:';
  const load = (k, fallback) => { try { return JSON.parse(localStorage.getItem(K + k)) ?? fallback; } catch { return fallback; } };
  const store = (k, v) => { try { localStorage.setItem(K + k, JSON.stringify(v)); } catch { /* storage blocked */ } };
  const fail = code => { const e = new Error(code); e.code = code; throw e; };
  const authCbs = new Set();
  const noteCbs = new Set();

  const accounts = () => load('accounts', {});
  const me = () => {
    const uid = load('session', null);
    const hit = Object.entries(accounts()).find(([, a]) => a.uid === uid);
    return hit ? { uid, email: hit[0] } : null;
  };
  const notes = () => load('notifications', []).sort((a, b) => b.createdAt - a.createdAt);
  const emitAuth = () => { const u = me(); authCbs.forEach(cb => cb(u)); };
  const emitNotes = () => { const n = notes(); noteCbs.forEach(cb => cb(n)); };
  // Generic live queries: watch(key, read, cb) re-runs read() whenever that key changes, here or in another tab.
  const subs = new Map();
  const emit = k => (subs.get(k) || []).forEach(fn => fn());
  const watch = (k, read, cb) => {
    const fn = () => cb(read());
    if (!subs.has(k)) subs.set(k, new Set());
    subs.get(k).add(fn); setTimeout(fn);
    return () => subs.get(k).delete(fn);
  };
  addEventListener('storage', e => {
    if (e.key === K + 'notifications') emitNotes();
    if (e.key === K + 'session') emitAuth();
    if (e.key && e.key.startsWith(K)) emit(e.key.slice(K.length));
  });
  const save = (k, v) => { store(k, v); emit(k); };
  const table = name => ({ all: () => load(name, {}), put: (id, v) => { const t = load(name, {}); t[id] = v; save(name, t); }, del: id => { const t = load(name, {}); delete t[id]; save(name, t); } });
  const users = table('users');
  const cals = table('calendars');
  const chats = table('chats');

  return {
    // Accounts made on the coach page are coaches in demo mode.
    isDemoCoach: u => !!(accounts()[u.email] || {}).coach || OWNERS.includes(u.email),
    onAuth: cb => { authCbs.add(cb); setTimeout(() => cb(me())); return () => authCbs.delete(cb); },
    signUp: async (email, pw, opts = {}) => {
      email = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('auth/invalid-email');
      if (pw.length < 6) fail('auth/weak-password');
      const a = accounts();
      if (a[email]) fail('auth/email-already-in-use');
      a[email] = { uid: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), pw, coach: !!opts.coach };
      store('accounts', a);
      store('session', a[email].uid);
      emitAuth();
      return me();
    },
    signIn: async (email, pw) => {
      const a = accounts()[email.trim().toLowerCase()];
      if (!a || a.pw !== pw) fail('auth/invalid-credential');
      store('session', a.uid);
      emitAuth();
      return me();
    },
    signOut: async () => { store('session', null); emitAuth(); },
    resetPassword: async () => {},
    sendVerification: async () => {},
    reloadUser: async () => me(),
    reauthenticate: async pw => { if ((accounts()[me().email] || {}).pw !== pw) fail('auth/invalid-credential'); },
    deleteAccount: async () => {
      const u = me(); const a = accounts(); delete a[u.email]; store('accounts', a);
      store('session', null); emitAuth();
    },

    getProfile: async uid => users.all()[uid] || null,
    saveProfile: async (uid, data) => users.put(uid, { ...(users.all()[uid] || {}), ...data }),
    deleteProfile: async uid => users.del(uid),
    addPushToken: async () => {},
    removePushToken: async () => {},
    setClassReminders: async (uid, on) => users.put(uid, { ...(users.all()[uid] || {}), classReminders: !!on }),
    setBlocked: async (uid, blocked) => users.put(uid, { ...(users.all()[uid] || {}), blocked }),
    acceptRules: async uid => users.put(uid, { ...(users.all()[uid] || {}), rulesAccepted: Date.now() }),
    reportMessage: async r => save('reports', [...load('reports', []), { ...r, id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), createdAt: Date.now() }]),
    watchReports: cb => watch('reports', () => load('reports', []).sort((a, b) => b.createdAt - a.createdAt), cb),
    deleteReport: async id => save('reports', load('reports', []).filter(r => r.id !== id)),
    deleteAt: async path => {
      const [top, a, , id] = path.split('/');
      const key = top === 'channels' ? 'ch:' + a : 'msgs:' + a;
      save(key, load(key, []).filter(m => m.id !== id));
    },
    addCoachDevice: async () => {},
    removeCoachDevice: async () => {},
    listStudents: async () => Object.entries(users.all()).map(([id, u]) => ({ id, ...u })).filter(u => ['student', 'removed', 'declined'].includes(u.role)),
    watchProfile: (uid, cb) => watch('users', () => users.all()[uid] || null, cb),
    watchRequests: cb => watch('users', () => Object.entries(users.all()).map(([id, u]) => ({ id, ...u })).filter(u => u.role === 'pending'), cb),

    watchChats: (cb, key) => watch('chats', () => Object.entries(chats.all()).map(([id, c]) => ({ id, ...c })).filter(c => !key || ['all', key].includes(threadParts(c.id).key)).sort((a, b) => b.lastAt - a.lastAt), cb),
    watchChat: (uid, cb) => watch('chats', () => chats.all()[uid] || null, cb),
    watchThread: (uid, cb) => watch('msgs:' + uid, () => load('msgs:' + uid, []), cb),
    sendMessage: async (uid, studentName, m) => {
      const now = Date.now();
      save('msgs:' + uid, [...load('msgs:' + uid, []), { ...m, id: 'm' + now.toString(36) + Math.random().toString(36).slice(2, 5), createdAt: now }]);
      const c = chats.all()[uid] || {};
      chats.put(uid, { ...c, name: studentName, sensei: threadParts(uid).key, student: threadParts(uid).student, lastAt: now, lastFrom: m.from, lastText: m.text.slice(0, 140), [m.from + 'ReadAt']: now,
        ...(m.from === 'student' ? { coachUnread: (c.coachUnread || 0) + 1 } : {}) });
    },
    markChatRead: async (uid, who, at = Date.now()) => chats.put(uid, { ...(chats.all()[uid] || {}), [who + 'ReadAt']: at, ...(who === 'coach' ? { coachUnread: 0 } : {}) }),

    watchChannel: (ch, cb) => watch('ch:' + ch, () => load('ch:' + ch, []), cb),
    postChannel: async (ch, m) => { const now = Date.now(); save('ch:' + ch, [...load('ch:' + ch, []), { ...m, id: 'c' + now.toString(36) + Math.random().toString(36).slice(2, 5), createdAt: now }]); },
    deleteChannelMessage: async (ch, id) => save('ch:' + ch, load('ch:' + ch, []).filter(m => m.id !== id)),
    editChannelMessage: async (ch, id, text) => save('ch:' + ch, load('ch:' + ch, []).map(m => m.id === id ? { ...m, text, editedAt: Date.now() } : m)),
    editMessage: async (uid, id, text) => save('msgs:' + uid, load('msgs:' + uid, []).map(m => m.id === id ? { ...m, text, editedAt: Date.now() } : m)),

    watchHomework: cb => watch('homework', () => load('homework', []).sort((a, b) => b.createdAt - a.createdAt), cb),
    addHomework: async h => { const now = Date.now(); save('homework', [...load('homework', []), { ...h, id: 'h' + now.toString(36), createdAt: now }]); },
    updateHomework: async (id, h) => save('homework', load('homework', []).map(x => (x.id === id ? { ...x, ...h, editedAt: Date.now() } : x))),
    deleteHomework: async id => save('homework', load('homework', []).filter(h => h.id !== id)),
    setHomeworkDone: async (uid, id, done) => {
      const u = users.all()[uid] || {}; const d = { ...(u.homeworkDone || {}) };
      if (done) d[id] = Date.now(); else delete d[id];
      users.put(uid, { ...u, homeworkDone: d });
    },

    watchNotifications: cb => { noteCbs.add(cb); setTimeout(() => cb(notes())); return () => noteCbs.delete(cb); },
    addNotification: async n => {
      store('notifications', [...notes(), { ...n, id: 'n' + Date.now().toString(36), createdAt: Date.now() }]);
      emitNotes();
    },
    deleteNotification: async id => { store('notifications', notes().filter(n => n.id !== id)); emitNotes(); },

    getCalendar: async year => cals.all()[year] || null,
    saveCalendar: async (year, data) => cals.put(year, { ...data, year: +year, updatedAt: Date.now() }),
    listCalendarYears: async () => Object.keys(cals.all()).map(Number),

    getCoaches: async () => load('coaches', []),
    getCoachSettings: async () => ({ emails: load('coaches', []), names: load('senseiNames', {}) }),
    saveSenseiName: async (key, name) => store('senseiNames', { ...load('senseiNames', {}), [key]: name }),
    getAttendance: async date => load('att', {})[date] || null,
    saveAttendance: async (date, present, by) => { const t = load('att', {}); t[date] = { id: date, date, month: date.slice(0, 7), present, by, updatedAt: Date.now() }; save('att', t); },
    watchRegisterDays: (year, cb) => watch('att', () => Object.keys(load('att', {})).filter(d => d.startsWith(year + '-')), cb),
    watchAttendanceYear: (year, cb) => watch('att', () => Object.values(load('att', {})).filter(d => d.date.startsWith(year + '-')), cb),
    watchAttendanceMonth: (month, cb) => watch('att', () => Object.values(load('att', {})).filter(d => d.month === month), cb),
    watchMyAttendance: (uid, cb) => watch('att', () => Object.values(load('att', {})).filter(d => d.present.includes(uid)).map(d => d.date).sort().reverse(), cb),
    watchMyAwards: (uid, cb) => watch('awards', () => load('awards', []).filter(a => a.uid === uid).sort((a, b) => b.createdAt - a.createdAt), cb),
    watchAwards: cb => watch('awards', () => load('awards', []).sort((a, b) => b.createdAt - a.createdAt), cb),
    giveAwards: async list => { const now = Date.now(); save('awards', [...load('awards', []), ...list.map((a, i) => ({ ...a, id: 'a' + now.toString(36) + i, createdAt: now }))]); },
    deleteAward: async id => save('awards', load('awards', []).filter(a => a.id !== id)),
    watchMyResults: (uid, cb) => watch('results', () => Object.values(load('results', {})).filter(r => r.uid === uid).sort((a, b) => (b.date || '').localeCompare(a.date || '')), cb),
    shareResults: async (gradingId, list) => {
      const t = Object.fromEntries(Object.entries(load('results', {})).filter(([, r]) => r.gradingId !== gradingId));
      list.forEach(r => { t[gradingId + '_' + r.uid] = { ...r, id: gradingId + '_' + r.uid, gradingId, sharedAt: Date.now() }; });
      save('results', t);
    },
    unshareResults: async gradingId => save('results', Object.fromEntries(Object.entries(load('results', {})).filter(([, r]) => r.gradingId !== gradingId))),
    watchGradings: cb => watch('gradings', () => Object.entries(load('gradings', {})).map(([id, g]) => ({ id, ...g })).sort((a, b) => (b.date || '').localeCompare(a.date || '')), cb),
    saveGrading: async (id, g) => { const t = load('gradings', {}); const key = id || 'g' + Date.now().toString(36); t[key] = { ...g, updatedAt: Date.now() }; save('gradings', t); return key; },
    deleteGrading: async id => { const t = load('gradings', {}); delete t[id]; save('gradings', t); },
    getLicence: async uid => load('lic:' + uid, null),
    saveLicence: async (uid, data) => save('lic:' + uid, { ...data, updatedAt: Date.now() }),
    watchLicence: (uid, cb) => watch('lic:' + uid, () => load('lic:' + uid, null), cb),
    getTaichi: async uid => load('tc:' + uid, null),
    assignStudentNo: async (uid, keep = 0) => {
      const u = users.all()[uid]; if (!u) return null; if (u.studentNo) return u.studentNo;
      const last = load('counters', 0), n = keep || last + 1;
      store('counters', Math.max(last, n)); users.put(uid, { ...u, studentNo: n }); return n;
    },
    saveTaichi: async (uid, data) => save('tc:' + uid, { ...data, updatedAt: Date.now() }),
    watchTaichi: (uid, cb) => watch('tc:' + uid, () => load('tc:' + uid, null), cb),
    saveCoaches: async emails => store('coaches', emails),
    getPayments: async () => load('payments', null),
    getCards: async () => load('cards', null),
    idToken: async () => 'demo',
    watchMyPayments: (uid, cb) => watch('pmts', () => load('pmts', []).filter(p => p.uid === uid).sort((a, b) => b.at - a.at), cb),
    watchPaymentsForMonth: (month, cb) => watch('pmts', () => load('pmts', []).filter(p => p.month === month), cb),
    addPayment: async p => save('pmts', [...load('pmts', []), { ...p, id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: Date.now() }]),
    deletePayment: async id => save('pmts', load('pmts', []).filter(p => p.id !== id)),
    savePayments: async data => save('payments', { ...data, updatedAt: Date.now() }),
  };
}
