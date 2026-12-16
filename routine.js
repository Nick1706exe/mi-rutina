export const TIMEZONE = 'America/Bogota';

export const INITIAL_TASKS = [
  { id: 'task-1', title: 'Ordenar el cuarto', photoHint: '' },
  { id: 'task-2', title: 'Lavar la loza', photoHint: '' },
  { id: 'task-3', title: 'Alistar la cocina', photoHint: '' },
  { id: 'task-4', title: 'Ordenar el apartamento', photoHint: '' },
  { id: 'task-5', title: 'Barrer', photoHint: '' },
  { id: 'task-6', title: 'Trapear', photoHint: '' },
  {
    id: 'task-7',
    title: 'Bañarme',
    photoHint: 'Toma o sube una foto del baño o la toalla',
  },
];

const COMEBACK_MESSAGES = [
  {
    title: '¡Qué bueno tenerte de vuelta!',
    body: 'Los días tranquilos también hacen parte del camino. Retoma a tu ritmo, empezando por una sola tarea.',
  },
  {
    title: 'Hoy es un nuevo comienzo',
    body: 'No pasa nada si ayer no se pudo. Lo importante es volver a intentarlo hoy, paso a paso.',
  },
  {
    title: 'Paso a paso se vuelve al ritmo',
    body: 'Tu rutina sigue aquí para ayudarte, sin presiones ni culpas. Cuando quieras, arrancamos con la primera.',
  },
];

/**
 * Devuelve la fecha YYYY-MM-DD en zona horaria America/Bogota.
 */
export function getBogotaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Devuelve hora, minuto y segundo actuales en America/Bogota.
 */
export function getBogotaTimeParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Milisegundos restantes hasta la próxima medianoche en America/Bogota.
 */
export function getMsUntilBogotaMidnight(date = new Date()) {
  const { hour, minute, second } = getBogotaTimeParts(date);
  const msToday =
    ((hour * 60 + minute) * 60 + second) * 1000 + date.getMilliseconds();
  const totalDayMs = 24 * 60 * 60 * 1000;
  return Math.max(1000, totalDayMs - msToday + 250);
}

/**
 * Suma días a una clave YYYY-MM-DD usando aritmética UTC pura.
 */
export function addDaysToDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + deltaDays);
  const next = new Date(utc);
  const yyyy = next.getUTCFullYear();
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(next.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Diferencia entera en días entre dos claves YYYY-MM-DD.
 */
export function diffDateKeys(fromKey, toKey) {
  const [y1, m1, d1] = fromKey.split('-').map(Number);
  const [y2, m2, d2] = toKey.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (24 * 60 * 60 * 1000));
}

/**
 * Obtiene la indicación de foto para una tarea.
 */
export function getTaskPhotoPrompt(task) {
  if (!task) return 'Toma o sube una foto de lo realizado';
  if (task.photoHint && task.photoHint.trim().length > 0) {
    return task.photoHint.trim();
  }
  const normalized = task.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (normalized.includes('banar')) {
    return 'Toma o sube una foto del baño o la toalla';
  }
  return 'Toma o sube una foto de lo realizado para marcarla cumplida';
}

/**
 * Calcula el estado ordenado de las tareas (done, current, locked).
 */
export function deriveOrderedTasks(tasks, completions = {}) {
  let foundCurrent = false;
  let currentTask = null;
  let completedCount = 0;

  const items = tasks.map((task, index) => {
    const completion = completions[task.id] || null;
    let status = 'locked';
    if (completion) {
      status = 'done';
      completedCount += 1;
    } else if (!foundCurrent) {
      status = 'current';
      foundCurrent = true;
      currentTask = { ...task, index };
    }
    return {
      ...task,
      index,
      status,
      completion,
      photoPrompt: getTaskPhotoPrompt(task),
    };
  });

  const totalCount = tasks.length;
  const allCompleted = totalCount > 0 && completedCount === totalCount;
  const progressPercent =
    totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  return {
    items,
    currentTask,
    completedCount,
    totalCount,
    allCompleted,
    progressPercent,
  };
}

/**
 * Evalúa si cambió el día en America/Bogota y aplica el reinicio diario.
 * No conserva fotos anteriores; solo actualiza historial si faltaba registrarlo.
 */
export function applyDailyRollover(
  dailyState,
  tasks,
  historyMap,
  now = new Date()
) {
  const todayKey = getBogotaDateKey(now);

  if (!dailyState || !dailyState.activeDate) {
    return {
      didReset: false,
      nextDailyState: {
        activeDate: todayKey,
        completions: {},
      },
      archivedRecord: null,
    };
  }

  if (dailyState.activeDate === todayKey) {
    return {
      didReset: false,
      nextDailyState: dailyState,
      archivedRecord: null,
    };
  }

  const prevDate = dailyState.activeDate;
  const prevCompletions = dailyState.completions || {};
  const completedCount = tasks.reduce(
    (acc, t) => acc + (prevCompletions[t.id] ? 1 : 0),
    0
  );
  const totalCount = tasks.length;
  const allCompleted = totalCount > 0 && completedCount === totalCount;

  const existingRecord = historyMap.get(prevDate);
  const archivedRecord =
    existingRecord && existingRecord.allCompleted
      ? null
      : {
          date: prevDate,
          completedCount,
          totalCount,
          allCompleted,
          updatedAt: now.toISOString(),
        };

  return {
    didReset: true,
    nextDailyState: {
      activeDate: todayKey,
      completions: {},
    },
    archivedRecord,
  };
}

/**
 * Calcula racha actual, mejor racha y días totales completados
 * usando únicamente registros sin fotos del historial.
 */
export function calculateStreaks(historyRecords, todayKey = getBogotaDateKey()) {
  const completedSet = new Set(
    historyRecords.filter((r) => r && r.allCompleted).map((r) => r.date)
  );

  const totalCompletedDays = completedSet.size;
  if (totalCompletedDays === 0) {
    return {
      currentStreak: 0,
      bestStreak: 0,
      totalCompletedDays: 0,
      completedToday: false,
    };
  }

  const completedToday = completedSet.has(todayKey);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  let currentStreak = 0;
  let cursor = completedToday
    ? todayKey
    : completedSet.has(yesterdayKey)
      ? yesterdayKey
      : null;

  while (cursor && completedSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }

  const sortedDates = Array.from(completedSet).sort();
  let bestStreak = 0;
  let run = 0;
  let prev = null;

  for (const d of sortedDates) {
    if (prev && diffDateKeys(prev, d) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) {
      bestStreak = run;
    }
    prev = d;
  }

  return {
    currentStreak,
    bestStreak,
    totalCompletedDays,
    completedToday,
  };
}

/**
 * Determina si se debe mostrar la invitación amable a retomar cuando falló un día.
 */
export function getComebackPrompt(
  historyRecords,
  meta = {},
  todayKey = getBogotaDateKey(),
  completedToday = false
) {
  if (completedToday) return null;
  if (meta.lastDismissedComebackDate === todayKey) return null;

  const priorRecords = historyRecords.filter((r) => r && r.date < todayKey);
  if (priorRecords.length === 0) return null;

  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const yesterdayRecord = priorRecords.find((r) => r.date === yesterdayKey);
  const missedYesterday = !yesterdayRecord || !yesterdayRecord.allCompleted;

  if (!missedYesterday) return null;

  const daySeed = Number(todayKey.replaceAll('-', '')) || 0;
  return COMEBACK_MESSAGES[daySeed % COMEBACK_MESSAGES.length];
}

/**
 * Reordena un arreglo de tareas moviendo un índice hacia arriba o abajo.
 */
export function moveTaskInArray(tasks, fromIndex, toIndex) {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= tasks.length ||
    toIndex >= tasks.length ||
    fromIndex === toIndex
  ) {
    return tasks;
  }
  const copy = tasks.slice();
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}
