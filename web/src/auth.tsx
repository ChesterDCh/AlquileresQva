import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getToken, setToken } from './api';
import type { LandlordType, RecoveryStatus, User, UserRole } from './types';

declare global {
  interface Window {
    AndroidBridge?: {
      setAccountLabel?: (loggedIn: boolean) => void;
      notifyPublication?: (title: string, body: string) => void;
    };
    AlquileresQvaAuthAction?: () => void;
    AlquileresQvaNotify?: () => void;
  }
}

export interface RegisterData {
  name: string;
  email?: string;
  nick?: string;
  password: string;
  phone: string;
  identityCard: string;
  identityDocumentUrl: string;
  role: UserRole;
  landlordType?: LandlordType;
  residentNational?: boolean;
}

interface AuthContextValue {
  user: User | null;
  recovery: RecoveryStatus | null;
  refreshRecovery: () => Promise<void>;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  register: (data: RegisterData) => Promise<void>;
  finishOAuth: (token: string) => Promise<void>;
  finishRecovery: (token: string, user: User) => void;
  completeIdentity: (data: {
    phone: string;
    identityCard: string;
    identityDocumentUrl: string;
  }) => Promise<void>;
  updatePreferences: (prefs: {
    name?: string;
    nick?: string;
    avatarUrl?: string;
    phone?: string;
    whatsappPhone?: string;
    whatsappAlerts?: boolean;
    residentNational?: boolean;
    landlordType?: LandlordType;
  }) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [recovery, setRecovery] = useState<RecoveryStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!getToken()) {
      setLoading(false);
      return;
    }

    api<{ user: User }>('/auth/me')
      .then((data) => {
        if (active) setUser(data.user);
      })
      .catch(() => setToken(null))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function refreshRecovery() {
    if (!getToken()) {
      setRecovery(null);
      return;
    }
    try {
      const data = await api<{ recovery: RecoveryStatus | null }>('/recovery/me');
      setRecovery(data.recovery);
    } catch {
      setRecovery(null);
    }
  }

  useEffect(() => {
    void refreshRecovery();
  }, [user?.id]);

  async function login(identifier: string, password: string) {
    const data = await api<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }

  async function register(data: RegisterData) {
    const result = await api<{ token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: data.name,
        email: data.email || undefined,
        nick: data.nick || undefined,
        password: data.password,
        phone: data.phone,
        identityCard: data.identityCard,
        identityDocumentUrl: data.identityDocumentUrl,
        role: data.role,
        landlordType: data.role === 'ARRENDADOR' ? data.landlordType : undefined,
        residentNational: Boolean(data.residentNational),
      }),
    });
    setToken(result.token);
    setUser(result.user);
  }

  async function finishOAuth(token: string) {
    setToken(token);
    const data = await api<{ user: User }>('/auth/me');
    setUser(data.user);
  }

  function finishRecovery(token: string, recoveredUser: User) {
    setToken(token);
    setUser(recoveredUser);
  }

  async function completeIdentity(data: {
    phone: string;
    identityCard: string;
    identityDocumentUrl: string;
  }) {
    const result = await api<{ user: User }>('/auth/me/identity', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    setUser(result.user);
  }

  useEffect(() => {
    document.body.classList.toggle('resident-national', Boolean(user?.residentNational));
    return () => document.body.classList.remove('resident-national');
  }, [user?.residentNational]);

  // La barra nativa de la APK cambia "Entrar" por "Salir de la cuenta" con la sesión.
  useEffect(() => {
    window.AndroidBridge?.setAccountLabel?.(Boolean(user));
  }, [user]);

  useEffect(() => {
    window.AlquileresQvaAuthAction = () => {
      if (user) {
        logout();
        window.location.hash = '#/';
      } else {
        window.location.hash = '#/acceso';
      }
    };
    window.AlquileresQvaNotify = () => {
      window.location.hash = '#/panel?tab=notificaciones';
    };
    return () => {
      delete window.AlquileresQvaAuthAction;
      delete window.AlquileresQvaNotify;
    };
  }, [user]);

  async function updatePreferences(prefs: {
    name?: string;
    nick?: string;
    avatarUrl?: string;
    phone?: string;
    whatsappPhone?: string;
    whatsappAlerts?: boolean;
    residentNational?: boolean;
    landlordType?: LandlordType;
  }) {
    const data = await api<{ user: User }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(prefs),
    });
    setUser(data.user);
  }

  function logout() {
    setToken(null);
    setUser(null);
    setRecovery(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        recovery,
        refreshRecovery,
        loading,
        login,
        register,
        finishOAuth,
        finishRecovery,
        completeIdentity,
        updatePreferences,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
}
