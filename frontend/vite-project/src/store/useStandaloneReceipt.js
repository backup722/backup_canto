import { useEffect, useState } from "react";
import AXIOS_INSTANCE from "../api/axiosInstance";

export const standaloneEndpoint = "/api/video/standalone";

function receiptHint(key, value) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    return null;
  }
}

function importStorageKey(owner) {
  return owner && `canto:video-import:${owner}`;
}

export function rememberStandaloneReceipt(owner, id) {
  if (owner) receiptHint(importStorageKey(owner), id);
}

export function clearStandaloneReceipt(owner, id) {
  const key = importStorageKey(owner);
  if (key && receiptHint(key) === id) receiptHint(key, null);
}

export function useStandaloneReceipt(owner, onComplete) {
  const storageKey = importStorageKey(owner);
  const [receipt, setReceipt] = useState(() => storageKey ? receiptHint(storageKey) : null);
  const [notice, setNotice] = useState(null);

  function acceptReceipt(id) {
    receiptHint(storageKey, id);
    setReceipt(id);
  }

  useEffect(() => {
    if (!receipt || !storageKey) return;
    const controller = new AbortController();
    let timer;
    let delay = 1_000;
    async function poll() {
      let retryAt;
      try {
        const response = await AXIOS_INSTANCE({
          url: `${standaloneEndpoint}/imports/${encodeURIComponent(receipt)}`, method: "GET", timeout: 10_000, signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const { state, retryAt: deferred } = response.data.data;
        if (state === "completed" || state === "failed") {
          receiptHint(storageKey, null);
          setReceipt(null);
          if (state === "completed") {
            onComplete?.();
            setNotice({ message: "Video saved to your library." });
          } else {
            setNotice({ error: true, message: "Could not import this video. Check that it is public, then try again." });
          }
          return;
        }
        retryAt = deferred;
        setNotice({ message: deferred ? "Video import is waiting to retry." : "Video import is in progress." });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.response?.status === 404) {
          receiptHint(storageKey, null);
          setReceipt(null);
          setNotice({ error: true, message: "Import status is no longer available. Check your saved videos before trying again." });
          return;
        }
        setNotice({ message: "Could not check the import yet. Retrying…" });
      }
      delay = Math.min(15_000, delay * 2);
      const waiting = retryAt ? Math.min(60_000, Date.parse(retryAt) - Date.now()) : 0;
      timer = setTimeout(poll, Math.max(delay, waiting));
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [receipt, storageKey, onComplete]);

  return { receipt, notice, setNotice, acceptReceipt };
}
