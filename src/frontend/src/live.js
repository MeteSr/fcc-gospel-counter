import { getStats } from './api.js';
import { animateNumber, setYear, fmt } from './common.js';

const POLL_MS = 2500;
const totalEl = document.getElementById('total');
const partEl = document.getElementById('participants');
const statusEl = document.getElementById('status');
const dot = document.getElementById('dot');
let last = null;

async function refresh() {
  try {
    const s = await getStats();
    setYear(s.year);
    if (last === null || s.total !== last.total) {
      animateNumber(totalEl, s.total);
      if (last !== null && s.total > last.total) {
        totalEl.classList.add('bump');
        setTimeout(() => totalEl.classList.remove('bump'), 1500);
      }
    }
    partEl.textContent =
      s.participants === 0 ? 'Be the first to add a goal'
      : `pledged by ${fmt(s.participants)} ${s.participants === 1 ? 'person' : 'people'}`;
    last = s;
    dot.classList.remove('off');
    statusEl.textContent = 'Live';
  } catch (e) {
    console.error(e);
    dot.classList.add('off');
    statusEl.textContent = 'Reconnecting…';
  }
}

// Poll while the page is visible; refresh immediately when it becomes visible again.
let timer;
function schedule() {
  clearTimeout(timer);
  if (document.visibilityState === 'visible') timer = setTimeout(async () => { await refresh(); schedule(); }, POLL_MS);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh().then(schedule); else clearTimeout(timer); });
refresh().then(schedule);

// The pledge modal asks for an immediate refresh after a successful submission.
window.addEventListener('pledge-added', () => refresh());
