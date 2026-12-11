import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../store/useAuth";
import Icon from "./Icon";
import SessionProblem from "./SessionProblem";

function RequireAuth() {
  const { user, hydrating, sessionError, isSignedIn } = useAuth();
  const location = useLocation();

  if (hydrating) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-canvas text-text-1">
        <p role="status" className="flex items-center gap-3"><Icon name="sync" />Loading your account…</p>
      </main>
    );
  }

  if (sessionError || (!user && isSignedIn)) {
    return <SessionProblem />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

export default RequireAuth;