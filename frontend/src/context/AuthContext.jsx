import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('demodrive_token'));
  const [loading, setLoading] = useState(true);

  const fetchProfile = async () => {
    try {
      const response = await api.get('/api/user/me');
      setUser(response.data);
    } catch (err) {
      console.error('Failed to fetch user profile', err);
      logout();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchProfile();
    } else {
      setLoading(false);
    }

    const handleLogout = () => logout();
    window.addEventListener('auth-logout', handleLogout);
    return () => window.removeEventListener('auth-logout', handleLogout);
  }, [token]);

  const login = async (email, password) => {
    const res = await api.post('/api/auth/login', { email, password });
    localStorage.setItem('demodrive_token', res.data.token);
    setToken(res.data.token);
    await fetchProfile();
    return res.data;
  };

  const register = async (email, password) => {
    const res = await api.post('/api/auth/register', { email, password });
    localStorage.setItem('demodrive_token', res.data.token);
    setToken(res.data.token);
    await fetchProfile();
    return res.data;
  };

  const logout = () => {
    localStorage.removeItem('demodrive_token');
    localStorage.removeItem('demodrive_user');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, login, register, logout, refreshUser: fetchProfile, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
