export const fmt = (n) => n.toLocaleString();

export function setYear(year) {
  document.querySelectorAll('[data-year]').forEach((el) => (el.textContent = year));
}

// Smoothly count a number element from its current value up/down to `to`.
export function animateNumber(el, to, ms = 1200) {
  const from = Number(el.dataset.value ?? 0);
  el.dataset.value = to;
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = fmt(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(Math.round(from + (to - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
