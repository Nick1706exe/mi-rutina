const PRAISE_MESSAGES = [
  '¡Excelente! Una menos, vas con toda.',
  '¡Crack! Así se construye disciplina diaria.',
  '¡Bien hecho! Tu espacio ya se nota mejor.',
  '¡Listo! Seguimos avanzando con buen ritmo.',
  '¡Genial! Cada paso cuenta muchísimo.',
  '¡Super! Ya se siente la diferencia.',
  '¡Imparable! A por la siguiente tarea.',
  '¡Qué buena energía! Cumplida con evidencia.',
  '¡Brutal! Constancia que sí se nota.',
  '¡Hecho! Un logro más para tu día.',
];

let lastPraiseIndex = -1;
let audioCtx = null;

export function getRandomPraise() {
  let idx = Math.floor(Math.random() * PRAISE_MESSAGES.length);
  if (idx === lastPraiseIndex) {
    idx = (idx + 1) % PRAISE_MESSAGES.length;
  }
  lastPraiseIndex = idx;
  return PRAISE_MESSAGES[idx];
}

export function triggerHaptic(pattern = [25, 35, 45]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Algunos navegadores móviles bloquean vibrate silenciosamente
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playSuccessChime(enabled = true) {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // Do5 - Mi5 - Sol5
    notes.forEach((freq, i) => {
      playTone(ctx, freq, now + i * 0.075, 0.22, 'triangle', 0.14);
    });
  } catch {
    // Ignorar errores de audio por políticas de reproducción
  }
}

export function playGrandCelebrationSound(enabled = true) {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, i) => {
      playTone(ctx, freq, now + i * 0.085, 0.38, 'triangle', 0.16);
    });
  } catch {
    // Ignorar errores de audio
  }
}

function playTone(ctx, freq, startTime, duration, type, volume) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

/**
 * Motor ligero de confeti en Canvas sin dependencias externas (100% offline).
 */
export function launchConfetti(canvas, grand = false) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = [
    '#10B981',
    '#34D399',
    '#06B6D4',
    '#F59E0B',
    '#F43F5E',
    '#A855F7',
    '#FACC15',
  ];

  const count = grand ? 150 : 65;
  const particles = Array.from({ length: count }, (_, i) => {
    const fromLeft = i % 2 === 0;
    const originX = grand
      ? Math.random() * width
      : fromLeft
        ? width * 0.2
        : width * 0.8;
    const originY = grand ? -20 - Math.random() * 120 : height * 0.55;
    const angle = grand
      ? Math.PI / 2 + (Math.random() - 0.5) * 0.9
      : (fromLeft ? -0.9 : -2.24) + (Math.random() - 0.5) * 0.6;
    const speed = grand ? 4 + Math.random() * 7 : 7 + Math.random() * 8;

    return {
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 6 + Math.random() * 6,
      color: colors[i % colors.length],
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.25,
      alpha: 1,
      shape: i % 3 === 0 ? 'circle' : 'rect',
    };
  });

  if (canvas._confettiRaf) {
    cancelAnimationFrame(canvas._confettiRaf);
  }

  const start = performance.now();
  const maxDuration = grand ? 3600 : 2100;

  function frame(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, width, height);

    let alive = false;
    for (const p of particles) {
      p.vy += grand ? 0.14 : 0.28;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.rotation += p.vRot;

      if (elapsed > maxDuration * 0.65) {
        p.alpha = Math.max(0, p.alpha - 0.03);
      }

      if (p.alpha > 0.02 && p.y < height + 40) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        }
        ctx.restore();
      }
    }

    if (alive && elapsed < maxDuration) {
      canvas._confettiRaf = requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, width, height);
      canvas._confettiRaf = null;
    }
  }

  canvas._confettiRaf = requestAnimationFrame(frame);
}
