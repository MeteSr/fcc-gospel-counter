import { submitPledge, getStats } from './api.js';
import { animateNumber, setYear, fmt } from './common.js';

const MAX_PARTNERS = 5;
const form = document.getElementById('pledge');
const nameInput = document.getElementById('name');
const goalInput = document.getElementById('goal');
const partnersEl = document.getElementById('partners');
const addBtn = document.getElementById('add-partner');
const submitBtn = document.getElementById('submit');
const msg = document.getElementById('msg');
const thanks = document.getElementById('thanks');
const tickerEl = document.getElementById('ticker-total');

function addPartnerRow(focus = false) {
  const n = partnersEl.children.length + 1;
  const row = document.createElement('div');
  row.className = 'partner-row';
  row.innerHTML = `<input type="text" maxlength="80" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other" aria-label="Partner ${n} name" placeholder="Partner's name" />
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

async function refreshTicker() {
  try {
    const s = await getStats();
    setYear(s.year);
    animateNumber(tickerEl, s.total);
    return s;
  } catch (e) {
    console.error(e);
  }
}

addBtn.addEventListener('click', () => addPartnerRow(true));
form.addEventListener('input', () => { msg.textContent = ''; msg.className = 'msg'; });

async function submit() {
  msg.textContent = '';
  msg.className = 'msg';

  const name = nameInput.value.trim();
  const partners = [...partnersEl.querySelectorAll('input')].map((i) => i.value.trim()).filter(Boolean);
  const goal = Number(goalInput.value);

  const fail = (text, el) => { msg.textContent = text; msg.className = 'msg err'; el?.focus(); };
  if (!name) return fail('Please enter your name.', nameInput);
  if (partners.length === 0) return fail('Please enter at least one accountability partner.', partnersEl.querySelector('input'));
  if (!Number.isInteger(goal) || goal < 1 || goal > 10000) return fail('Please enter a whole number between 1 and 10,000.', goalInput);

  submitBtn.disabled = true;
  submitBtn.textContent = 'Saving…';
  try {
    await submitPledge(name, partners, goal);
    const s = await refreshTicker();
    document.getElementById('thanks-goal').textContent = fmt(goal);
    document.getElementById('thanks-total').textContent = s ? fmt(s.total) : '—';
    form.hidden = true;
    thanks.hidden = false;
    thanks.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (err) {
    console.error(err);
    fail(err.message?.length < 120 ? err.message : 'Something went wrong. Please try again.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Add my goal';
  }
}

submitBtn.addEventListener('click', submit);
// Enter in any field submits, like a normal form.
form.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !submitBtn.disabled) {
    e.preventDefault();
    submit();
  }
});

document.getElementById('again').addEventListener('click', () => {
  nameInput.value = '';
  goalInput.value = '';
  partnersEl.innerHTML = '';
  addPartnerRow();
  thanks.hidden = true;
  form.hidden = false;
  nameInput.focus();
});

addPartnerRow();
refreshTicker();
setInterval(refreshTicker, 10000);
