import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { AuthBoundary } from "./auth/AuthBoundary";
import { PlaylistSession } from "./store/PlaylistSession";
import { ThemeProvider } from "./store/ThemeContext";
import router from "./routes/router";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ThemeProvider>
      <AuthBoundary>
        <PlaylistSession>
          <RouterProvider router={router} />
        </PlaylistSession>
      </AuthBoundary>
    </ThemeProvider>
  </React.StrictMode>,
);