/* Maintenance notice, shown every time the app is opened.
   To switch it off once maintenance is over, set MAINTENANCE to false. */
(() => {
  const MAINTENANCE = true;
  const marker = 'vtableMaintenanceNotice';

  function show() {
    // Wait for mobile startup routing before adding our Back-button entry.
    const splash = document.querySelector('.m-splash.on');
    if (splash && splash.getClientRects().length) {
      setTimeout(show, 250);
      return;
    }

    const dialog = document.createElement('dialog');
    dialog.className = 'class-notice';
    dialog.setAttribute('aria-labelledby', 'class-notice-title');
    dialog.setAttribute('aria-describedby', 'class-notice-copy');
    dialog.innerHTML = `
      <div class="class-notice-head">
        <span class="class-notice-kicker">Notice</span>
        <button class="class-notice-close" type="button" aria-label="Close announcement" autofocus>&times;</button>
      </div>
      <div class="class-notice-icon" aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
      </div>
      <h2 id="class-notice-title">VTable is under maintenance</h2>
      <p id="class-notice-copy">Some features might not be available right now. Please check back soon.</p>
      <button class="class-notice-done" type="button">Got it</button>`;
    document.body.appendChild(dialog);
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    let finished = false;
    history.pushState({ ...history.state, [marker]: true }, '', location.href);

    function dismiss(fromBack = false) {
      if (finished) return;
      finished = true;
      window.removeEventListener('popstate', onBack);
      dialog.close();
      dialog.remove();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      if (!fromBack && history.state?.[marker]) history.back();
    }
    function onBack() { dismiss(true); }
    dialog.querySelector('.class-notice-close').addEventListener('click', () => dismiss());
    dialog.querySelector('.class-notice-done').addEventListener('click', () => dismiss());
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const first = dialog.querySelector('.class-notice-close');
      const last = dialog.querySelector('.class-notice-done');
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    });
    // Native dialog makes the page inert and traps keyboard focus. Only a tap
    // outside the card dismisses it; tapping its text or padding does not.
    let startedOutside = false;
    function outside(event) {
      const rect = dialog.getBoundingClientRect();
      return event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom;
    }
    dialog.addEventListener('pointerdown', event => { startedOutside = outside(event); });
    dialog.addEventListener('click', event => { if (startedOutside && outside(event)) dismiss(); });
    window.addEventListener('popstate', onBack);
    document.body.style.overflow = 'hidden';
    dialog.showModal();
  }
  // The developer preview of the new design has no pop-ups; it shows this as
  // one line on Today instead (see api/_devui/v2.js).
  window.VTABLE_NOTICE = MAINTENANCE ? 'Some features might not be available right now.' : '';
  if (MAINTENANCE && !document.documentElement.classList.contains('v2-boot')) show();
})();
