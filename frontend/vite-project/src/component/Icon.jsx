const paths = {
  open_in_new: <><path d="M14 4h6v6m0-6-9 9M11 5H5v14h14v-6" /></>,
  arrow_back: <path d="M19 12H5m0 0 6-6m-6 6 6 6" />,
  play_circle: <><circle cx="12" cy="12" r="9" /><path d="m10 8 6 4-6 4Z" /></>,
  library_books: <><path d="M4 4h4v16H4zM10 4h4v16h-4zM17 4l4 1-3 15-4-1z" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
  search_off: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5M8 8l5 5m0-5-5 5" /></>,
  playlist_play: <><path d="M4 5h16M4 10h10M4 15h7m5-2 5 3-5 3Z" /></>,
  playlist_add: <><path d="M4 5h16M4 10h12M4 15h7m6-2v8m-4-4h8" /></>,
  light_mode: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>,
  dark_mode: <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />,
  logout: <><path d="M9 4H4v16h5m5-13 5 5-5 5M9 12h11" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  check_circle: <><circle cx="12" cy="12" r="9" /><path d="m7 12 3 3 7-7" /></>,
  circle: <circle cx="12" cy="12" r="8" />,
  edit_note: <><path d="M13 4H5v16h14v-8M14 9l6-6 2 2-6 6-3 1Z" /></>,
  sticky_note_2: <><path d="M4 3h16v12l-5 6H4zM14 21v-7h6M8 8h8M8 12h3" /></>,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  sync: <><path d="M20 8a8 8 0 0 0-14-3L3 8m0-5v5h5M4 16a8 8 0 0 0 14 3l3-3m0 5v-5h-5" /></>,
  delete: <><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" /></>,
  video_library: <><path d="M4 7h16v14H4zM7 3h10m-7 8 6 3-6 3Z" /></>,
  videocam: <><rect x="3" y="5" width="13" height="14" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
  lock_reset: <><path d="M6 10V7a6 6 0 0 1 12 0v3M4 10h16v11H4zM12 14v3" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 6 9 7 9-7" /></>,
  timer_off: <><circle cx="12" cy="13" r="8" /><path d="M9 2h6m-3 3v8l4 2M3 3l18 18" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10h.01" /></>,
  error: <><path d="m12 3 10 18H2Z" /><path d="M12 9v5m0 3h.01" /></>,
};

export default function Icon({ name, className = "", ...props }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={`icon ${className}`} {...props}>{paths[name] || paths.info}</svg>;
}
