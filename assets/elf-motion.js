(() => {
  'use strict';

  const auraPalettes = [
    ['#f8b7cf', '#d3b8f1', '#b6daf4'],
    ['#ffd1b7', '#f9b9dc', '#d6c3f8'],
    ['#cadcf8', '#bce8dc', '#f6c6e5'],
    ['#f9d4a7', '#f5b9ce', '#bcebdc'],
    ['#d4c0f6', '#bdd8fa', '#f8cfdb'],
    ['#f9bec7', '#fce1ab', '#d9baed']
  ];
  const cheers = [
    '你最棒！',
    '你很棒！',
    'You are amazing!',
    '哇，怎麼那麼厲害！',
    '完成了，太好了！',
    '辛苦了，你做到了！'
  ];
  const faces = [
    '(˶ᵔ ᵕ ᵔ˶)',
    '(๑>◡<๑)',
    '(ﾉ◕ヮ◕)ﾉ*:・ﾟ✧',
    'ヽ(´▽｀)/',
    '(♡ >ω< ♡)',
    '( ˶ˊᵕˋ)੭♡',
    '(⁎⁍̴̛ᴗ⁍̴̛⁎)'
  ];
  const wandReactions = new Map();
  const tickleMotion = [
    { transform: 'none' },
    { transform: 'translate(-4px, 2px) rotate(-7deg) scale(1.04, .94)', offset: .18 },
    { transform: 'translate(4px, -4px) rotate(7deg) scale(.98, 1.04)', offset: .36 },
    { transform: 'translate(-3px, 1px) rotate(-5deg)', offset: .55 },
    { transform: 'translate(2px, -2px) rotate(3deg)', offset: .74 },
    { transform: 'none' }
  ];

  function dodgeMotion(mascot, wandX) {
    const bounds = mascot.getBoundingClientRect();
    const direction = wandX < bounds.left + bounds.width / 2 ? 1 : -1;
    const distance = Math.min(28, bounds.width * .22) * direction;
    return [
      { transform: 'none' },
      { transform: 'scale(1.08, .9)', offset: .11 },
      { transform: `translate(${distance}px, -10px) rotate(${direction * 13}deg)`, offset: .34 },
      { transform: `translate(${distance * .78}px, -4px) rotate(${direction * 6}deg)`, offset: .63 },
      { transform: 'none' }
    ];
  }

  function stopWandReaction(mascot) {
    const animation = wandReactions.get(mascot);
    if (!animation) return;
    wandReactions.delete(mascot);
    animation.cancel();
    delete mascot.dataset.wandEyes;
  }

  function reactToWand(mascot, wandX) {
    if (mascot.classList.contains('is-celebrating') || wandReactions.has(mascot)) return;
    const dodges = Math.random() < .38;
    if (Math.random() < .78) mascot.dataset.wandEyes = dodges ? 'startled' : 'happy';
    const figure = mascot.querySelector('.elf-float');
    const animation = figure.animate(dodges ? dodgeMotion(mascot, wandX) : tickleMotion, {
      duration: dodges ? 680 : 460,
      easing: 'ease-in-out'
    });
    wandReactions.set(mascot, animation);
    function reset() {
      if (wandReactions.get(mascot) !== animation) return;
      wandReactions.delete(mascot);
      delete mascot.dataset.wandEyes;
    }
    animation.finished.then(reset, reset);
  }

  function addWandTrail(surface) {
    const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const lights = new Set();
    let lastPoint;
    let touchedMascot;
    let sequence = 0;

    function remove(light) {
      lights.delete(light);
      light.remove();
    }

    function sparkle(x, y) {
      sequence += 1;
      const light = document.createElement('span');
      const glint = sequence % 4 === 0;
      light.className = glint ? 'wand-light is-glint' : 'wand-light';
      light.setAttribute('aria-hidden', 'true');
      light.style.left = x + 'px';
      light.style.top = y + 'px';
      light.style.setProperty('--wand-size', (glint ? 11 : 4 + sequence % 3) + 'px');
      light.style.setProperty('--wand-sway', (sequence % 2 ? 4 : -4) + 'px');
      light.addEventListener('animationend', () => remove(light), { once: true });
      light.addEventListener('animationcancel', () => remove(light), { once: true });
      if (lights.size >= 64) remove(lights.values().next().value);
      lights.add(light);
      surface.append(light);
    }

    surface.addEventListener('pointermove', event => {
      if (!motion.matches || event.pointerType !== 'mouse' ||
          event.target.closest('input:not([type=radio],[type=checkbox]), textarea, [contenteditable]')) {
        lastPoint = undefined;
        touchedMascot = undefined;
        return;
      }
      const { clientX: x, clientY: y, timeStamp: time } = event;
      const shape = event.target.closest('.elf-shape, .elf-satellite, .elf-face');
      const mascot = shape?.closest('.elf-art');
      if (mascot && mascot !== touchedMascot) reactToWand(mascot, x);
      touchedMascot = mascot;
      if (!lastPoint || time - lastPoint.time > 160) {
        sparkle(x, y);
      } else {
        const dx = x - lastPoint.x;
        const dy = y - lastPoint.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 10) return;
        const count = Math.min(4, Math.floor(distance / 10));
        for (let index = 1; index <= count; index += 1) {
          sparkle(lastPoint.x + dx * index / count, lastPoint.y + dy * index / count);
        }
      }
      lastPoint = { x, y, time };
    }, { passive: true });

    surface.addEventListener('pointerleave', () => {
      lastPoint = undefined;
      touchedMascot = undefined;
    });
    motion.addEventListener('change', () => {
      lastPoint = undefined;
      touchedMascot = undefined;
      if (!motion.matches) {
        lights.forEach(remove);
        for (const mascot of wandReactions.keys()) stopWandReaction(mascot);
      }
    });
  }

  function connectCelebration(stage, mascot) {
    const cheer = document.createElement('p');
    cheer.className = 'elf-cheer';
    cheer.setAttribute('role', 'status');
    mascot.after(cheer);
    const effects = document.createElement('div');
    effects.className = 'elf-celebration-effects';
    effects.setAttribute('aria-hidden', 'true');
    effects.innerHTML = `
      <span class="elf-aura"></span>
      <i class="elf-celebration-spark" style="--x:5%;--y:0px;--size:15px;--delay:80ms;--inward:19px"></i>
      <i class="elf-celebration-spark is-dot is-rose" style="--x:22%;--y:-8px;--size:7px;--delay:240ms;--inward:8px"></i>
      <i class="elf-celebration-spark is-mint" style="--x:72%;--y:-10px;--size:12px;--delay:330ms;--inward:-7px"></i>
      <i class="elf-celebration-spark is-violet" style="--x:calc(100% + 11px);--y:50px;--size:18px;--delay:180ms;--inward:-25px"></i>
      <i class="elf-celebration-spark is-dot is-mint" style="--x:calc(100% + 13px);--y:123px;--size:7px;--delay:390ms;--inward:-20px"></i>
      <i class="elf-celebration-spark is-rose" style="--x:-10px;--y:115px;--size:14px;--delay:310ms;--inward:22px"></i>
      <i class="elf-celebration-spark is-dot" style="--x:-12px;--y:165px;--size:6px;--delay:500ms;--inward:18px"></i>
      <i class="elf-celebration-spark is-violet" style="--x:-10px;--y:255px;--size:13px;--delay:470ms;--inward:21px"></i>
      <i class="elf-celebration-spark" style="--x:calc(100% + 12px);--y:250px;--size:14px;--delay:570ms;--inward:-24px"></i>
      <i class="elf-celebration-spark is-dot is-rose" style="--x:calc(100% + 10px);--y:310px;--size:7px;--delay:700ms;--inward:-19px"></i>
      <i class="elf-celebration-spark is-mint" style="--x:-10px;--y:365px;--size:12px;--delay:650ms;--inward:21px"></i>
      <i class="elf-celebration-spark is-dot is-mint" style="--x:calc(100% + 11px);--y:390px;--size:6px;--delay:840ms;--inward:-18px"></i>
    `;
    stage.prepend(effects);
    const aura = effects.querySelector('.elf-aura');
    let previousPalette;
    let previousCheer;
    let revision = 0;

    const dancer = mascot.querySelector('.elf-float');
    dancer.addEventListener('animationend', event => {
      if (event.animationName === 'elf-celebration-dance') mascot.classList.remove('is-celebrating');
    });

    function stop() {
      revision += 1;
      stage.classList.remove('is-celebrating');
      mascot.classList.remove('is-celebrating');
      cheer.textContent = '';
    }

    function play() {
      stop();
      stopWandReaction(mascot);
      const palettes = auraPalettes.filter(palette => palette !== previousPalette);
      const palette = palettes[Math.floor(Math.random() * palettes.length)];
      palette.forEach((color, index) => aura.style.setProperty('--aura-color-' + (index + 1), color));
      previousPalette = palette;
      stage.getBoundingClientRect();
      stage.classList.add('is-celebrating');
      mascot.classList.add('is-celebrating');

      const currentRevision = revision;
      const bloom = aura.getAnimations()[0];
      function revealCheer() {
        if (currentRevision !== revision) return;
        const choices = cheers.filter(message => message !== previousCheer);
        previousCheer = choices[Math.floor(Math.random() * choices.length)];
        const face = document.createElement('span');
        face.className = 'elf-cheer-face';
        face.setAttribute('aria-hidden', 'true');
        face.textContent = faces[Math.floor(Math.random() * faces.length)];
        cheer.lang = previousCheer === 'You are amazing!' ? 'en' : 'zh-Hant';
        cheer.append(previousCheer, ' ', face);
      }
      if (bloom) bloom.finished.then(revealCheer, revealCheer);
      else revealCheer();
    }

    return { play, stop };
  }

  window.ElfMotion = { addWandTrail, connectCelebration };
})();
