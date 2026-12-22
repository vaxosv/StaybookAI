const interactiveSelector = 'button:not(:disabled), a[href], [role="tab"]:not([aria-disabled="true"])';

function spawnRipple(x: number, y: number, primary: boolean) {
  const ripple = document.createElement('span');
  ripple.className = primary ? 'staybook-tap-ripple primary' : 'staybook-tap-ripple';
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  document.body.appendChild(ripple);
  const cleanup = () => ripple.remove();
  ripple.addEventListener('animationend', cleanup, { once: true });
  window.setTimeout(cleanup, 400);
}

/**
 * Installs global mobile-style tap/click ripple feedback for buttons, tabs, and links.
 */
export function installTapFeedback() {
  if (typeof window === 'undefined') return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || reducedMotion.matches) return;
      const target = (event.target as Element | null)?.closest(interactiveSelector);
      if (!target) return;
      spawnRipple(event.clientX, event.clientY, target.classList.contains('primary'));
    },
    { passive: true },
  );
}
