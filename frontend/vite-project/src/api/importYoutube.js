import request from "./axiosInstance";
import { rememberStandaloneReceipt, clearStandaloneReceipt, standaloneEndpoint } from "../store/useStandaloneReceipt";
import { importIssue } from "../utils/youtubeImport";

function waitForPoll(signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, 1500);
    function abort() { clearTimeout(timer); reject(signal.reason); }
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

export async function importYoutube(item, previous, { owner, signal, epoch, onPhase, beginPlaylistImport }) {
  const post = (url, data, timeout = 20_000) => request({ url, data, method: "POST", timeout, signal, requestSessionEpoch: epoch });
  const urlFor = id => encodeURIComponent(id);
  let receipt = previous?.receipt;
  let playlistSaved = previous?.playlistSaved ?? false;
  try {
    if (item.kind === "playlist") {
      if (!playlistSaved && !receipt) {
        onPhase("Saving playlist…");
        const { data } = await post("/api/playlists/fetchPlaylistInfo", { playlistUrl: item.id });
        if (data?.data?.youtubePlaylistId !== item.id) throw new Error("Playlist save wasn’t confirmed");
        playlistSaved = true;
      }
      if (beginPlaylistImport) {
        onPhase("Queuing playlist…");
        receipt = await beginPlaylistImport(item.id, owner, { signal, timeout: 10000, requestSessionEpoch: epoch });
        return { state: "pending", retry: true, receipt, playlistSaved, playlistJob: true, message: "Importing…" };
      }
      onPhase("Fetching playlist videos…");
      const { data } = await post(`/api/video/playlist/${urlFor(item.id)}/sync`, undefined, 95_000);
      const videos = data?.data?.videosList;
      if (!Array.isArray(videos)) throw new Error("Playlist sync wasn’t confirmed");
      return { state: "done", playlistSaved, warning: videos.length === 0, message: videos.length ? "Imported" : "Playlist saved. No accessible videos were returned." };
    }

    if (!receipt) {
      onPhase("Saving video…");
      let result;
      try { result = await post(standaloneEndpoint, { videoUrl: item.id, async: true }); }
      catch (error) {
        if (error.response?.status !== 503 || error.response?.data?.message !== "Video import is temporarily unavailable") throw error;
        result = await post(standaloneEndpoint, { videoUrl: item.id });
      }
      if (result.status !== 202) {
        if (result.data?.data?.youtubeVideoId !== item.id) throw new Error("Video save wasn’t confirmed");
        return { state: "done", message: "Imported" };
      }
      receipt = result.data?.data?.receiptId;
      if (typeof receipt !== "string" || !receipt) throw new Error("Import receipt wasn’t returned");
      rememberStandaloneReceipt(owner, receipt);
    }

    onPhase("Video import accepted…");
    for (let attempt = 0; attempt < 30; attempt++) {
      const { data } = await request({ url: `${standaloneEndpoint}/imports/${urlFor(receipt)}`,
        method: "GET", timeout: 10_000, signal, requestSessionEpoch: epoch });
      const state = data?.data?.state;
      if (state === "completed" || state === "failed") {
        clearStandaloneReceipt(owner, receipt);
        return state === "completed" ? { state: "done", message: "Imported" }
          : { state: "failed", retry: true, message: "The worker couldn’t import this video." };
      }
      if (data?.data?.retryAt) break;
      if (!["queued", "running", "retrying"].includes(state)) throw new Error("Unexpected video import status");
      await waitForPoll(signal);
    }
    return { state: "pending", retry: true, receipt, message: "Still waiting. Check status here or in Saved videos." };
  } catch (error) {
    if (signal.aborted || error?.code === "ERR_CANCELED") throw error;
    if (item.kind === "video" && receipt && error.response?.status === 404) {
      clearStandaloneReceipt(owner, receipt);
      return { state: "unavailable", retry: false, message: "Import status expired. Check Saved videos before submitting again." };
    }
    return { ...importIssue(error), receipt, playlistSaved };
  }
}
