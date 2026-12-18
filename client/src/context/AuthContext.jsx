/**
 * SahyogCity Frontend — Centralized Authentication Context (Phase 12B)
 *
 * Provides single-source-of-truth authentication state across the entire application:
 * - Real JWT access token and refresh token management
 * - Automatic session restoration on mount / page reload
 * - Token refresh rotation handling
 * - Cryptographic login, citizen registration, and clean logout
 * - Realtime derived role & permission helper properties (isAdmin, isDeptHead, isOfficer, isCitizen, isStaff)
 * - Zero duplicated authentication logic across child components
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [refreshToken, setRefreshToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const refreshPromiseRef = useRef(null);

  /**
   * Save session tokens and user state to memory & localStorage.
   */
  const setSession = useCallback((userData, tokens) => {
    setUser(userData);
    if (tokens?.accessToken) {
      setToken(tokens.accessToken);
      localStorage.setItem('accessToken', tokens.accessToken);
      localStorage.setItem('token', tokens.accessToken); // Backward compatibility
    }
    if (tokens?.refreshToken) {
      setRefreshToken(tokens.refreshToken);
      localStorage.setItem('refreshToken', tokens.refreshToken);
    }
    if (userData) {
      localStorage.setItem('user', JSON.stringify(userData));
    }
    setAuthError(null);
  }, []);

  /**
   * Clear session tokens and user state from memory & localStorage.
   */
  const clearSession = useCallback(() => {
    setUser(null);
    setToken(null);
    setRefreshToken(null);
    localStorage.removeItem('accessToken');
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
  }, []);

  /**
   * Rotate access token using stored refresh token (coalesces concurrent calls
   * so simultaneous triggers never submit the same refresh token twice).
   */
  const refreshTokens = useCallback(async (existingRefreshToken) => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const rawRefresh = existingRefreshToken || refreshToken || localStorage.getItem('refreshToken');
    if (!rawRefresh) {
      clearSession();
      return null;
    }

    const refreshWork = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: rawRefresh }),
        });

        const data = await res.json();
        if (res.ok && data.status === 'success' && data.data?.tokens) {
          setSession(data.data.user, data.data.tokens);
          return data.data.tokens.accessToken;
        }
        clearSession();
        return null;
      } catch (err) {
        console.warn('[AuthContext] Token refresh failed:', err.message);
        clearSession();
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = refreshWork;
    return refreshWork;
  }, [refreshToken, setSession, clearSession]);

  /**
   * Fetch latest profile of authenticated user via GET /api/v1/auth/me.
   */
  const fetchMe = useCallback(async (accessToken) => {
    if (!accessToken) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json();
      if (res.ok && data.status === 'success' && data.data?.user) {
        setUser(data.data.user);
        localStorage.setItem('user', JSON.stringify(data.data.user));
        return data.data.user;
      } else if (res.status === 401) {
        // Access token might be expired, attempt refresh
        const newAccessToken = await refreshTokens();
        if (newAccessToken) {
          return await fetchMe(newAccessToken);
        }
      }
    } catch (err) {
      console.warn('[AuthContext] fetchMe failed:', err.message);
    }
    return null;
  }, [refreshTokens]);

  /**
   * Restore existing session on mount.
   */
  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      setLoading(true);
      const savedToken = localStorage.getItem('accessToken') || localStorage.getItem('token');
      const savedRefresh = localStorage.getItem('refreshToken');

      if (savedToken) {
        setToken(savedToken);
        if (savedRefresh) setRefreshToken(savedRefresh);

        const profile = await fetchMe(savedToken);
        if (!profile && isMounted) {
          clearSession();
        }
      } else if (savedRefresh) {
        await refreshTokens(savedRefresh);
      }

      if (isMounted) {
        setLoading(false);
      }
    }

    restoreSession();

    return () => {
      isMounted = false;
    };
  }, [fetchMe, refreshTokens, clearSession]);

  /**
   * Authenticate user with email, password, and optional expectedRole via POST /api/v1/auth/login.
   */
  const login = useCallback(async (email, password, expectedRole) => {
    setLoading(true);
    setAuthError(null);

    try {
      const payload = {
        email: email.trim(),
        password,
        ...(expectedRole ? { expectedRole } : {}),
      };
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || data.status !== 'success') {
        let errorMsg = data.message || 'Login failed. Please verify your credentials.';
        if (Array.isArray(data.details) && data.details.length > 0) {
          errorMsg = data.details.map((d) => d.message).join(' ');
        }
        setAuthError(errorMsg);
        setLoading(false);
        throw new Error(errorMsg);
      }

      setSession(data.data.user, data.data.tokens);
      setLoading(false);
      return data.data.user;
    } catch (err) {
      setLoading(false);
      throw err;
    }
  }, [setSession]);

  /**
   * Register new citizen user account via POST /api/v1/auth/register.
   */
  const register = useCallback(async ({ name, email, password, phone }) => {
    setLoading(true);
    setAuthError(null);

    try {
      const res = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          phone: phone && phone.trim() ? phone.trim() : null,
        }),
      });

      const data = await res.json();

      if (!res.ok || data.status !== 'success') {
        let errorMsg = data.message || 'Registration failed.';
        if (Array.isArray(data.details) && data.details.length > 0) {
          errorMsg = data.details.map((d) => d.message).join(' ');
        }
        setAuthError(errorMsg);
        setLoading(false);
        throw new Error(errorMsg);
      }

      setSession(data.data.user, data.data.tokens);
      setLoading(false);
      return data.data.user;
    } catch (err) {
      setLoading(false);
      throw err;
    }
  }, [setSession]);

  /**
   * Log out active session via POST /api/v1/auth/logout.
   */
  const logout = useCallback(async () => {
    const rawRefresh = refreshToken || localStorage.getItem('refreshToken');
    const rawAccess = token || localStorage.getItem('accessToken');

    try {
      if (rawAccess || rawRefresh) {
        await fetch(`${API_BASE_URL}/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(rawAccess ? { Authorization: `Bearer ${rawAccess}` } : {}),
          },
          body: JSON.stringify({ refreshToken: rawRefresh || null }),
        });
      }
    } catch (err) {
      console.warn('[AuthContext] Backend logout request failed:', err.message);
    } finally {
      clearSession();
    }
  }, [token, refreshToken, clearSession]);

  // Derived role flags
  const role = user?.role || null;
  const isAdmin = role === 'admin';
  const isDeptHead = role === 'department_head';
  const isOfficer = role === 'officer';
  const isCitizen = role === 'citizen';
  const isStaff = ['admin', 'department_head', 'officer'].includes(role);
  const isAuthenticated = Boolean(token && user);

  const value = {
    user,
    token,
    refreshToken,
    role,
    isAuthenticated,
    loading,
    authError,
    isAdmin,
    isDeptHead,
    isOfficer,
    isCitizen,
    isStaff,
    login,
    register,
    logout,
    refreshTokens,
    fetchMe,
    setAuthError,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
