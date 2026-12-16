
import {
  bootstrapAppData,
  getHistoryRecords,
  saveDailyState,
  saveHistoryRecord,
  saveTasks,
  setMetaValue,
} from './db.js';
import {
  getRandomPraise,
  launchConfetti,
  playGrandCelebrationSound,
  playSuccessChime,
  triggerHaptic,
} from './feedback.js';
import { compressTaskPhoto } from './media.js';
import {
  TIMEZONE,
  applyDailyRollover,
  calculateStreaks,
  deriveOrderedTasks,
  getBogotaDateKey,
  getComebackPrompt,
  getMsUntilBogotaMidnight,
  moveTaskInArray,
} from './routine.js';

const appState = {
  isReady: false,
  rolloverPromise: null,
  tasks: [],
  dailyState: { activeDate: '', completions: {} },
  historyRecords: [],
  meta: {},
  soundEnabled: true,
  isProcessingPhoto: false,
  editingTaskId: null,
  deletingTaskId: null,
  deferredInstallPrompt: null,
  midnightTimerId: null,
  toastTimerId: null,
};

const el = {
  confettiCanvas: document.getElementById('confetti-canvas'),
  bogotaDateLabel: document.getElementById('bogota-date-label'),
  installBtn: document.getElementById('install-btn'),
  streakBtn: document.getElementById('streak-btn'),
  headerStreakCount: document.getElementById('header-streak-count'),
  soundToggleBtn: document.getElementById('sound-toggle-btn'),
  historyBtn: document.getElementById('history-btn'),
  progressText: document.getElementById('progress-text'),
  progressPercent: document.getElementById('progress-percent'),
  progressBarRole: document.getElementById('progress-bar-role'),
  progressFill: document.getElementById('progress-fill'),
  resetCountdownLabel: document.getElementById('reset-countdown-label'),
  comebackBanner: document.getElementById('comeback-banner'),
  comebackTitle: document.getElementById('comeback-title'),
  comebackBody: document.getElementById('comeback-body'),
  comebackDismissBtn: document.getElementById('comeback-dismiss-btn'),
  heroSection: document.getElementById('hero-section'),
  addTaskBtn: document.getElementById('add-task-btn'),
  taskList: document.getElementById('task-list'),
  cameraInput: document.getElementById('camera-input'),
  galleryInput: document.getElementById('gallery-input'),
  praiseToast: document.getElementById('praise-toast'),
  praiseToastText: document.getElementById('praise-toast-text'),
  taskModal: document.getElementById('task-modal'),
  taskModalTitle: document.getElementById('task-modal-title'),
  taskModalClose: document.getElementById('task-modal-close'),
  taskForm: document.getElementById('task-form'),
  taskTitleInput: document.getElementById('task-title-input'),
  taskHintInput: document.getElementById('task-hint-input'),
  taskCancelBtn: document.getElementById('task-cancel-btn'),
  deleteModal: document.getElementById('delete-modal'),
  deleteModalClose: document.getElementById('delete-modal-close'),
  deleteModalMessage: document.getElementById('delete-modal-message'),
  deleteCancelBtn: document.getElementById('delete-cancel-btn'),
  deleteConfirmBtn: document.getElementById('delete-confirm-btn'),
  photoModal: document.getElementById('photo-modal'),
  photoModalTitle: document.getElementById('photo-modal-title'),
  photoModalTime: document.getElementById('photo-modal-time'),
  photoModalClose: document.getElementById('photo-modal-close'),
  photoModalImg: document.getElementById('photo-modal-img'),
  historyModal: document.getElementById('history-modal'),
  historyModalClose: document.getElementById('history-modal-close'),
  statCurrentStreak: document.getElementById('stat-current-streak'),
  statBestStreak: document.getElementById('stat-best-streak'),
  statTotalDays: document.getElementById('stat-total-days'),
  historyList: document.getElementById('history-list'),
  celebrationOverlay: document.getElementById('celebration-overlay'),
  celebrationSubtitle: document.getElementById('celebration-subtitle'),
  celebrationStreakText: document.getElementById('celebration-streak-text'),
  celebrationCloseBtn: document.getElementById('celebration-close-btn'),
};

function formatBogotaDisplayDate(date = new Date()) {
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}

function formatHistoryDate(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(utcDate);
}

function formatCompletionTime(isoString) {
  if (!isoString) return '';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(isoString));
}

function formatCountdownText(ms) {
  const totalMin = Math.max(1, Math.ceil(ms / 60000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) {
    return `Se reinicia a medianoche (Bogotá) · en ${hours} h ${mins} min`;
  }
  return `Se reinicia a medianoche (Bogotá) · en ${mins} min`;
}

function createEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function syncTodayHistory() {
  const derived = deriveOrderedTasks(
    appState.tasks,
    appState.dailyState.completions
  );
  const todayKey = appState.dailyState.activeDate || getBogotaDateKey();

  const record = {
    date: todayKey,
    completedCount: derived.completedCount,
    totalCount: derived.totalCount,
    allCompleted: derived.allCompleted,
    updatedAt: new Date().toISOString(),
  };

  await saveHistoryRecord(record);
  appState.historyRecords = await getHistoryRecords();
}

async function checkMidnightRollover() {
  if (!appState.isReady) return;
  if (appState.rolloverPromise) return appState.rolloverPromise;

  appState.rolloverPromise = (async () => {
    const now = new Date();
    const historyMap = new Map(appState.historyRecords.map((r) => [r.date, r]));
    const rollover = applyDailyRollover(
      appState.dailyState,
      appState.tasks,
      historyMap,
      now
    );

    if (rollover.archivedRecord) {
      await saveHistoryRecord(rollover.archivedRecord);
    }
    if (
      rollover.didReset ||
      rollover.nextDailyState.activeDate !== appState.dailyState.activeDate
    ) {
      appState.dailyState = rollover.nextDailyState;
      await saveDailyState(appState.dailyState);
      appState.historyRecords = await getHistoryRecords();
      render();
      showToast('Nuevo día en Bogotá: tus tareas están listas.');
    } else {
      el.bogotaDateLabel.textContent = formatBogotaDisplayDate(now);
      el.resetCountdownLabel.textContent = formatCountdownText(
        getMsUntilBogotaMidnight(now)
      );
    }

    scheduleNextMidnightCheck();
  })();

  try {
    await appState.rolloverPromise;
  } finally {
    appState.rolloverPromise = null;
  }
}

function scheduleNextMidnightCheck() {
  if (appState.midnightTimerId) {
    clearTimeout(appState.midnightTimerId);
  }
  const waitMs = getMsUntilBogotaMidnight(new Date());
  appState.midnightTimerId = setTimeout(() => {
    checkMidnightRollover().catch(console.error);
  }, waitMs);
}

function showToast(message) {
  el.praiseToastText.textContent = message;
  el.praiseToast.classList.remove('hidden');
  if (appState.toastTimerId) {
    clearTimeout(appState.toastTimerId);
  }
  appState.toastTimerId = setTimeout(() => {
    el.praiseToast.classList.add('hidden');
  }, 3200);
}

function render() {
  const now = new Date();
  const todayKey = appState.dailyState.activeDate || getBogotaDateKey(now);
  const derived = deriveOrderedTasks(
    appState.tasks,
    appState.dailyState.completions
  );
  const streaks = calculateStreaks(appState.historyRecords, todayKey);

  // Header
  el.bogotaDateLabel.textContent = formatBogotaDisplayDate(now);
  el.headerStreakCount.textContent = String(streaks.currentStreak);
  el.soundToggleBtn.textContent = appState.soundEnabled ? '🔊' : '🔇';
  el.soundToggleBtn.setAttribute(
    'aria-label',
    appState.soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'
  );

  // Progress
  el.progressText.textContent = `${derived.completedCount} de ${derived.totalCount} ${
    derived.totalCount === 1 ? 'tarea' : 'tareas'
  }`;
  el.progressPercent.textContent = `${derived.progressPercent}%`;
  el.progressFill.style.width = `${derived.progressPercent}%`;
  el.progressBarRole.setAttribute('aria-valuenow', String(derived.progressPercent));
  el.resetCountdownLabel.textContent = formatCountdownText(
    getMsUntilBogotaMidnight(now)
  );

  // Comeback banner
  const comeback = getComebackPrompt(
    appState.historyRecords,
    appState.meta,
    todayKey,
    derived.allCompleted
  );
  if (comeback) {
    el.comebackTitle.textContent = comeback.title;
    el.comebackBody.textContent = comeback.body;
    el.comebackBanner.classList.remove('hidden');
  } else {
    el.comebackBanner.classList.add('hidden');
  }

  renderHero(derived, streaks);
  renderTaskList(derived);
}

function renderHero(derived, streaks) {
  el.heroSection.replaceChildren();
  el.heroSection.classList.remove('hero-done');

  if (derived.totalCount === 0) {
    el.heroSection.classList.add('hero-done');
    const title = createEl('h2', 'hero-task-title', 'Aún no tienes tareas');
    const hint = createEl(
      'p',
      'hero-photo-hint',
      'Agrega tu primera tarea con "+ Nueva tarea" para empezar tu rutina.'
    );
    const btn = createEl('button', 'btn-photo-primary', '+ Agregar primera tarea');
    btn.type = 'button';
    btn.addEventListener('click', () => openTaskModal(null));
    el.heroSection.append(title, hint, btn);
    return;
  }

  if (derived.allCompleted) {
    el.heroSection.classList.add('hero-done');
    const badge = createEl('div', 'hero-badge', '✨ Rutina de hoy completada');
    const title = createEl('h2', 'hero-task-title', '¡Todo en orden por hoy!');
    const hint = createEl(
      'p',
      'hero-photo-hint',
      `Racha actual: ${streaks.currentStreak} ${
        streaks.currentStreak === 1 ? 'día' : 'días'
      }. Mañana a medianoche (Bogotá) tus tareas vuelven a empezar.`
    );
    const btn = createEl('button', 'btn-photo-secondary', '🏆 Ver celebración');
    btn.type = 'button';
    btn.addEventListener('click', () => openCelebration(streaks.currentStreak));
    el.heroSection.append(badge, title, hint, btn);
    return;
  }

  const current = derived.items.find((item) => item.status === 'current');
  if (!current) return;

  const badge = createEl(
    'div',
    'hero-badge',
    `Tarea actual · Paso ${current.index + 1} de ${derived.totalCount}`
  );
  const title = createEl('h2', 'hero-task-title', current.title);
  const hint = createEl('p', 'hero-photo-hint', `📷 ${current.photoPrompt}`);

  const actions = createEl('div', 'hero-actions');

  const cameraBtn = createEl(
    'button',
    'btn-photo-primary',
    appState.isProcessingPhoto ? 'Optimizando foto...' : '📷 Tomar foto'
  );
  cameraBtn.type = 'button';
  cameraBtn.disabled = appState.isProcessingPhoto;
  cameraBtn.addEventListener('click', () => {
    el.cameraInput.value = '';
    el.cameraInput.click();
  });

  const galleryBtn = createEl(
    'button',
    'btn-photo-secondary',
    '🖼️ Subir foto de galería'
  );
  galleryBtn.type = 'button';
  galleryBtn.disabled = appState.isProcessingPhoto;
  galleryBtn.addEventListener('click', () => {
    el.galleryInput.value = '';
    el.galleryInput.click();
  });

  actions.append(cameraBtn, galleryBtn);
  el.heroSection.append(badge, title, hint, actions);
}

function renderTaskList(derived) {
  el.taskList.replaceChildren();

  if (derived.items.length === 0) {
    const empty = createEl(
      'li',
      'empty-state',
      'No hay tareas en tu lista. Toca "+ Nueva tarea" para crear una.'
    );
    el.taskList.appendChild(empty);
    return;
  }

  derived.items.forEach((item, index) => {
    const li = createEl('li', `task-item is-${item.status}`);

    const mainRow = createEl('div', 'task-main-row');

    const statusBadge = createEl(
      'div',
      'task-status-badge',
      item.status === 'done'
        ? '✓'
        : item.status === 'current'
          ? String(index + 1)
          : '🔒'
    );
    statusBadge.setAttribute('aria-hidden', 'true');

    const info = createEl('div', 'task-info');
    const title = createEl('h3', 'task-title', item.title);

    let metaText = '';
    if (item.status === 'done') {
      metaText = `Cumplida · ${formatCompletionTime(item.completion?.completedAt)}`;
    } else if (item.status === 'current') {
      metaText = 'En curso · Toma o sube la foto arriba';
    } else {
      metaText = 'Bloqueada · Completa la tarea anterior';
    }
    const meta = createEl('p', 'task-meta', metaText);
    info.append(title, meta);

    mainRow.append(statusBadge, info);

    if (item.status === 'done' && item.completion?.thumbDataUrl) {
      const thumbBtn = createEl('button', 'task-thumb-btn');
      thumbBtn.type = 'button';
      thumbBtn.setAttribute('aria-label', `Ver foto de ${item.title}`);
      const img = createEl('img', 'task-thumb-img');
      img.src = item.completion.thumbDataUrl;
      img.alt = `Foto de ${item.title}`;
      thumbBtn.appendChild(img);
      thumbBtn.addEventListener('click', () => openPhotoModal(item));
      mainRow.appendChild(thumbBtn);
    }

    const controls = createEl('div', 'task-controls');

    const upBtn = createEl('button', 'task-ctrl-btn', '↑');
    upBtn.type = 'button';
    upBtn.disabled = index === 0;
    upBtn.setAttribute('aria-label', `Subir ${item.title}`);
    upBtn.addEventListener('click', () => handleMoveTask(index, index - 1));

    const downBtn = createEl('button', 'task-ctrl-btn', '↓');
    downBtn.type = 'button';
    downBtn.disabled = index === derived.items.length - 1;
    downBtn.setAttribute('aria-label', `Bajar ${item.title}`);
    downBtn.addEventListener('click', () => handleMoveTask(index, index + 1));

    const editBtn = createEl('button', 'task-ctrl-btn', '✏️ Editar');
    editBtn.type = 'button';
    editBtn.addEventListener('click', () => openTaskModal(item));

    const deleteBtn = createEl('button', 'task-ctrl-btn danger', '🗑️');
    deleteBtn.type = 'button';
    deleteBtn.setAttribute('aria-label', `Eliminar ${item.title}`);
    deleteBtn.addEventListener('click', () => openDeleteModal(item));

    controls.append(upBtn, downBtn, editBtn, deleteBtn);
    li.append(mainRow, controls);
    el.taskList.appendChild(li);
  });
}

async function handlePhotoSelected(file) {
  if (!file || appState.isProcessingPhoto) return;

  const derived = deriveOrderedTasks(
    appState.tasks,
    appState.dailyState.completions
  );
  const current = derived.currentTask;
  if (!current) return;

  appState.isProcessingPhoto = true;
  renderHero(derived, calculateStreaks(appState.historyRecords));

  try {
    const compressed = await compressTaskPhoto(file);
    appState.dailyState.completions[current.id] = compressed;
    await saveDailyState(appState.dailyState);
    await syncTodayHistory();

    const updatedDerived = deriveOrderedTasks(
      appState.tasks,
      appState.dailyState.completions
    );
    const streaks = calculateStreaks(
      appState.historyRecords,
      appState.dailyState.activeDate
    );

    render();

    if (updatedDerived.allCompleted) {
      triggerHaptic([35, 50, 75]);
      playGrandCelebrationSound(appState.soundEnabled);
      launchConfetti(el.confettiCanvas, true);
      openCelebration(streaks.currentStreak);
    } else {
      triggerHaptic([25, 35, 45]);
      playSuccessChime(appState.soundEnabled);
      launchConfetti(el.confettiCanvas, false);
      showToast(getRandomPraise());
    }
  } catch (err) {
    showToast(err?.message || 'No se pudo procesar la foto. Intenta de nuevo.');
  } finally {
    appState.isProcessingPhoto = false;
    render();
  }
}

async function handleMoveTask(fromIndex, toIndex) {
  const reordered = moveTaskInArray(appState.tasks, fromIndex, toIndex);
  if (reordered === appState.tasks) return;
  appState.tasks = await saveTasks(reordered);
  render();
}

function openTaskModal(task) {
  appState.editingTaskId = task ? task.id : null;
  el.taskModalTitle.textContent = task ? 'Editar tarea' : 'Nueva tarea';
  el.taskTitleInput.value = task ? task.title : '';
  el.taskHintInput.value = task ? task.photoHint || '' : '';
  el.taskModal.classList.remove('hidden');
  setTimeout(() => el.taskTitleInput.focus(), 60);
}

function closeTaskModal() {
  appState.editingTaskId = null;
  el.taskModal.classList.add('hidden');
}

async function handleTaskFormSubmit(event) {
  event.preventDefault();
  const title = el.taskTitleInput.value.trim();
  const photoHint = el.taskHintInput.value.trim();
  if (!title) return;

  if (appState.editingTaskId) {
    const updated = appState.tasks.map((t) =>
      t.id === appState.editingTaskId ? { ...t, title, photoHint } : t
    );
    appState.tasks = await saveTasks(updated);
    showToast('Tarea actualizada');
  } else {
    const newId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `task-${crypto.randomUUID()}`
        : `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const updated = [...appState.tasks, { id: newId, title, photoHint }];
    appState.tasks = await saveTasks(updated);
    showToast('Nueva tarea agregada');
  }

  await syncTodayHistory();
  closeTaskModal();
  render();
}

function openDeleteModal(task) {
  appState.deletingTaskId = task.id;
  el.deleteModalMessage.textContent = `¿Seguro que quieres eliminar "${task.title}" de tu rutina? Tu historial anterior se conservará.`;
  el.deleteModal.classList.remove('hidden');
}

function closeDeleteModal() {
  appState.deletingTaskId = null;
  el.deleteModal.classList.add('hidden');
}

async function confirmDeleteTask() {
  if (!appState.deletingTaskId) return;
  const targetId = appState.deletingTaskId;

  const remaining = appState.tasks.filter((t) => t.id !== targetId);
  appState.tasks = await saveTasks(remaining);

  if (appState.dailyState.completions[targetId]) {
    delete appState.dailyState.completions[targetId];
    await saveDailyState(appState.dailyState);
  }

  await syncTodayHistory();
  closeDeleteModal();
  render();
  showToast('Tarea eliminada');
}

function openPhotoModal(taskItem) {
  el.photoModalTitle.textContent = taskItem.title;
  el.photoModalTime.textContent = `Completada a las ${formatCompletionTime(
    taskItem.completion?.completedAt
  )}`;
  el.photoModalImg.src =
    taskItem.completion?.photoDataUrl || taskItem.completion?.thumbDataUrl || '';
  el.photoModal.classList.remove('hidden');
}

function closePhotoModal() {
  el.photoModal.classList.add('hidden');
  el.photoModalImg.removeAttribute('src');
}

function openHistoryModal() {
  const todayKey = appState.dailyState.activeDate || getBogotaDateKey();
  const streaks = calculateStreaks(appState.historyRecords, todayKey);

  el.statCurrentStreak.textContent = String(streaks.currentStreak);
  el.statBestStreak.textContent = String(streaks.bestStreak);
  el.statTotalDays.textContent = String(streaks.totalCompletedDays);

  el.historyList.replaceChildren();
  const recent = appState.historyRecords.slice(0, 14);

  if (recent.length === 0) {
    el.historyList.appendChild(
      createEl(
        'p',
        'modal-subtitle',
        'Aquí aparecerá tu historial conforme avances cada día.'
      )
    );
  } else {
    recent.forEach((rec) => {
      const row = createEl('div', 'history-row');
      const left = createEl(
        'span',
        '',
        `${formatHistoryDate(rec.date)} (${rec.completedCount}/${rec.totalCount})`
      );
      const badge = createEl(
        'span',
        `history-badge ${rec.allCompleted ? 'complete' : 'partial'}`,
        rec.allCompleted ? '✓ Completo' : 'Parcial'
      );
      row.append(left, badge);
      el.historyList.appendChild(row);
    });
  }

  el.historyModal.classList.remove('hidden');
}

function closeHistoryModal() {
  el.historyModal.classList.add('hidden');
}

function openCelebration(currentStreak) {
  el.celebrationSubtitle.textContent =
    'Cada tarea tiene su evidencia y tu espacio quedó al día. ¡Descansa y disfruta!';
  el.celebrationStreakText.textContent = `Racha actual: ${currentStreak} ${
    currentStreak === 1 ? 'día' : 'días'
  }`;
  el.celebrationOverlay.classList.remove('hidden');
}

function closeCelebration() {
  el.celebrationOverlay.classList.add('hidden');
}

function setupModalBackdropDismiss(backdrop, closeFn) {
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) closeFn();
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
        console.warn('No se pudo registrar el Service Worker:', err);
      });
    });
  }
}

function bindEvents() {
  el.cameraInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handlePhotoSelected(file);
  });

  el.galleryInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handlePhotoSelected(file);
  });

  el.addTaskBtn.addEventListener('click', () => openTaskModal(null));
  el.taskForm.addEventListener('submit', handleTaskFormSubmit);
  el.taskModalClose.addEventListener('click', closeTaskModal);
  el.taskCancelBtn.addEventListener('click', closeTaskModal);
  setupModalBackdropDismiss(el.taskModal, closeTaskModal);

  el.deleteModalClose.addEventListener('click', closeDeleteModal);
  el.deleteCancelBtn.addEventListener('click', closeDeleteModal);
  el.deleteConfirmBtn.addEventListener('click', confirmDeleteTask);
  setupModalBackdropDismiss(el.deleteModal, closeDeleteModal);

  el.photoModalClose.addEventListener('click', closePhotoModal);
  setupModalBackdropDismiss(el.photoModal, closePhotoModal);

  el.historyBtn.addEventListener('click', openHistoryModal);
  el.streakBtn.addEventListener('click', openHistoryModal);
  el.historyModalClose.addEventListener('click', closeHistoryModal);
  setupModalBackdropDismiss(el.historyModal, closeHistoryModal);

  el.celebrationCloseBtn.addEventListener('click', closeCelebration);

  el.soundToggleBtn.addEventListener('click', async () => {
    appState.soundEnabled = !appState.soundEnabled;
    appState.meta.soundEnabled = appState.soundEnabled;
    await setMetaValue('soundEnabled', appState.soundEnabled);
    render();
  });

  el.comebackDismissBtn.addEventListener('click', async () => {
    const todayKey = appState.dailyState.activeDate || getBogotaDateKey();
    appState.meta.lastDismissedComebackDate = todayKey;
    await setMetaValue('lastDismissedComebackDate', todayKey);
    el.comebackBanner.classList.add('hidden');
  });

  // Instalación PWA
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    appState.deferredInstallPrompt = event;
    el.installBtn.classList.remove('hidden');
  });

  el.installBtn.addEventListener('click', async () => {
    if (!appState.deferredInstallPrompt) return;
    appState.deferredInstallPrompt.prompt();
    const result = await appState.deferredInstallPrompt.userChoice;
    if (result?.outcome === 'accepted') {
      el.installBtn.classList.add('hidden');
    }
    appState.deferredInstallPrompt = null;
  });

  window.addEventListener('appinstalled', () => {
    appState.deferredInstallPrompt = null;
    el.installBtn.classList.add('hidden');
    showToast('¡Mi Rutina instalada en tu dispositivo!');
  });
}

function bindLifecycleEvents() {
  // Verificación al volver a la app desde segundo plano o cambiar pestaña
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkMidnightRollover().catch(console.error);
    }
  });
  window.addEventListener('focus', () => {
    checkMidnightRollover().catch(console.error);
  });
  window.addEventListener('pageshow', () => {
    checkMidnightRollover().catch(console.error);
  });
}

async function init() {
  registerServiceWorker();
  bindEvents();

  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }

  const data = await bootstrapAppData(new Date());
  appState.tasks = data.tasks;
  appState.dailyState = data.dailyState;
  appState.historyRecords = data.historyRecords;
  appState.meta = data.meta;
  appState.soundEnabled = data.meta.soundEnabled !== false;
  appState.isReady = true;

  await syncTodayHistory();
  render();
  bindLifecycleEvents();
  scheduleNextMidnightCheck();
}

init().catch((err) => {
  console.error('Error al iniciar Mi Rutina:', err);
});
