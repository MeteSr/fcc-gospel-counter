import { submitPledge } from './api.js';
import { fmt } from './common.js';

const IGNORE = 'autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other"';
const MAX_PARTNERS = 5;
const $ = (id) => document.getElementById(id);
const dialog = $('pledge-modal');
const goalEl = $('m-goal');
const nameEl = $('m-name');
const partnersEl = $('m-partners');
const addBtn = $('m-add-partner');
const submitBtn = $('m-submit');
const msg = $('m-msg');

// ---------- open / close (with exit animation) ----------
function open() {
  showStep('form');
  dialog.showModal();
  requestAnimationFrame(() => nameEl.focus());
}
function close() {
  if (!dialog.open || dialog.classList.contains('closing')) return;
  dialog.classList.add('closing');
  const done = () => { dialog.classList.remove('closing'); dialog.close(); };
  matchMedia('(prefers-reduced-motion: reduce)').matches ? done() : setTimeout(done, 180);
}
document.querySelector('.cta-button').addEventListener('click', (e) => { e.preventDefault(); open(); });
dialog.addEventListener('click', (e) => {
  if (e.target === dialog || e.target.closest('[data-close]')) close(); // backdrop or close buttons
});
dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); // Esc

function showStep(step) {
  $('modal-form').hidden = step !== 'form';
  $('modal-success').hidden = step !== 'success';
}

// ---------- goal picker ----------
const clampGoal = (n) => Math.min(10000, Math.max(1, Math.round(n) || 1));
function setGoal(n) {
  goalEl.value = clampGoal(n);
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', Number(c.dataset.goal) === Number(goalEl.value)));
}
document.querySelectorAll('.step-btn').forEach((b) => b.addEventListener('click', () => setGoal(Number(goalEl.value) + Number(b.dataset.step))));
document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => setGoal(Number(c.dataset.goal))));
goalEl.addEventListener('change', () => setGoal(Number(goalEl.value)));

// ---------- partners ----------
function addPartnerRow(focus = false) {
  const n = partnersEl.children.length + 1;
  const row = document.createElement('div');
  row.className = 'partner-row';
  row.innerHTML = `<input type="text" maxlength="80" ${IGNORE} aria-label="Partner ${n} name" placeholder="Partner's name" />
    <button type="button" class="icon-btn" aria-label="Remove partner">×</button>`;
  row.querySelector('button').addEventListener('click', () => {
    if (partnersEl.children.length > 1) row.remove();
    else row.querySelector('input').value = '';
    updatePartnerUi();
  });
  partnersEl.appendChild(row);
  if (focus) row.querySelector('input').focus();
  updatePartnerUi();
}
function updatePartnerUi() {
  const count = partnersEl.children.length;
  addBtn.disabled = count >= MAX_PARTNERS;
  partnersEl.querySelectorAll('.icon-btn').forEach((b) => (b.hidden = count === 1));
}
addBtn.addEventListener('click', () => addPartnerRow(true));

// ---------- submit ----------
function reset() {
  nameEl.value = '';
  partnersEl.innerHTML = '';
  addPartnerRow();
  setGoal(12);
  msg.textContent = '';
}

async function submit() {
  msg.textContent = '';
  const name = nameEl.value.trim();
  const partners = [...partnersEl.querySelectorAll('input')].map((i) => i.value.trim()).filter(Boolean);
  const goal = Number(goalEl.value);
  const fail = (text, el) => { msg.textContent = text; msg.className = 'msg err'; el?.focus(); };
  if (!name) return fail('Please enter your name.', nameEl);
  if (partners.length === 0) return fail('Please enter at least one accountability partner.', partnersEl.querySelector('input'));
  if (!Number.isInteger(goal) || goal < 1 || goal > 10000) return fail('Please choose a goal between 1 and 10,000.', goalEl);

  submitBtn.disabled = true;
  submitBtn.textContent = 'Saving…';
  try {
    await submitPledge(name, partners, goal);
    $('m-thanks-name').textContent = name.split(/\s+/)[0];
    $('m-thanks-goal').textContent = fmt(goal);
    showStep('success');
    window.dispatchEvent(new Event('pledge-added'));
  } catch (err) {
    console.error(err);
    fail(err.message?.length < 120 ? err.message : 'Something went wrong. Please try again.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Add my goal';
  }
}
submitBtn.addEventListener('click', submit);
$('modal-form').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !submitBtn.disabled) { e.preventDefault(); submit(); }
});
$('modal-form').addEventListener('input', () => { msg.textContent = ''; });
$('m-again').addEventListener('click', () => { reset(); showStep('form'); nameEl.focus(); });

reset();
