'use strict';
(() => {
  const voice = document.getElementById('oink');
  voice.volume = 0.42;
  let last = -Infinity;
  function play() {
    const now = performance.now();
    if (now - last < 950 || !voice.paused) return;
    last = now;
    // Hover may be blocked until a trusted click. Let that click retry.
    voice.play().catch(() => { if (last === now) last = -Infinity; });
  }
  for (const pig of document.querySelectorAll('svg.mascot')) {
    const nose = pig.querySelector('.snout');
    function greet() {
      if (nose.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        nose.getAnimations().forEach(a => a.cancel());
        nose.animate([
          { transform: 'scale(1)' },
          { transform: 'scale(1.86, 1.65) translateY(-.8px)', offset: 0.24 },
          { transform: 'scale(1.35, 1.5)', offset: 0.47 },
          { transform: 'scale(1.64, 1.47)', offset: 0.65 },
          { transform: 'scale(.94)', offset: 0.88 },
          { transform: 'scale(1)' }
        ], {duration: 670, easing: 'ease-out'});
      }
      play();
    }
    pig.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') greet(); });
    pig.addEventListener('click', e => { if (e.pointerType === 'touch') greet(); else play(); });
    pig.closest('a').addEventListener('click', e => { if (e.detail === 0) greet(); });
  }
})();
