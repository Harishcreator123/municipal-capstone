import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';
import type { RoleName, UserProfile } from '../types/api';

const USER_STORAGE_KEY = 'mpmrs_main_office_user';
export const ALLOWED_COMMAND_ROLES: readonly RoleName[] = ['MAIN_OFFICE', 'SYSTEM_ADMIN'];

export class RoleAccessDeniedError extends Error {
  actualRole: RoleName;
  constructor(actualRole: RoleName) {
    super(
      `Access denied for role '${actualRole}'. The Main Office Command Portal is restricted to MAIN_OFFICE and SYSTEM_ADMIN accounts.`
    );
    this.actualRole = actualRole;
  }
}

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  demoMainOfficeLogin: () => Promise<UserProfile>;
  demoSystemAdminLogin: () => Promise<UserProfile>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isAllowedRole(role: RoleName): boolean {
  return ALLOWED_COMMAND_ROLES.includes(role);
}

function readCachedUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    return isAllowedRole(parsed.role) ? parsed : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(() => readCachedUser());
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const logout = useCallback(() => {
    setStoredToken(null);
    localStorage.removeItem(USER_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const persistSession = useCallback((nextToken: string, nextUser: UserProfile) => {
    setStoredToken(nextToken);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  useEffect(() => {
    let active = true;
    if (!getStoredToken()) {
      setLoading(false);
      return;
    }

    api
      .me()
      .then((profile) => {
        if (!active) return;
        if (!isAllowedRole(profile.role)) {
          logout();
          return;
        }
        setUser(profile);
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(profile));
      })
      .catch(() => {
        if (active) logout();
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [logout]);

  const login = useCallback(
    async (email: string, password: string) => {
      const resp = await api.login(email, password);
      if (!isAllowedRole(resp.user.role)) {
        logout();
        throw new RoleAccessDeniedError(resp.user.role);
      }
      persistSession(resp.access_token, resp.user);
      return resp.user;
    },
    [logout, persistSession]
  );

  const demoMainOfficeLogin = useCallback(
    () => login('mainoffice@municipal.gov.in', 'Password@123'),
    [login]
  );

  const demoSystemAdminLogin = useCallback(
    () => login('admin@municipal.gov.in', 'Password@123'),
    [login]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        demoMainOfficeLogin,
        demoSystemAdminLogin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
