// Huddle: the copy button of the install prompt (Issue #567). Plain browser JavaScript, no dependency.
// The prompt is text in the page: without this script the button stays hidden and a person selects the text.

function legacyCopy(doc, text) {
  const area = doc.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '-9999px';
  doc.body.append(area);
  area.select();
  let done = false;
  try { done = doc.execCommand('copy'); } catch { done = false; }
  area.remove();
  return done;
}

export function setupCopy(doc, win) {
  for (const button of doc.querySelectorAll('[data-copy]')) {
    const box = button.closest('.terminal');
    const code = box && box.querySelector('pre code');
    const status = box && box.querySelector('[data-status]');
    if (!code || !status) continue;
    const label = button.textContent;
    let timer;
    button.hidden = false;
    button.addEventListener('click', async () => {
      let ok = false;
      try {
        await win.navigator.clipboard.writeText(code.textContent);
        ok = true;
      } catch {
        ok = legacyCopy(doc, code.textContent);
        if (button.focus) button.focus(); // the text area took the focus
      }
      const said = ok ? 'Copied' : 'Could not copy';
      status.textContent = '';
      // Set the live region on the next frame so a second click is announced again.
      win.requestAnimationFrame(() => {
        button.textContent = said;
        status.textContent = said;
      });
      win.clearTimeout(timer);
      timer = win.setTimeout(() => { button.textContent = label; }, 2200);
    });
  }
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') setupCopy(document, window);
