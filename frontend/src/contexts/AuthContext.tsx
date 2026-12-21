import { useRouter } from "next/router";
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, refreshAccessToken, setAccessToken, setAuthReady, setSessionExpiredHandler } from "@/lib/api";
import { Role, User } from "@/lib/types";

interface AuthState {
  user: User | null;
  /** true until the first silent refresh has finished */
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: Record<string, string>) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

interface AuthResponse {
  access_token: string;
  user: User;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // On page load the access token is gone (it was only in memory), but the
  // HttpOnly refresh cookie may still be valid: try to get a new token.
  useEffect(() => {
    (async () => {
      const token = await refreshAccessToken();
      if (token) {
        try {
          setUser(await api<User>("/auth/me"));
        } catch {
          setUser(null);
        }
      }
      setLoading(false);
      setAuthReady(); // let the waiting page requests go
    })();
  }, []);

  // When a refresh fails later (cookie expired), go back to the login page.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setAccessToken(null);
      setUser(null);
      router.replace("/login");
    });
  }, [router]);

  const accept = useCallback((data: AuthResponse) => {
    setAccessToken(data.access_token);
    setUser(data.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      accept(await api<AuthResponse>("/auth/login", { method: "POST", body: { email, password } }));
    },
    [accept],
  );

  const register = useCallback(
    async (data: Record<string, string>) => {
      accept(await api<AuthResponse>("/auth/register", { method: "POST", body: data }));
    },
    [accept],
  );

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setAccessToken(null);
      setUser(null);
      router.replace("/login");
    }
  }, [router]);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** Helper for role checks in pages. */
export const hasRole = (user: User | null, ...roles: Role[]) => !!user && roles.includes(user.role);
