/**
 * SahyogCity Frontend — Root Application (Phase 12C)
 *
 * Responsibilities:
 *   - Wraps the application in AuthProvider (Phase 12B)
 *   - AppRoot: authentication routing guard
 *       loading → loading splash
 *       unauthenticated → <LoginScreen />
 *       authenticated → <AppShell /> (Phase 12C)
 *
 * All application shell, navigation, and view rendering
 * is handled by AppShell.jsx and its composed components.
 */

import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import LoginScreen from './components/LoginScreen';
import AppShell from './components/AppShell';

/**
 * AppRoot — Authentication guard.
 * Reads auth state from AuthContext (Phase 12B).
 */
function AppRoot() {
  const { isAuthenticated, loading } = useAuth();

  /* Loading splash while session is being restored */
  if (loading) {
    return (
      <div style={styles.loadingScreen}>
        <div style={styles.loadingSpinner} aria-hidden="true">🏙️</div>
        <h2 style={styles.loadingTitle}>SahyogCity</h2>
        <p style={styles.loadingSubtitle}>Restoring secure municipal session…</p>
      </div>
    );
  }

  /* Not authenticated → show login */
  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  /* Authenticated → render full application shell */
  return <AppShell />;
}

/**
 * App — Root component, exported as default.
 */
export default function App() {
  return (
    <AuthProvider>
      <AppRoot />
    </AuthProvider>
  );
}

// ─── Loading screen styles ────────────────────────────────────────────────────
const styles = {
  loadingScreen: {
    minHeight: '100vh',
    background: '#0b1329',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#f8fafc',
    fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif",
    gap: '0.75rem',
  },
  loadingSpinner: {
    fontSize: '3.5rem',
  },
  loadingTitle: {
    fontSize: '2rem',
    fontWeight: 800,
    margin: 0,
    color: '#f8fafc',
    letterSpacing: '-0.02em',
  },
  loadingSubtitle: {
    color: '#94a3b8',
    fontSize: '0.9rem',
    margin: 0,
  },
};
