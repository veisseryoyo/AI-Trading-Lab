const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const owner = { uid: 'owner-fixture', email: 'veisseryoyo@gmail.com' };
const member = { uid: 'member-fixture', email: 'member@example.test' };
const key = 'tradingroom.v1';
const portfolio = user => `users/${user.uid}/data/portfolio`;
const state = (cash, saved = 1) => ({ v: 2, cash, log: [], pos: {}, hist: [], saved });
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));

function boot({ admin = false, query = '', local, cloud } = {}) {
  const name = admin ? 'admin' : 'app';
  const html = fs.readFileSync(path.join(__dirname, `../docs/${name}.html`), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const wallet = new Map(local ? [[key, JSON.stringify(local)]] : []);
  const docs = new Map(cloud || []);
  const els = new Map();
  const memberButton = { dataset: { e: member.email, u: member.uid } };
  const el = id => {
    if (!els.has(id)) els.set(id, { textContent: '', style: {}, addEventListener() {},
      querySelector: () => el('empty'), querySelectorAll: selector => id === 'memList' && selector === '.dm' ? [memberButton] : [] });
    return els.get(id);
  };
  const cfg = { failRead: false, failCommit: false, failLogout: false, allowConfirm: true, pendingRead: null, pendingCommit: null, latestBatch: [], writes: 0, initCalls: 0 };
  const snap = id => ({ exists: docs.has(id), data: () => structuredClone(docs.get(id)) });
  const db = {
    doc(id) { return { id, async get() { if (cfg.pendingRead) await cfg.pendingRead.promise; if (cfg.failRead) throw new Error('read failed'); return snap(id); } }; },
    async runTransaction(fn) { const changes = []; await fn({ get: async ref => snap(ref.id), set: (ref, value) => changes.push([ref.id, structuredClone(value)]) }); for (const [id, value] of changes) { docs.set(id, value); cfg.writes++; } },
    batch() { const ids = []; return { delete: ref => ids.push(ref.id), async commit() {
      cfg.latestBatch = ids; if (cfg.pendingCommit) await cfg.pendingCommit.promise;
      if (cfg.failCommit) throw new Error('permission denied');
      for (const id of ids) docs.delete(id);
    } }; },
    collection: id => ({ get: async () => ({ empty: id !== 'members', size: id === 'members' ? 1 : 0, docs: id === 'members' ? [{ id: member.email, data: () => ({ uid: member.uid }) }] : [] }) })
  };
  let authChange;
  const context = vm.createContext({
    document: { getElementById: el }, location: { search: query, hash: '' },
    URLSearchParams, navigator: {}, addEventListener() {}, confirm: () => cfg.allowConfirm,
    fetch: () => new Promise(() => {}),
    localStorage: { getItem: k => wallet.get(k) ?? null, setItem: (k, v) => wallet.set(k, v), removeItem: k => wallet.delete(k) },
    firebase: { initializeApp() { cfg.initCalls++; }, firestore: () => db, auth: () => ({
      onAuthStateChanged(fn) { authChange = fn; },
      async signOut() { if(cfg.failLogout) throw new Error('logout failed'); await authChange(null); }
    }) }
  });
  const run = src => vm.runInContext(src, context);
  run(script);
  return { cfg, docs, wallet, el, run, login: user => authChange(user), memberButton };
}

test('a visit on an empty device restores existing cloud data without writing', async () => {
  const f = boot({ cloud: [[portfolio(owner), { state: state(7000) }]] });
  await f.login(owner);
  assert.equal(f.run('P.cash'), 7000);
  assert.equal(f.cfg.writes, 0);
  assert.equal(JSON.parse(f.wallet.get(key)).cash, 7000);
});
test('an edit while the initial read is pending does not overwrite an existing cloud portfolio', async () => {
  const f = boot({ cloud: [[portfolio(owner), { state: state(7000) }]] });
  f.cfg.pendingRead = deferred();
  const login = f.login(owner);
  f.run('P.cash=500;save()');
  assert.equal(f.cfg.writes, 0);
  f.cfg.pendingRead.resolve(); await login;
  assert.equal(f.docs.get(portfolio(owner)).state.cash, 7000);
  assert.equal(f.run('P.cash'), 500);
  assert.equal(f.el('syncChoice').hidden, false);
  f.el('useCloud').onclick();
  assert.equal(f.run('P.cash'), 7000);
  assert.equal(f.cfg.writes, 0);
});
test('replacing a different cloud portfolio requires confirmation', async () => {
  const f = boot({ local: state(3000), cloud: [[portfolio(owner), { state: state(7000) }]] });
  await f.login(owner);
  f.cfg.allowConfirm = false; f.el('useLocal').onclick(); await tick();
  assert.equal(f.cfg.writes, 0);
  f.cfg.allowConfirm = true; f.el('useLocal').onclick(); await f.run('session.writes');
  assert.equal(f.docs.get(portfolio(owner)).state.cash, 3000);
});
test('a stale tab cannot overwrite work saved by another device after sign-in', async () => {
  const f = boot({ local: state(3000), cloud: [[portfolio(owner), { state: state(3000) }]] });
  await f.login(owner);
  f.docs.set(portfolio(owner), { state: state(4000) });
  f.run('P.cash=5000;save()'); await f.run('session.writes');
  assert.equal(f.docs.get(portfolio(owner)).state.cash, 4000);
  assert.equal(JSON.parse(f.wallet.get(key)).cash, 5000);
  assert.match(f.el('saveInfo').textContent, /מכשיר אחר/);
});
test('read errors leave local work intact, without allowing cloud writes', async () => {
  const f = boot({ local: state(3000) }); f.cfg.failRead = true;
  await f.login(owner); f.run('P.cash=6000;save()'); await tick();
  assert.equal(f.cfg.writes, 0); assert.equal(JSON.parse(f.wallet.get(key)).cash, 6000);
  assert.match(f.el('saveInfo').textContent, /לא ניתן לקרוא/);
});
test('a late cloud read is ignored after the account signs out', async () => {
  const f = boot({ cloud: [[portfolio(owner), { state: state(7000) }]] });
  f.cfg.pendingRead = deferred(); const login = f.login(owner);
  await f.login(null); f.cfg.pendingRead.resolve(); await login;
  assert.equal(f.run('P.cash'), 100000); assert.equal(f.cfg.writes, 0);
});
test('self-test URL does not hydrate from production storage or initialize Firebase', async () => {
  const f = boot({ query: '?selftest', local: state(3000) });
  assert.equal(f.run('P.cash'), 100000); f.run('P.cash=400;save()');
  assert.equal(JSON.parse(f.wallet.get(key)).cash, 3000); assert.equal(f.cfg.initCalls, 0);
});
test('signed-out delete does not use the backend', async () => {
  const f = boot({ local: state(3000) }); await f.login(null); await f.el('bDelete').onclick();
  assert.equal(f.wallet.has(key), false); assert.deepEqual(f.cfg.latestBatch, []);
  assert.match(f.el('deleteStatus').textContent, /מהדפדפן הזה/);
});
test('a failed cloud delete keeps the local portfolio and the membership', async () => {
  const f = boot({ local: state(3000), cloud: [[portfolio(member), { state: state(3000) }], [`members/${member.email}`, { uid: member.uid }]] });
  await f.login(member); f.cfg.failCommit = true; await f.el('bDelete').onclick();
  assert.deepEqual(f.cfg.latestBatch, [portfolio(member), `members/${member.email}`]);
  assert.equal(f.docs.size, 2); assert.equal(JSON.parse(f.wallet.get(key)).cash, 3000);
  assert.match(f.el('deleteStatus').textContent, /לא אושרה/);
});
test('a successful owner delete waits for cloud acknowledgement before clearing local state', async () => {
  const f = boot({ local: state(3000), cloud: [[portfolio(owner), { state: state(3000) }]] });
  await f.login(owner); f.cfg.pendingCommit = deferred(); const done = f.el('bDelete').onclick();
  await tick(); assert.equal(f.wallet.has(key), true); f.cfg.pendingCommit.resolve(); await done;
  assert.equal(f.wallet.has(key), false); assert.equal(f.docs.has(portfolio(owner)), false);
  assert.match(f.el('deleteStatus').textContent, /מהדפדפן ומהענן/);
});
test('a sign-out error is not reported as a delete error after both copies were removed', async () => {
  const f = boot({ local: state(3000), cloud: [[portfolio(owner), { state: state(3000) }]] });
  await f.login(owner); f.cfg.failLogout = true; await f.el('bDelete').onclick();
  assert.equal(f.docs.size, 0); assert.equal(f.wallet.has(key), false);
  assert.match(f.el('deleteStatus').textContent, /ההתנתקות נכשלה/);
});
test('admin deletion does not report success or remove membership if the batch fails', async () => {
  const f = boot({ admin: true, cloud: [['config/site', { open: false }], [portfolio(member), { state: state(3000) }], [`members/${member.email}`, { uid: member.uid }]] });
  await f.run('loadAll()');
  f.cfg.failCommit = true; await f.memberButton.onclick();
  assert.equal(f.docs.size, 3); assert.match(f.el('msg').textContent, /לא אושרה/);
  f.cfg.failCommit = false; await f.memberButton.onclick();
  assert.equal(f.docs.size, 1); assert.match(f.el('msg').textContent, /הגישה הוסרה/);
});
test('delete waits for initial authentication instead of treating the browser as signed out', async () => {
  const f = boot({ local: state(3000) });
  await f.el('bDelete').onclick();
  assert.equal(JSON.parse(f.wallet.get(key)).cash, 3000);
  assert.deepEqual(f.cfg.latestBatch, []);
  assert.match(f.el('deleteStatus').textContent, /בדיקת ההתחברות/);
});
