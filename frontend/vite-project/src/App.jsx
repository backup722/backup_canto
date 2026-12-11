import React from "react";
import { Outlet } from "react-router-dom";
import { Toaster } from "react-hot-toast";

function App() {
  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: "var(--surface-1)",
            color: "var(--text-1)",
            border: "1px solid var(--control-border)",
            fontSize: "14px",
            borderRadius: "6px",
            boxShadow: "none",
          },
        }}
      />
      <Outlet />
    </>
  );
}

export default App;