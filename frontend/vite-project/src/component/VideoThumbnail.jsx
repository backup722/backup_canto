import { useState } from "react";

function ThumbnailImage({ src, videoId, onLoad, onError, ...props }) {
  const [index, setIndex] = useState(0);
  let id = videoId;
  if (!id) {
    try {
      const url = new URL(src);
      if (["i.ytimg.com", "img.youtube.com"].includes(url.hostname)) id = url.pathname.match(/\/vi(?:_webp)?\/([^/]+)\//)?.[1];
    } catch { }
  }
  const sources = [...new Set([...(id ? [`https://i.ytimg.com/vi/${encodeURIComponent(id)}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`] : []), src].filter(Boolean))];
  const advance = () => setIndex((current) => Math.min(current + 1, sources.length - 1));
  return <img {...props} src={sources[index]} decoding="async"
    onLoad={(event) => { if (event.currentTarget.naturalWidth > 0 && event.currentTarget.naturalWidth <= 120) advance(); onLoad?.(event); }}
    onError={(event) => { advance(); onError?.(event); }} />;
}

export default function VideoThumbnail(props) {
  return <ThumbnailImage key={`${props.videoId || ""}:${props.src || ""}`} {...props} />;
}
