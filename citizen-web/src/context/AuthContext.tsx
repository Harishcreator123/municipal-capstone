import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  api,
  getStoredSessionMode,
  getStoredToken,
  setStoredToken,
  type SessionMode,
} from '../lib/api';
import type { UserProfile } from '../types/api';

const USER_STORAGE_KEY = 'mpmrs_citizen_user';

export type { SessionMode };

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  sessionMode: SessionMode;
  showSessionPrompt: boolean;
  login: (email: string, password: string, mode?: SessionMode) => Promise<UserProfile>;
  register: (
    payload: {
      full_name: string;
      email: string;
      phone?: string;
      password: string;
      municipality_id?: number | null;
    },
    mode?: SessionMode
  ) => Promise<UserProfile>;
  googleLogin: (credential: string, mode?: SessionMode) => Promise<UserProfile>;
  verifyRegistrationOtp: (email: string, otp: string, mode?: SessionMode) => Promise<UserProfile>;
  demoLogin: (mode?: SessionMode) => Promise<UserProfile>;
  setSessionPersistence: (mode: SessionMode) => void;
  dismissSessionPrompt: () => void;
  updateUserState: (nextUser: UserProfile) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readCachedUser(): UserProfile | null {
  try {
    const raw =
      sessionStorage.getItem(USER_STORAGE_KEY) || localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(nextUser: UserProfile | null, mode: SessionMode): void {
  if (!nextUser) {
    localStorage.removeItem(USER_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    return;
  }
  const serialized = JSON.stringify(nextUser);
  if (mode === 'session') {
    sessionStorage.setItem(USER_STORAGE_KEY, serialized);
    localStorage.removeItem(USER_STORAGE_KEY);
  } else {
    localStorage.setItem(USER_STORAGE_KEY, serialized);
    sessionStorage.removeItem(USER_STORAGE_KEY);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(() => readCachedUser());
  const [sessionMode, setSessionMode] = useState<SessionMode>(() => getStoredSessionMode());
  const [showSessionPrompt, setShowSessionPrompt] = useState(false);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const persistSession = useCallback(
    (nextToken: string, nextUser: UserProfile, mode: SessionMode = 'persistent', prompt = true) => {
      setStoredToken(nextToken, mode);
      writeCachedUser(nextUser, mode);
      setToken(nextToken);
      setUser(nextUser);
      setSessionMode(mode);
      if (prompt) {
        setShowSessionPrompt(true);
      }
    },
    []
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    writeCachedUser(null, 'persistent');
    setToken(null);
    setUser(null);
    setShowSessionPrompt(false);
  }, []);

  useEffect(() => {
    let active = true;
    const existingToken = getStoredToken();
    const activeMode = getStoredSessionMode();
    if (!existingToken) {
      setLoading(false);
      return;
    }

    api
      .me()
      .then((profile) => {
        if (!active) return;
        setUser(profile);
        writeCachedUser(profile, activeMode);
      })
      .catch(() => {
        if (!active) return;
        logout();
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [logout]);

  const login = useCallback(
    async (email: string, password: string, mode: SessionMode = 'persistent') => {
      const resp = await api.login(email, password);
      persistSession(resp.access_token, resp.user, mode, true);
      return resp.user;
    },
    [persistSession]
  );

  const register = useCallback(
    async (
      payload: {
        full_name: string;
        email: string;
        phone?: string;
        password: string;
        municipality_id?: number | null;
      },
      mode: SessionMode = 'persistent'
    ) => {
      const resp = await api.register(payload);
      persistSession(resp.access_token, resp.user, mode, true);
      return resp.user;
    },
    [persistSession]
  );

  const googleLogin = useCallback(
    async (credential: string, mode: SessionMode = 'persistent') => {
      const resp = await api.googleLogin(credential);
      persistSession(resp.access_token, resp.user, mode, true);
      return resp.user;
    },
    [persistSession]
  );

  const verifyRegistrationOtp = useCallback(
    async (email: string, otp: string, mode: SessionMode = 'persistent') => {
      const resp = await api.verifyRegisterOtp({ email, otp });
      persistSession(resp.access_token, resp.user, mode, true);
      return resp.user;
    },
    [persistSession]
  );

  const demoLogin = useCallback(
    async (mode: SessionMode = 'persistent') => {
      return login('citizen@municipal.gov.in', 'Password@123', mode);
    },
    [login]
  );

  const setSessionPersistence = useCallback(
    (mode: SessionMode) => {
      const activeToken = token || getStoredToken();
      if (activeToken) {
        setStoredToken(activeToken, mode);
      }
      if (user) {
        writeCachedUser(user, mode);
      }
      setSessionMode(mode);
      setShowSessionPrompt(false);
    },
    [token, user]
  );

  const dismissSessionPrompt = useCallback(() => {
    setShowSessionPrompt(false);
  }, []);

  const updateUserState = useCallback(
    (nextUser: UserProfile) => {
      setUser(nextUser);
      writeCachedUser(nextUser, sessionMode);
    },
    [sessionMode]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        sessionMode,
        showSessionPrompt,
        login,
        register,
        googleLogin,
        verifyRegistrationOtp,
        demoLogin,
        setSessionPersistence,
        dismissSessionPrompt,
        updateUserState,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
