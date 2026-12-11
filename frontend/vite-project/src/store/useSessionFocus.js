import { createContext, useCallback, useMemo, useState } from "react";

export const FocusModeContext = createContext(null);
export const StudyTimerTargetContext = createContext(null);

export function useSessionFocus(owner) {
  const [session, setSession] = useState(() => ({ owner, enabled: false }));
  if (session.owner !== owner) setSession({ owner, enabled: false });

  const enabled = Boolean(owner && session.owner === owner && session.enabled);
  const toggle = useCallback(() => {
    if (owner) setSession(current => ({ owner, enabled: current.owner !== owner || !current.enabled }));
  }, [owner]);

  return useMemo(() => ({ enabled, toggle }), [enabled, toggle]);
}
