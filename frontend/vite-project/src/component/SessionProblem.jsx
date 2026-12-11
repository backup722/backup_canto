import { useAuth } from '../store/useAuth';

export default function SessionProblem() {
  const { sessionError, error, retrySession, logout, loading } = useAuth();
  return <main className="min-h-screen flex flex-col items-center justify-center gap-4 bg-canvas text-text-1 p-6">
    <h1 className="text-xl font-semibold">Verify your account</h1>
    <p role="alert" className="max-w-lg">{sessionError || error || 'Your local account is not verified yet. Retry verification or sign out.'}</p>
    <button disabled={loading} onClick={retrySession}>Retry verification</button>
    <button disabled={loading} onClick={() => { void logout().catch(() => {}); }}>{loading ? 'Signing out…' : 'Sign out / choose another account'}</button>
  </main>;
}
