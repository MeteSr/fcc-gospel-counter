import { AuthClient } from '@icp-sdk/auth/client';
import { Ed25519KeyIdentity } from '@icp-sdk/core/identity';
import { createBackendActor, isLocal } from './api.js';
import { fmt, setYear } from './common.js';

const $ = (id) => document.getElementById(id);
const views = ['view-signin', 'view-claim', 'view-denied', 'view-dash'];
const show = (id) => views.forEach((v) => ($(v).hidden = v !== id));

// Local development has no Internet Identity: open admin.html?dev to use a throwaway key.
const devMode = isLocal && new URLSearchParams(location.search).has('dev');
const SESSION_NS = 8n * 3600n * 1_000_000_000n; // 8 hours

let auth;
let actor;
let pledges = [];
let stats = null;
let editingId = null;
let lastUpdated = null; // backend's change marker; when it moves, reload
let pendingReload = false; // a change arrived while a row was being edited
let knownIds = null;
const freshIds = new Set(); // recently arrived pledges, briefly highlighted
const POLL_MS = 5000;

function devIdentity() {
  let json;
  try { json = localStorage.getItem('dev-identity'); } catch {}
  const id = json ? Ed25519KeyIdentity.fromJSON(json) : Ed25519KeyIdentity.generate();
  try { localStorage.setItem('dev-identity', JSON.stringify(id.toJSON())); } catch {}
  return id;
}

async function start() {
  if (devMode) return enter(devIdentity());
  auth = new AuthClient();
  await auth.ready();
  if (auth.isAuthenticated()) return enter(await auth.getIdentity());
  show('view-signin');
}

$('signin').addEventListener('click', async () => {
  $('signin-msg').textContent = '';
  try {
    const identity = await auth.signIn({ maxTimeToLive: SESSION_NS });
    await enter(identity);
  } catch (e) {
    console.error(e);
    $('signin-msg').textContent = 'Sign-in was cancelled or failed. Please try again.';
  }
});

$('signout').addEventListener('click', async () => {
  if (devMode) { try { localStorage.removeItem('dev-identity'); } catch {} location.reload(); return; }
  await auth.signOut();
  location.reload();
});

async function enter(identity) {
  actor = await createBackendActor(identity);
  $('signout').hidden = false;
  const me = await actor.whoami();
  $('whoami').hidden = false;
  $('whoami').textContent = `Signed in as ${me.principal.toText()}`;
  if (me.isAdmin) return openDashboard();
  show(me.adminClaimed ? 'view-denied' : 'view-claim');
}

$('claim').addEventListener('click', async () => {
  $('claim').disabled = true;
  $('claim-msg').textContent = '';
  try {
    const r = await actor.claimAdmin();
    if ('err' in r) throw new Error(r.err);
    await openDashboard();
  } catch (e) {
    $('claim-msg').textContent = e.message || 'Could not claim admin.';
    $('claim').disabled = false;
  }
});

// ---------- Dashboard ----------

async function openDashboard() {
  show('view-dash');
  await load();
  schedulePoll();
}

// ---------- Auto-refresh ----------
// Poll the cheap getStats query; reload the list only when lastUpdated changes.
let pollTimer;
function schedulePoll() {
  clearTimeout(pollTimer);
  if (document.visibilityState === 'visible') pollTimer = setTimeout(poll, POLL_MS);
}
async function poll() {
  try {
    const s = await actor.getStats();
    setLive(true);
    if (s.lastUpdated !== lastUpdated) {
      if (editingId !== null) {
        pendingReload = true;
        setMsg('dash-msg', 'New changes arrived. The list will update when you save or cancel.');
      } else {
        await load();
      }
    }
  } catch (e) {
    console.error(e);
    setLive(false);
  }
  schedulePoll();
}
document.addEventListener('visibilitychange', () => {
  if ($('view-dash').hidden) return;
  if (document.visibilityState === 'visible') poll(); else clearTimeout(pollTimer);
});
function setLive(ok) {
  $('live-dot').classList.toggle('off', !ok);
  $('live-text').textContent = ok ? 'Live' : 'Reconnecting…';
}
function flushPending() {
  if (pendingReload) { pendingReload = false; load(); }
}

async function load() {
  if (knownIds === null) setMsg('dash-msg', 'Loading…');
  try {
    const [list, s] = await Promise.all([actor.listPledges(), actor.getStats()]);
    pledges = list
      .map((p) => ({
        id: Number(p.id),
        name: p.name,
        partners: p.partners,
        goal: Number(p.goal),
        year: Number(p.year),
        createdAt: new Date(Number(p.createdAt / 1_000_000n)),
      }))
      .sort((a, b) => b.id - a.id);
    if (knownIds !== null) {
      for (const p of pledges) {
        if (!knownIds.has(p.id)) {
          freshIds.add(p.id);
          setTimeout(() => freshIds.delete(p.id), 6000);
        }
      }
    }
    knownIds = new Set(pledges.map((p) => p.id));
    lastUpdated = s.lastUpdated;
    pendingReload = false;
    stats = { year: Number(s.year), total: Number(s.total), participants: Number(s.participants) };
    setYear(stats.year);
    if (document.activeElement !== $('year')) $('year').value = stats.year;
    if (/^(Loading|New changes)/.test($('dash-msg').textContent)) setMsg('dash-msg', '');
    render();
  } catch (e) {
    console.error(e);
    setMsg('dash-msg', 'Could not load pledges: ' + (e.message || e), 'err');
  }
}

function setMsg(id, text, kind = '') {
  $(id).textContent = text;
  $(id).className = 'msg' + (kind ? ' ' + kind : '');
}

function renderStats() {
  $('s-total').textContent = fmt(stats.total);
  $('s-people').textContent = fmt(stats.participants);
  $('s-avg').textContent = stats.participants ? fmt(Math.round(stats.total / stats.participants)) : '–';
}

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function render() {
  renderStats();
  const q = $('search').value.trim().toLowerCase();
  const rows = pledges.filter((p) => !q || p.name.toLowerCase().includes(q) || p.partners.some((x) => x.toLowerCase().includes(q)));
  $('empty').hidden = rows.length > 0;
  $('empty').textContent = pledges.length
    ? 'No pledges match your search.'
    : 'No pledges yet. Each submission will appear here with Edit and Delete buttons.';
  $('rows').innerHTML = rows.map((p) => (p.id === editingId ? editRow(p) : viewRow(p))).join('');
  if (editingId !== null) $('rows').querySelector('tr.editing input')?.focus();
}

function viewRow(p) {
  const yearTag = p.year !== stats.year ? `<span class="other-year" title="Not counted in the current total">${p.year}</span>` : '';
  return `<tr data-id="${p.id}"${freshIds.has(p.id) ? ' class="fresh"' : ''}>
    <td class="muted c-id">${p.id}</td>
    <td class="c-name">${esc(p.name)}</td>
    <td class="c-partners" data-label="Partners">${p.partners.length ? esc(p.partners.join(', ')) : '<span class="muted">—</span>'}</td>
    <td class="num c-goal" data-label="Goal">${fmt(p.goal)}${yearTag}</td>
    <td class="muted c-date">${dateFmt.format(p.createdAt)}</td>
    <td class="actions">
      <button type="button" class="ghost" data-act="edit" aria-label="Edit pledge ${p.id}">Edit</button>
      <button type="button" class="ghost danger" data-act="delete" aria-label="Delete pledge ${p.id}">Delete</button>
    </td>
  </tr>`;
}

function editRow(p) {
  return `<tr data-id="${p.id}" class="editing">
    <td class="muted c-id">${p.id}</td>
    <td class="c-name" data-label="Name"><input name="pledge-name" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other" maxlength="80" value="${esc(p.name)}" aria-label="Name" /></td>
    <td class="c-partners" data-label="Partners"><input name="pledge-partners" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other" value="${esc(p.partners.join('; '))}" aria-label="Partners, separated by semicolons" placeholder="Separate with ;" /></td>
    <td class="num c-goal" data-label="Goal"><input name="pledge-goal" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other" class="goal-edit" type="number" min="1" max="1000000" value="${p.goal}" aria-label="Goal" /></td>
    <td class="muted c-date">${dateFmt.format(p.createdAt)}<div class="row-err" role="alert"></div></td>
    <td class="actions">
      <button type="button" class="ghost" data-act="save">Save</button>
      <button type="button" class="ghost" data-act="cancel">Cancel</button>
    </td>
  </tr>`;
}

const splitPartners = (t) => t.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);

$('rows').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const tr = btn.closest('tr');
  const id = Number(tr.dataset.id);
  const p = pledges.find((x) => x.id === id);
  const act = btn.dataset.act;

  if (act === 'edit') { editingId = id; render(); }
  if (act === 'cancel') { editingId = null; render(); flushPending(); }
  if (act === 'save') await save(tr, p);
  if (act === 'delete') {
    if (!confirm(`Delete the pledge from ${p.name} (goal ${fmt(p.goal)})? This can't be undone.`)) return;
    btn.disabled = true;
    try {
      await actor.removePledge(BigInt(id));
      setMsg('dash-msg', `Deleted pledge #${id}.`, 'ok');
      await load();
    } catch (err) {
      setMsg('dash-msg', 'Delete failed: ' + err.message, 'err');
      btn.disabled = false;
    }
  }
});

$('rows').addEventListener('keydown', (e) => {
  const tr = e.target.closest('tr.editing');
  if (!tr) return;
  if (e.key === 'Enter') tr.querySelector('[data-act=save]').click();
  if (e.key === 'Escape') tr.querySelector('[data-act=cancel]').click();
});

async function save(tr, p) {
  const name = tr.querySelector('[name=pledge-name]').value;
  const partners = splitPartners(tr.querySelector('[name=pledge-partners]').value);
  const goal = Number(tr.querySelector('[name=pledge-goal]').value);
  const errEl = tr.querySelector('.row-err');
  if (!Number.isInteger(goal) || goal < 1) { errEl.textContent = 'Goal must be a whole number of at least 1.'; return; }
  tr.querySelectorAll('button, input').forEach((el) => (el.disabled = true));
  try {
    const r = await actor.updatePledge(BigInt(p.id), name, partners, BigInt(goal));
    if ('err' in r) throw new Error(r.err);
    editingId = null;
    setMsg('dash-msg', `Saved pledge #${p.id}.`, 'ok');
    await load();
  } catch (err) {
    tr.querySelectorAll('button, input').forEach((el) => (el.disabled = false));
    errEl.textContent = err.message;
  }
}

async function addPledge() {
  const name = $('add-name').value.trim();
  const goal = Number($('add-goal').value);
  if (!name) return setMsg('add-msg', 'Please enter a name.', 'err');
  if (!Number.isInteger(goal) || goal < 1) return setMsg('add-msg', 'Goal must be a whole number of at least 1.', 'err');
  $('add-submit').disabled = true;
  try {
    const r = await actor.adminAddPledge(name, splitPartners($('add-partners').value), BigInt(goal));
    if ('err' in r) throw new Error(r.err);
    ['add-name', 'add-partners', 'add-goal'].forEach((id) => ($(id).value = ''));
    setMsg('add-msg', `Added ${fmt(goal)} for ${name}.`, 'ok');
    await load();
    $('add-name').focus();
  } catch (err) {
    setMsg('add-msg', err.message, 'err');
  } finally {
    $('add-submit').disabled = false;
  }
}
$('add-submit').addEventListener('click', addPledge);
$('add-form').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !$('add-submit').disabled) {
    e.preventDefault();
    addPledge();
  }
});

$('search').addEventListener('input', render);
$('refresh').addEventListener('click', load);

$('save-year').addEventListener('click', async () => {
  const year = Number($('year').value);
  if (!Number.isInteger(year) || year < 2000 || year > 2099) return alert('Enter a year like 2028.');
  if (year === stats.year) return;
  if (!confirm(`Switch the public count to ${year}? Pledges for ${stats.year} are kept but will no longer be counted.`)) return;
  await actor.setTargetYear(BigInt(year));
  setMsg('dash-msg', `Target year is now ${year}.`, 'ok');
  await load();
});

// CSV export happens in the browser; nothing leaves this page.
$('csv').addEventListener('click', () => {
  // Prefix cells that spreadsheets would treat as formulas.
  const cell = (v) => {
    let t = String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const lines = [['id', 'name', 'partners', 'goal', 'year', 'submitted'].join(',')];
  for (const p of [...pledges].sort((a, b) => a.id - b.id)) {
    lines.push([p.id, p.name, p.partners.join('; '), p.goal, p.year, p.createdAt.toISOString()].map(cell).join(','));
  }
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: `gospel-pledges-${new Date().toISOString().slice(0, 10)}.csv`,
  });
  a.click();
  URL.revokeObjectURL(a.href);
});

start().catch((e) => {
  console.error(e);
  show('view-signin');
  $('signin-msg').textContent = 'Something went wrong loading the admin page. Please refresh.';
});
