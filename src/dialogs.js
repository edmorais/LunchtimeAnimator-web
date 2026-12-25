// The windows that ask something. Native <dialog>s: Esc and a phone's back
// gesture close them, and count as "no".
const $ = (id) => document.getElementById(id);

// Resolves to true only for the button that says so.
export function ask({ title, text, yes, no }) {
  const d = $('ask');
  if (d.open) return Promise.resolve(false);
  $('h-ask').textContent = title; $('askText').textContent = text; $('askYes').textContent = yes; $('askNo').textContent = no;
  d.returnValue = '';
  d.showModal();
  return new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue === 'yes'), { once: true }));
}

// The take is open in another window. The only way on is to take it over.
const STEAL = 'lunchtime-animator:take-over';
export function elsewhere() {
  const d = $('elsewhere');
  let going = false;
  for (const x of document.querySelectorAll('dialog[open]')) x.close();
  d.addEventListener('close', () => { if (!going) d.showModal(); });
  $('takeOver').addEventListener('click', () => { going = true; sessionStorage.setItem(STEAL, '1'); location.reload(); });
  d.showModal();
}
export function takingOver() { const y = sessionStorage.getItem(STEAL); sessionStorage.removeItem(STEAL); return !!y; }
