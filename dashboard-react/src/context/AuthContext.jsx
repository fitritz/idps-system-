import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import api, { resetSimulation, replayAPI } from '../services/api';

const AuthContext = createContext(null);

// Stop any running replay then wipe the DB — called on login and page refresh
async function stopAndReset() {
  try {
    await replayAPI.stop();
  } catch { /* ignore — might not be running */ }
  // small gap so the backend thread has time to drain before DELETE
  await new Promise(r => setTimeout(r, 600));
  await resetSimulation();
}

export const AuthProvider = ({ children }) => {
  const [user,    setUser]    = useState(null);
  const [token,   setToken]   = useState(localStorage.getItem('access_token'));
  const [loading, setLoading] = useState(true);
  const skipVerifyRef = useRef(false);

  useEffect(() => {
    // Fresh login already has a verified token — skip /auth/me round-trip
    if (skipVerifyRef.current) {
      skipVerifyRef.current = false;
      setLoading(false);
      return;
    }

    if (token) {
      // Page refresh path: verify token → stop replay + reset → show app
      api.get('/auth/me')
        .then((res) => {
          setUser(res.data.user);
          return stopAndReset();
        })
        .then(() => setLoading(false))
        .catch(() => {
          localStorage.removeItem('access_token');
          setToken(null);
          setUser(null);
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, [token]);

  const login = async (email, password) => {
    try {
      const response = await api.post('/auth/login', { email, password });
      const { access_token } = response.data;

      // Stop any running replay and clear DB BEFORE setting the token
      // so the dashboard mounts into a clean zero state
      try {
        await replayAPI.stop();
      } catch { /* ignore */ }
      await new Promise(r => setTimeout(r, 400));

      // Store token and mark skip-verify so useEffect doesn't double-reset
      localStorage.setItem('access_token', access_token);
      skipVerifyRef.current = true;
      setToken(access_token);
      setUser(response.data.user || { email });

      // Now clear DB (token is set so the request is authenticated)
      await resetSimulation().catch(() => {});

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.detail || 'Login failed',
      };
    }
  };

  const logout = () => {
    // Stop replay on logout too so no ghost traffic runs in background
    replayAPI.stop().catch(() => {});
    localStorage.removeItem('access_token');
    setToken(null);
    setUser(null);
  };

  const value = {
    user, token, loading, login, logout,
    isAuthenticated: !!token,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
