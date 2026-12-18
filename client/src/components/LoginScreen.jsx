/**
 * SahyogCity Frontend — Login & Registration Screen (Phase 12B)
 *
 * Provides a clean, accessible, and professional civic authentication portal:
 * - Direct authentication with backend POST /api/v1/auth/login and POST /api/v1/auth/register
 * - Clear error message banners for invalid credentials, deactivated accounts, and validation issues
 * - Responsive, dark slate theme consistent with SahyogCity design system
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

/* ── Platform capability data (static, no backend call) ──────────────── */
const FEATURES = [
  { icon: '🤖', title: 'AI-Assisted Issue Analysis', desc: 'Intelligent complaint classification and routing' },
  { icon: '📍', title: 'Location-Aware Reporting', desc: 'GIS-enabled geographic issue tracking' },
  { icon: '🏛️', title: 'Smart Department Routing', desc: 'Automated assistance for routing issues to appropriate civic departments' },
  { icon: '🔔', title: 'Real-Time Complaint Tracking', desc: 'Follow complaint progress from submission to resolution' },
];

const STATS = [
  { value: '8', label: 'Civic Departments' },
  { value: '11', label: 'Issue Categories' },
  { value: 'AI-Assisted', label: 'Smart Routing' },
  { value: '24/7', label: 'Complaint Tracking' },
];

const LOGIN_ROLES = [
  { id: 'citizen', label: 'Citizen', icon: '👤', placeholder: 'citizen@example.com' },
  { id: 'officer', label: 'Civic Officer', icon: '👮', placeholder: 'officer@example.com' },
  { id: 'department_head', label: 'Department Head', icon: '🏛️', placeholder: 'head@example.com' },
  { id: 'admin', label: 'Administrator', icon: '🛡️', placeholder: 'admin@example.com' },
];

export default function LoginScreen() {
  const { login, register, loading, authError, setAuthError } = useAuth();

  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [selectedRole, setSelectedRole] = useState('citizen');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [localError, setLocalError] = useState(null);

  const displayError = localError || authError;
  const activeRoleOption = LOGIN_ROLES.find((r) => r.id === selectedRole) || LOGIN_ROLES[0];

  /* ── Responsive breakpoint ─────────────────────────────────────────── */
  const [isDesktop, setIsDesktop] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true,
  );

  useEffect(() => {
    function onResize() {
      setIsDesktop(window.innerWidth >= 900);
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  /* ── Authentication handlers (preserved exactly) ───────────────────── */
  async function handleSubmit(e) {
    e.preventDefault();
    setLocalError(null);
    setAuthError(null);

    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password) {
      setLocalError('Please provide both email and password.');
      return;
    }

    try {
      if (mode === 'login') {
        await login(trimmedEmail, password, selectedRole);
      } else {
        const trimmedName = name.trim();
        if (!trimmedName) {
          setLocalError('Please provide your full name.');
          return;
        }
        if (trimmedName.length < 2) {
          setLocalError('Full name must be at least 2 characters long.');
          return;
        }
        if (trimmedName.length > 150) {
          setLocalError('Full name cannot exceed 150 characters.');
          return;
        }

        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
        if (!emailRegex.test(trimmedEmail)) {
          setLocalError('Please enter a valid email address.');
          return;
        }

        if (password.length < 8) {
          setLocalError('Password must be at least 8 characters long.');
          return;
        }
        if (!/[a-z]/.test(password)) {
          setLocalError('Password must contain at least one lowercase letter.');
          return;
        }
        if (!/[A-Z]/.test(password)) {
          setLocalError('Password must contain at least one uppercase letter.');
          return;
        }
        if (!/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
          setLocalError('Password must contain at least one number or special character.');
          return;
        }

        if (phone && phone.trim()) {
          const cleanPhone = phone.trim().replace(/[\s-]/g, '');
          const phoneRegex = /^\+?[0-9]{10,15}$/;
          if (!phoneRegex.test(cleanPhone)) {
            setLocalError('Phone number must contain 10 to 15 digits.');
            return;
          }
        }

        await register({ name: trimmedName, email: trimmedEmail, password, phone });
      }
    } catch (err) {
      // Auth error is captured in AuthContext
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
   *  RENDER
   * ══════════════════════════════════════════════════════════════════════ */
  return (
    <div style={s.page(isDesktop)}>
      <div style={s.splitWrap(isDesktop)}>

        {/* ─── LEFT PANEL: Brand & Platform Showcase ─────────────────── */}
        <div style={s.leftPanel(isDesktop)}>
          {/* CSS-only decorative glows */}
          <div style={s.decorGlow1} />
          <div style={s.decorGlow2} />
          {isDesktop && <div style={s.decorGrid} />}

          <div style={s.leftContent(isDesktop)}>
            {/* Brand */}
            <div style={s.brand(isDesktop)}>
              <span style={s.logoEmoji(isDesktop)}>🏙️</span>
              <h1 style={s.brandName(isDesktop)}>SahyogCity</h1>
            </div>

            <h2 style={s.heroHeading(isDesktop)}>
              AI-Powered Smart Civic Issue Management &amp; Urban Governance
            </h2>

            <p style={s.heroDesc(isDesktop)}>
              Report civic issues, track their resolution, and stay connected
              with the authorities responsible for your neighbourhood.
            </p>

            {/* Feature highlights */}
            <div style={s.featureGrid(isDesktop)}>
              {FEATURES.map((f) => (
                <div key={f.title} style={s.featureCard(isDesktop)}>
                  <span style={s.featureIcon}>{f.icon}</span>
                  <div>
                    <div style={s.featureTitle}>{f.title}</div>
                    {isDesktop && <div style={s.featureDesc}>{f.desc}</div>}
                  </div>
                </div>
              ))}
            </div>

            {/* Platform capability stats */}
            {isDesktop && (
              <div style={s.statsSection}>
                <div style={s.statsLabel}>Platform Capabilities</div>
                <div style={s.statsRow}>
                  {STATS.map((st) => (
                    <div key={st.label} style={s.statItem}>
                      <div style={s.statValue}>{st.value}</div>
                      <div style={s.statCaption}>{st.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ─── RIGHT PANEL: Authentication ───────────────────────────── */}
        <div style={s.rightPanel(isDesktop)}>
          <div style={s.authCard(isDesktop)}>
            <p style={s.welcomeLabel}>Welcome to SahyogCity</p>

            {/* Mode Switcher Tabs */}
            <div style={s.tabHeader}>
              <button
                type="button"
                style={s.tabBtn(mode === 'login')}
                onClick={() => {
                  setMode('login');
                  setLocalError(null);
                  setAuthError(null);
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                style={s.tabBtn(mode === 'register')}
                onClick={() => {
                  setMode('register');
                  setLocalError(null);
                  setAuthError(null);
                }}
              >
                Register Citizen
              </button>
            </div>

            {/* Error Banner */}
            {displayError && (
              <div style={s.errorAlert} role="alert">
                <span style={s.errorIcon}>⚠️</span>
                <span style={s.errorText}>{displayError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} style={s.form}>
              {mode === 'login' && (
                <div style={s.formGroup}>
                  <span id="login-role-label" style={s.label}>
                    Sign in as
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="login-role-label"
                    style={s.roleGrid}
                  >
                    {LOGIN_ROLES.map((roleOpt) => {
                      const active = selectedRole === roleOpt.id;
                      return (
                        <button
                          key={roleOpt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={loading}
                          onClick={() => {
                            setSelectedRole(roleOpt.id);
                            setLocalError(null);
                            setAuthError(null);
                          }}
                          style={s.roleBtn(active)}
                        >
                          <span style={s.roleIcon} aria-hidden="true">{roleOpt.icon}</span>
                          <span style={s.roleLabel}>{roleOpt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <span style={s.fieldHint}>
                    Authority accounts (Civic Officer, Department Head, Administrator) are provisioned separately.
                  </span>
                </div>
              )}

              {mode === 'register' && (
                <>
                  <div style={s.formGroup}>
                    <label htmlFor="reg-name" style={s.label}>
                      Full Name <span style={s.req}>*</span>
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      style={s.input}
                      placeholder="e.g. Pooja Mehta"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={loading}
                      autoComplete="name"
                    />
                  </div>

                  <div style={s.formGroup}>
                    <label htmlFor="reg-phone" style={s.label}>
                      Phone Number (Optional)
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      style={s.input}
                      placeholder="e.g. 9876543210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={loading}
                      autoComplete="tel"
                    />
                    <span style={s.fieldHint}>10 to 15 digits (e.g. 9876543210 or +919876543210)</span>
                  </div>
                </>
              )}

              <div style={s.formGroup}>
                <label htmlFor="auth-email" style={s.label}>
                  Email Address <span style={s.req}>*</span>
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  style={s.input}
                  placeholder={mode === 'register' ? 'citizen@example.com' : activeRoleOption.placeholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={loading}
                  autoComplete="email"
                />
              </div>

              <div style={s.formGroup}>
                <label htmlFor="auth-password" style={s.label}>
                  Password <span style={s.req}>*</span>
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  style={s.input}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
                {mode === 'register' && (
                  <span style={s.fieldHint}>
                    At least 8 characters with uppercase, lowercase, and a number or symbol.
                  </span>
                )}
              </div>

              <button
                type="submit"
                style={s.submitBtn}
                disabled={loading}
              >
                {loading ? (
                  <span>🔄 Processing...</span>
                ) : mode === 'login' ? (
                  <span>🔐 Sign In to SahyogCity</span>
                ) : (
                  <span>👤 Create Citizen Account</span>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* ─── Footer ──────────────────────────────────────────────────── */}
      <div style={s.footer}>
        <span>SahyogCity &nbsp;|&nbsp; Major Project &nbsp;|&nbsp; 100% ₹0 Self-Hosted Docker Architecture</span>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
 *  STYLES
 * ════════════════════════════════════════════════════════════════════════ */
const s = {
  /* ── Page wrapper ───────────────────────────────────────────────────── */
  page: (desk) => ({
    height: desk ? '100dvh' : 'auto',
    minHeight: '100dvh',
    background: '#0b1329',
    color: '#e2e8f0',
    display: 'flex',
    flexDirection: 'column',
    fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif",
    boxSizing: 'border-box',
    overflowX: 'hidden',
    overflowY: desk ? 'hidden' : 'auto',
  }),

  /* ── Split container ────────────────────────────────────────────────── */
  splitWrap: (desk) => ({
    flex: 1,
    display: 'flex',
    flexDirection: desk ? 'row' : 'column',
    minHeight: 0,
    minWidth: 0,
  }),

  /* ── LEFT PANEL ─────────────────────────────────────────────────────── */
  leftPanel: (desk) => ({
    position: 'relative',
    overflow: 'hidden',
    flex: desk ? '0 0 62%' : 'none',
    display: 'flex',
    alignItems: desk ? 'center' : 'flex-start',
    justifyContent: 'center',
    padding: desk ? '2.5rem 3rem' : '2rem 1.5rem 1.25rem',
    background: 'linear-gradient(160deg, #0f172a 0%, #0b1329 50%, #0c1a3d 100%)',
    boxSizing: 'border-box',
    minWidth: 0,
  }),

  /* Decorative CSS-only glows */
  decorGlow1: {
    position: 'absolute',
    top: '-15%',
    left: '-10%',
    width: '55%',
    height: '55%',
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(56,189,248,0.08) 0%, transparent 70%)',
    pointerEvents: 'none',
  },
  decorGlow2: {
    position: 'absolute',
    bottom: '-20%',
    right: '-5%',
    width: '50%',
    height: '50%',
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(37,99,235,0.10) 0%, transparent 70%)',
    pointerEvents: 'none',
  },
  decorGrid: {
    position: 'absolute',
    inset: 0,
    opacity: 0.03,
    backgroundImage:
      'linear-gradient(rgba(148,163,184,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.5) 1px, transparent 1px)',
    backgroundSize: '48px 48px',
    pointerEvents: 'none',
  },

  leftContent: (desk) => ({
    position: 'relative',
    zIndex: 1,
    maxWidth: desk ? '540px' : '600px',
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: desk ? '1.75rem' : '1rem',
  }),

  /* Brand */
  brand: (desk) => ({
    display: 'flex',
    alignItems: 'center',
    gap: desk ? '0.75rem' : '0.6rem',
  }),
  logoEmoji: (desk) => ({
    fontSize: desk ? '2.75rem' : '2.25rem',
    lineHeight: 1,
  }),
  brandName: (desk) => ({
    fontSize: desk ? '2.5rem' : '2rem',
    fontWeight: 800,
    margin: 0,
    color: '#f8fafc',
    letterSpacing: '-0.03em',
  }),

  /* Hero */
  heroHeading: (desk) => ({
    fontSize: desk ? '1.65rem' : '1.2rem',
    fontWeight: 700,
    margin: 0,
    lineHeight: 1.35,
    color: '#e2e8f0',
    maxWidth: '480px',
  }),
  heroDesc: (desk) => ({
    fontSize: desk ? '0.95rem' : '0.85rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.6,
    maxWidth: '460px',
  }),

  /* Feature Grid */
  featureGrid: (desk) => ({
    display: 'grid',
    gridTemplateColumns: desk ? '1fr 1fr' : '1fr 1fr',
    gap: desk ? '0.85rem' : '0.6rem',
  }),
  featureCard: (desk) => ({
    display: 'flex',
    alignItems: desk ? 'flex-start' : 'center',
    gap: '0.65rem',
    background: 'rgba(30,41,59,0.6)',
    border: '1px solid rgba(51,65,85,0.5)',
    borderRadius: '0.65rem',
    padding: desk ? '0.85rem 0.9rem' : '0.55rem 0.7rem',
  }),
  featureIcon: {
    fontSize: '1.35rem',
    lineHeight: 1,
    flexShrink: 0,
  },
  featureTitle: {
    fontSize: '0.8rem',
    fontWeight: 700,
    color: '#cbd5e1',
    lineHeight: 1.3,
  },
  featureDesc: {
    fontSize: '0.72rem',
    color: '#64748b',
    marginTop: '0.2rem',
    lineHeight: 1.35,
  },

  /* Stats */
  statsSection: {
    borderTop: '1px solid rgba(51,65,85,0.5)',
    paddingTop: '1.25rem',
  },
  statsLabel: {
    fontSize: '0.7rem',
    fontWeight: 600,
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    marginBottom: '0.75rem',
  },
  statsRow: {
    display: 'flex',
    gap: '1.5rem',
  },
  statItem: {
    flex: 1,
  },
  statValue: {
    fontSize: '1.35rem',
    fontWeight: 800,
    color: '#38bdf8',
    lineHeight: 1.2,
  },
  statCaption: {
    fontSize: '0.7rem',
    color: '#94a3b8',
    marginTop: '0.15rem',
    lineHeight: 1.3,
  },

  /* ── RIGHT PANEL ────────────────────────────────────────────────────── */
  rightPanel: (desk) => ({
    flex: desk ? '0 0 38%' : 'none',
    display: 'flex',
    alignItems: desk ? 'center' : 'flex-start',
    justifyContent: 'center',
    padding: desk ? '2rem 2rem' : '1.25rem 1.5rem 2rem',
    background: desk
      ? 'linear-gradient(180deg, #111a32 0%, #0f172a 100%)'
      : 'transparent',
    borderLeft: desk ? '1px solid #1e293b' : 'none',
    boxSizing: 'border-box',
    minWidth: 0,
    overflowY: desk ? 'auto' : 'visible',
  }),

  authCard: (desk) => ({
    width: '100%',
    maxWidth: desk ? '390px' : '480px',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '1rem',
    padding: desk ? '1.5rem 1.65rem' : '1.5rem 1.25rem',
    boxShadow: '0 20px 40px -12px rgba(0,0,0,0.55), 0 0 80px -20px rgba(56,189,248,0.06)',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  }),

  welcomeLabel: {
    margin: 0,
    fontSize: '1.05rem',
    fontWeight: 700,
    color: '#f8fafc',
    textAlign: 'center',
  },

  /* Tabs */
  tabHeader: {
    display: 'flex',
    background: '#0f172a',
    borderRadius: '0.5rem',
    padding: '0.25rem',
    border: '1px solid #334155',
  },
  tabBtn: (isActive) => ({
    flex: 1,
    padding: '0.55rem 0.5rem',
    border: 'none',
    borderRadius: '0.375rem',
    background: isActive ? '#2563eb' : 'transparent',
    color: isActive ? '#ffffff' : '#94a3b8',
    fontWeight: isActive ? 700 : 500,
    fontSize: '0.82rem',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  }),

  /* Error */
  errorAlert: {
    background: '#450a0a',
    border: '1px solid #dc2626',
    borderRadius: '0.5rem',
    padding: '0.7rem 0.85rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
    color: '#fca5a5',
    fontSize: '0.82rem',
  },
  errorIcon: {
    fontSize: '1rem',
    flexShrink: 0,
  },
  errorText: {
    flex: 1,
    lineHeight: 1.4,
  },

  /* Form */
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.85rem',
  },
  roleGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.45rem',
  },
  roleBtn: (isActive) => ({
    display: 'flex',
    alignItems: 'center',
    gap: '0.45rem',
    padding: '0.5rem 0.65rem',
    borderRadius: '0.5rem',
    border: isActive ? '1px solid #3b82f6' : '1px solid #334155',
    background: isActive ? 'rgba(37, 99, 235, 0.22)' : '#0f172a',
    color: isActive ? '#f8fafc' : '#cbd5e1',
    fontSize: '0.78rem',
    fontWeight: isActive ? 700 : 500,
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all 0.15s ease',
    minWidth: 0,
  }),
  roleIcon: {
    fontSize: '0.95rem',
    lineHeight: 1,
    flexShrink: 0,
  },
  roleLabel: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  label: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#cbd5e1',
  },
  req: {
    color: '#f87171',
  },
  input: {
    background: '#0f172a',
    border: '1px solid #475569',
    borderRadius: '0.5rem',
    padding: '0.65rem 0.8rem',
    color: '#f8fafc',
    fontSize: '0.9rem',
    outline: 'none',
    transition: 'border-color 0.15s ease',
  },
  fieldHint: {
    fontSize: '0.72rem',
    color: '#94a3b8',
    marginTop: '0.1rem',
    lineHeight: 1.3,
  },

  /* Submit */
  submitBtn: {
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.8rem 1rem',
    fontSize: '0.9rem',
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'background 0.15s ease',
    marginTop: '0.25rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* ── Footer ─────────────────────────────────────────────────────────── */
  footer: {
    textAlign: 'center',
    color: '#475569',
    fontSize: '0.72rem',
    padding: '0.6rem 1rem',
    borderTop: '1px solid rgba(30,41,59,0.6)',
    flexShrink: 0,
  },
};
