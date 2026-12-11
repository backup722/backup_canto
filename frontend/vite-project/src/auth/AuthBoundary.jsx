import { ClerkProvider } from '@clerk/react';
import { ClerkAuthProvider } from '../store/ClerkAuthProvider';
import { clerkPublishableKey, configurationError } from './config';

export function AuthBoundary({ children }) {
  const problem = configurationError();
  if (problem) return <main className="min-h-screen flex items-center justify-center p-6"><p role="alert">{problem}</p></main>;
  return <ClerkProvider publishableKey={clerkPublishableKey} signInUrl="/login" signUpUrl="/register" signInFallbackRedirectUrl="/home" signUpFallbackRedirectUrl="/home">
    <ClerkAuthProvider>{children}</ClerkAuthProvider>
  </ClerkProvider>;
}
