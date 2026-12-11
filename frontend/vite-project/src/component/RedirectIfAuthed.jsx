import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../store/useAuth";

function RedirectIfAuthed() {
  const { user, hydrating, sessionError } = useAuth();

  if (hydrating) return <p role="status">Loading your account…</p>;

  if (user && !sessionError) {
    return <Navigate to="/home" replace />;
  }

  return <Outlet />;
}

export default RedirectIfAuthed;