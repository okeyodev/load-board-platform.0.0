const DB_NAME = "loadboard-driver-offline";
const STORE_NAME = "actions";
let openPromise = null;
let flushing = false;

function openQueue() {
  if (openPromise) return openPromise;
  if (!("indexedDB" in window))
    return Promise.reject(
      new Error("This browser does not support secure offline storage."),
    );
  openPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME))
        request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        request.error || new Error("Offline storage could not be opened."),
      );
  });
  return openPromise;
}

function withStore(mode, callback) {
  return openQueue().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode);
        const store = transaction.objectStore(STORE_NAME);
        let result;
        try {
          result = callback(store);
        } catch (error) {
          reject(error);
          return;
        }
        transaction.oncomplete = () => resolve(result?.result ?? result);
        transaction.onerror = () =>
          reject(
            transaction.error || new Error("Offline storage request failed."),
          );
        transaction.onabort = () =>
          reject(
            transaction.error ||
              new Error("Offline storage transaction was cancelled."),
          );
      }),
  );
}

export async function saveQueuedAction({ id, type, jobId, formData }) {
  const entries = [...formData.entries()];
  await withStore("readwrite", (store) =>
    store.put({
      id,
      type,
      jobId,
      entries,
      createdAt: new Date().toISOString(),
      state: "pending",
    }),
  );
  window.dispatchEvent(new CustomEvent("driver:queue-changed"));
  if (navigator.serviceWorker) {
    navigator.serviceWorker.ready
      .then((registration) => registration.sync?.register("driver-actions"))
      .catch((error) =>
        console.warn(
          "[LoadBoard] Background sync registration unavailable; queued actions will retry when the app is online.",
          error,
        ),
      );
  }
}

export async function listQueuedActions() {
  return withStore("readonly", (store) => store.getAll());
}

export async function removeQueuedAction(id) {
  await withStore("readwrite", (store) => store.delete(id));
  window.dispatchEvent(new CustomEvent("driver:queue-changed"));
}

export async function retryQueuedAction(id) {
  await withStore("readwrite", (store) => {
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result)
        store.put({
          ...request.result,
          state: "pending",
          error: "",
          updatedAt: new Date().toISOString(),
        });
    };
    return request;
  });
  window.dispatchEvent(new CustomEvent("driver:queue-changed"));
}

export async function markQueuedActionBlocked(id, message) {
  await withStore("readwrite", (store) => {
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result)
        store.put({
          ...request.result,
          state: "blocked",
          error: message,
          updatedAt: new Date().toISOString(),
        });
    };
    return request;
  });
  window.dispatchEvent(new CustomEvent("driver:queue-changed"));
}

function toFormData(entries) {
  const formData = new FormData();
  for (const [key, value] of entries) formData.append(key, value);
  return formData;
}

export async function flushDriverQueue(submit) {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    const actions = await listQueuedActions();
    for (const action of actions) {
      if (action.state === "blocked") continue;
      try {
        const result = await submit(action, toFormData(action.entries));
        if (
          action.type === "pod" &&
          !(result?.podValidated === true && result?.status === "delivered")
        ) {
          await markQueuedActionBlocked(
            action.id,
            "The server did not confirm POD validation. Shipment completion was not applied.",
          );
          window.dispatchEvent(
            new CustomEvent("driver:queue-blocked", {
              detail: { jobId: action.jobId },
            }),
          );
          continue;
        }
        await removeQueuedAction(action.id);
        window.dispatchEvent(
          new CustomEvent("driver:queue-synced", {
            detail: {
              jobId: action.jobId,
              type: action.type,
              simulated: result?.simulated === true,
            },
          }),
        );
      } catch (error) {
        if (!navigator.onLine || error?.status === 0 || error?.status >= 500)
          break;
        await markQueuedActionBlocked(
          action.id,
          error?.message || "The server rejected this queued action.",
        );
        window.dispatchEvent(
          new CustomEvent("driver:queue-blocked", {
            detail: { jobId: action.jobId, message: error?.message },
          }),
        );
      }
    }
  } finally {
    flushing = false;
  }
}
