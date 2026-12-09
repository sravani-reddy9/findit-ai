import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile as updateFirebaseProfile,
} from 'firebase/auth';
import { firebaseAuth, isFirebaseClientConfigured } from '../config/firebase.js';
import {
  demoLogin,
  demoRegister,
  fetchCurrentUser,
  fetchHealth,
  logoutSession,
  updateUserProfile,
} from '../services/api.js';

const DEMO_TOKEN_KEY = 'findit_ai_demo_token';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState('');
  const [authMode, setAuthMode] = useState(isFirebaseClientConfigured ? 'firebase' : 'demo');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let unsubscribe = null;

    async function init() {
      try {
        const healthData = await fetchHealth();
        if (!active) return;
        setHealth(healthData);
        const resolvedAuthMode =
          healthData?.authMode === 'firebase' && isFirebaseClientConfigured ? 'firebase' : 'demo';
        setAuthMode(resolvedAuthMode);

        if (resolvedAuthMode === 'firebase' && firebaseAuth) {
          unsubscribe = onAuthStateChanged(firebaseAuth, async (fbUser) => {
            if (!active) return;
            if (!fbUser) {
              setUser(null);
              setToken(null);
              setLoading(false);
              return;
            }
            try {
              const idToken = await fbUser.getIdToken();
              const res = await fetchCurrentUser(idToken);
              if (!active) return;
              setToken(idToken);
              setUser(res.user);
            } catch {
              if (!active) return;
              setUser(null);
              setToken(null);
            } finally {
              if (active) setLoading(false);
            }
          });
          return;
        }

        const storedToken = window.sessionStorage.getItem(DEMO_TOKEN_KEY);
        if (storedToken) {
          try {
            const res = await fetchCurrentUser(storedToken);
            if (!active) return;
            setToken(storedToken);
            setUser(res.user);
          } catch {
            window.sessionStorage.removeItem(DEMO_TOKEN_KEY);
          }
        }
        if (active) setLoading(false);
      } catch (err) {
        if (!active) return;
        setHealthError(err.message);
        setLoading(false);
      }
    }

    init();

    return () => {
      active = false;
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, []);

  const register = useCallback(
    async ({ email, password, displayName }) => {
      if (authMode === 'firebase' && firebaseAuth) {
        const credential = await createUserWithEmailAndPassword(firebaseAuth, email, password);
        if (displayName) {
          await updateFirebaseProfile(credential.user, { displayName });
        }
        const idToken = await credential.user.getIdToken(true);
        const res = await fetchCurrentUser(idToken);
        setToken(idToken);
        setUser(res.user);
        return res.user;
      }

      const res = await demoRegister({ email, password, displayName });
      window.sessionStorage.setItem(DEMO_TOKEN_KEY, res.token);
      setToken(res.token);
      setUser(res.user);
      return res.user;
    },
    [authMode]
  );

  const login = useCallback(
    async ({ email, password }) => {
      if (authMode === 'firebase' && firebaseAuth) {
        const credential = await signInWithEmailAndPassword(firebaseAuth, email, password);
        const idToken = await credential.user.getIdToken();
        const res = await fetchCurrentUser(idToken);
        setToken(idToken);
        setUser(res.user);
        return res.user;
      }

      const res = await demoLogin({ email, password });
      window.sessionStorage.setItem(DEMO_TOKEN_KEY, res.token);
      setToken(res.token);
      setUser(res.user);
      return res.user;
    },
    [authMode]
  );

  const logout = useCallback(async () => {
    try {
      if (token) {
        await logoutSession(token).catch(() => {});
      }
      if (authMode === 'firebase' && firebaseAuth) {
        await signOut(firebaseAuth);
      }
    } finally {
      window.sessionStorage.removeItem(DEMO_TOKEN_KEY);
      setToken(null);
      setUser(null);
    }
  }, [authMode, token]);

  const updateProfile = useCallback(
    async (updates) => {
      if (!token) {
        throw new Error('You must be signed in to update your profile.');
      }
      const res = await updateUserProfile(token, updates);
      setUser(res.user);
      return res.user;
    },
    [token]
  );

  const value = {
    user,
    token,
    health,
    healthError,
    authMode,
    loading,
    isAuthenticated: Boolean(user),
    isAdmin: user?.role === 'admin',
    register,
    login,
    logout,
    updateProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
