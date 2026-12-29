import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, getToken, setToken } from '../services/api';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  dob: string;
  avatar_url: string;
  batting_hand: 'right' | 'left';
  bowling_arm: 'right' | 'left';
  bowling_style: string;
  playing_role: string;
  gender: string;
  location: string;
  require_team_approval: number;
  role?: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  guestMode: boolean;
  enterGuestMode: () => void;
  loginWithToken: (token: string, user: UserProfile) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  token: null,
  loading: true,
  guestMode: false,
  enterGuestMode: () => {},
  loginWithToken: async () => {},
  refreshUser: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestMode, setGuestMode] = useState(false);

  const refreshUser = async () => {
    try {
      const t = await getToken();
      if (!t) {
        setUser(null);
        setTokenState(null);
        return;
      }
      setTokenState(t);
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/me', { token: t });
      setUser(res.user);
    } catch {
      await setToken(null);
      setUser(null);
      setTokenState(null);
    }
  };

  useEffect(() => {
    refreshUser().finally(() => setLoading(false));
  }, []);

  const enterGuestMode = () => setGuestMode(true);

  const loginWithToken = async (newToken: string, newUser: UserProfile) => {
    await setToken(newToken);
    setTokenState(newToken);
    setUser(newUser);
    setGuestMode(false);
  };

  const logout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', idempotencyKey: false });
    } catch {
      // ignore offline logout
    }
    await setToken(null);
    setTokenState(null);
    setUser(null);
    setGuestMode(false);
  };

  return (
    <AuthContext.Provider
      value={{ user, token, loading, guestMode, enterGuestMode, loginWithToken, refreshUser, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
