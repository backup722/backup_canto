import { SignIn, SignUp } from '@clerk/react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../store/useAuth';
import SessionProblem from '../component/SessionProblem';

export default function ClerkAuthPage({ signUp = false }) {
  const { hydrating, user, isSignedIn } = useAuth();
  if (hydrating) return <p role="status">Loading your account…</p>;
  if (user) return <Navigate to="/home" replace />;
  if (isSignedIn) return <SessionProblem />;
  return <main className="min-h-screen flex flex-col items-center justify-center gap-4 bg-canvas p-6">
    <Link to="/" className="control text-brand">Canto home</Link>
    <h1 className="section-title">{signUp ? "Create your Canto account" : "Sign in to Canto"}</h1>
    {signUp && <p role="note" className="max-w-sm text-sm text-center">Use a verified email address for a new account. Existing accounts are never linked automatically by email. If access is not available after sign-up, ask your administrator to review your account.</p>}
    {signUp ? <SignUp routing="hash" signInUrl="/login" /> : <SignIn routing="hash" signUpUrl="/register" />}
    {!signUp && <p className="max-w-sm text-base text-center">Use the sign-in method linked to your account. Existing notes and progress stay with your verified local account.</p>}
    <Link className="control text-brand underline" to={signUp ? "/login" : "/register"}>{signUp ? "Already have an account? Sign in" : "New to Canto? Create an account"}</Link>
  </main>;
}
