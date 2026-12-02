import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";
import type { CRMUser } from "../types/api";

type AuthState = {
  user: CRMUser | null;
  loading: boolean;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CRMUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const expireSession = () => setUser(null);
    window.addEventListener("travelcrm:unauthenticated", expireSession);
    api.me().then((me) => {
      if (active) setUser(me);
    }).catch(() => {
      if (active) setUser(null);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      window.removeEventListener("travelcrm:unauthenticated", expireSession);
    };
  }, []);

  const value = useMemo<AuthState>(() => ({
    user,
    loading,
    signIn: async (username, password) => {
      await api.login(username, password);
      setUser(await api.me());
    },
    signOut: async () => {
      try { await api.logout(); } finally { setUser(null); }
    },
  }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
