import { useCallback, useEffect, useRef, useState } from "react";
import request from "../api/axiosInstance";
import { standaloneEndpoint } from "./useStandaloneReceipt";

export function useSavedVideos(owner) {
  const [result, setResult] = useState(null);
  const [reload, setReload] = useState(0);
  const revision = useRef(0);
  const refresh = useCallback(() => setReload(value => value + 1), []);
  const updateVideo = useCallback((id, fields) => {
    revision.current++;
    setResult(current => current?.owner === owner && current.videos
      ? { ...current, videos: current.videos.map(video => video.youtubeVideoId === id ? { ...video, ...fields } : video) } : current);
  }, [owner]);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    const started = revision.current;
    request({ url: standaloneEndpoint, method: "GET", timeout: 10000, signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      const list = response.data?.data?.videosList;
      if (!Array.isArray(list)) throw new Error("Invalid saved videos response");
      if (started !== revision.current) return refresh();
      setResult({ owner, videos: list, loadFailed: false });
    }).catch(() => {
      if (!controller.signal.aborted) setResult(current => ({ owner, videos: current?.owner === owner ? current.videos : null, loadFailed: true }));
    });
    return () => controller.abort();
  }, [owner, refresh, reload]);

  return { videos: result?.owner === owner ? result?.videos ?? null : null, loadFailed: Boolean(result?.owner === owner && result?.loadFailed), refresh, updateVideo };
}
