import {
  INITIAL_TASKS,
  applyDailyRollover,
  getBogotaDateKey,
} from './routine.js';

const DB_NAME = 'MiRutinaDB';
const DB_VERSION = 1;

const STORES = {
  TASKS: 'tasks',
  DAILY_STATE: 'dailyState',
  HISTORY: 'history',
  META: 'meta',
};

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains(STORES.TASKS)) {
        db.createObjectStore(STORES.TASKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.DAILY_STATE)) {
        db.createObjectStore(STORES.DAILY_STATE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.HISTORY)) {
        db.createObjectStore(STORES.HISTORY, { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains(STORES.META)) {
        db.createObjectStore(STORES.META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('No se pudo abrir IndexedDB'));
  });

  return dbPromise;
}

function requestToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transacción abortada'));
  });
}

export async function getTasks() {
  const db = await openDatabase();
  const tx = db.transaction(STORES.TASKS, 'readonly');
  const all = await requestToPromise(tx.objectStore(STORES.TASKS).getAll());
  return all.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export async function saveTasks(tasks) {
  const db = await openDatabase();
  const tx = db.transaction(STORES.TASKS, 'readwrite');
  const store = tx.objectStore(STORES.TASKS);
  store.clear();
  tasks.forEach((task, index) => {
    store.put({
      id: task.id,
      title: task.title,
      photoHint: task.photoHint || '',
      order: index,
    });
  });
  await txDone(tx);
  return tasks.map((task, index) => ({
    id: task.id,
    title: task.title,
    photoHint: task.photoHint || '',
    order: index,
  }));
}

export async function getDailyState() {
  const db = await openDatabase();
  const tx = db.transaction(STORES.DAILY_STATE, 'readonly');
  const state = await requestToPromise(
    tx.objectStore(STORES.DAILY_STATE).get('current')
  );
  return state || null;
}

export async function saveDailyState(dailyState) {
  const db = await openDatabase();
  const tx = db.transaction(STORES.DAILY_STATE, 'readwrite');
  tx.objectStore(STORES.DAILY_STATE).put({
    id: 'current',
    activeDate: dailyState.activeDate,
    completions: dailyState.completions || {},
  });
  await txDone(tx);
}

export async function getHistoryRecords() {
  const db = await openDatabase();
  const tx = db.transaction(STORES.HISTORY, 'readonly');
  const all = await requestToPromise(tx.objectStore(STORES.HISTORY).getAll());
  return all.sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveHistoryRecord(record) {
  const db = await openDatabase();
  const tx = db.transaction(STORES.HISTORY, 'readwrite');
  // Solo guarda resumen de cumplimiento (sin fotos)
  tx.objectStore(STORES.HISTORY).put({
    date: record.date,
    completedCount: record.completedCount,
    totalCount: record.totalCount,
    allCompleted: Boolean(record.allCompleted),
    updatedAt: record.updatedAt || new Date().toISOString(),
  });
  await txDone(tx);
}

export async function getMetaMap() {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readonly');
  const all = await requestToPromise(tx.objectStore(STORES.META).getAll());
  const map = {};
  for (const item of all) {
    map[item.key] = item.value;
  }
  return map;
}

export async function setMetaValue(key, value) {
  const db = await openDatabase();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ key, value });
  await txDone(tx);
}

/**
 * Inicializa la base de datos con las 7 tareas predeterminadas la primera vez
 * y verifica si ya pasó la medianoche en America/Bogota.
 */
export async function bootstrapAppData(now = new Date()) {
  let tasks = await getTasks();
  const meta = await getMetaMap();

  if (tasks.length === 0 && !meta.initialized) {
    tasks = await saveTasks(INITIAL_TASKS);
    await setMetaValue('initialized', true);
  }

  let dailyState = await getDailyState();
  const historyRecords = await getHistoryRecords();
  const historyMap = new Map(historyRecords.map((r) => [r.date, r]));

  if (!dailyState) {
    dailyState = {
      activeDate: getBogotaDateKey(now),
      completions: {},
    };
    await saveDailyState(dailyState);
  } else {
    const rollover = applyDailyRollover(dailyState, tasks, historyMap, now);
    if (rollover.archivedRecord) {
      await saveHistoryRecord(rollover.archivedRecord);
      historyMap.set(rollover.archivedRecord.date, rollover.archivedRecord);
    }
    if (rollover.didReset || rollover.nextDailyState.activeDate !== dailyState.activeDate) {
      dailyState = rollover.nextDailyState;
      await saveDailyState(dailyState);
    }
  }

  return {
    tasks,
    dailyState,
    historyRecords: Array.from(historyMap.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    ),
    meta,
  };
}
