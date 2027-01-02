'use strict';
(() => {
  const voice = document.getElementById('oink');
  voice.volume = 0.42;
  let context, output, clip;
  // Decode once, without starting an audio device or waiting for user input.
  async function prepare() {
    if (!voice.src?.startsWith('data:audio/mpeg;base64,')) return;
    const bytes = Uint8Array.from(atob(voice.src.split(',')[1]), c => c.charCodeAt(0));
    const decoder = new OfflineAudioContext(1, 1, 44100);
    clip = await decoder.decodeAudioData(bytes.buffer);
  }
  // Warm up the output on a gesture, but never queue a sound for a later unlock.
  function unlock() {
    if (!clip || context?.state === 'running') return;
    try {
      if (!context) {
        context = new AudioContext({latencyHint: 'interactive'});
        output = context.createGain();
        output.gain.value = voice.volume;
        output.connect(context.destination);
      }
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch { /* The preloaded audio element still works without Web Audio. */ }
  }
  if (typeof AudioContext === 'function' && typeof OfflineAudioContext === 'function') {
    prepare().catch(() => {});
    for (const event of ['pointerdown', 'touchend', 'keydown']) {
      document.addEventListener(event, unlock, {capture: true, passive: true});
    }
  }
  let last = -Infinity;
  function cancelPending() {
    voice.pause();
    voice.currentTime = 0;
    last = -Infinity;
  }
  function play() {
    const now = performance.now();
    if (now - last < 950 || !voice.paused) return;
    last = now;
    if (clip && context?.state === 'running') {
      const source = context.createBufferSource();
      source.buffer = clip;
      source.connect(output);
      source.start();
      return;
    }
    // On first hover or an older browser, cancel a stalled play request.
    // A blocked hover must not prevent a subsequent click from retrying.
    const timeout = setTimeout(() => {
      if (last === now) cancelPending();
    }, 180);
    voice.play().catch(() => {
      if (last === now) last = -Infinity;
    }).finally(() => clearTimeout(timeout));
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
