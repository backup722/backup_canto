import ClerkAuthPage from "../pages/ClerkAuthPage";
import { createBrowserRouter, Navigate } from "react-router-dom";
import App from "../App";
import Layout from "../component/Layout";
import RequireAuth from "../component/RequireAuth";
import RedirectIfAuthed from "../component/RedirectIfAuthed";
import Home from "../pages/Home";
import Search from "../pages/Search";

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      {
        element: <RedirectIfAuthed />,
        children: [
          { index: true, lazy: async () => ({ Component: (await import("../pages/IntroPage")).default }) },
          { path: "login", element: <ClerkAuthPage /> },
          { path: "register", element: <ClerkAuthPage signUp /> },
          { path: "forgot-password", element: <Navigate to="/login" replace /> },
          { path: "reset-password", element: <Navigate to="/login" replace /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <Layout />,
            children: [
              { path: "home", element: <Home /> },
              { path: "library", element: <Home /> },
              { path: "home/playlists/:playlistId", lazy: async () => ({ Component: (await import("../pages/PlaylistPage")).default }) },
              { path: "import", lazy: async () => ({ Component: (await import("../pages/ImportPage")).default }) },
              { path: "saved-videos/:videoId?", lazy: async () => ({ Component: (await import("../pages/SavedVideos")).default }) },
              { path: "watch/:videoId", lazy: async () => ({ Component: (await import("../pages/WatchPage")).default }) },
              { path: "search", element: <Search /> },
            ],
          },
        ],
      },
    ],
  },
]);

export default router;