import axios from 'axios';

// Base API URL - configurable via environment variable
const API_BASE_URL = process.env.REACT_APP_API_URL || '/api';

// Create axios instance with default config
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor - attach JWT token to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor - handle token refresh and errors
api.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    // The demo issues one short-lived bearer token. Clear it on expiry.
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      localStorage.removeItem('access_token');
      window.location.href = '/login';
    }

    return Promise.reject(error);
  }
);

// Auth API endpoints
export const authAPI = {
  login: async (email, password) => {
    const response = await api.post('/auth/login', { email, password });
    return response.data;
  },
  
  refresh: async (refreshToken) => {
    const response = await api.post('/auth/refresh', { refresh_token: refreshToken });
    return response.data;
  },
};

// Alerts API endpoints
export const alertsAPI = {
  list: async (params) => {
    const response = await api.get('/alerts', { params });
    return response.data;
  },
  
  getById: async (alertId) => {
    const response = await api.get(`/alerts/${alertId}`);
    return response.data;
  },
  
  updateStatus: async (alertId, status) => {
    const response = await api.patch(`/alerts/${alertId}`, { status });
    return response.data;
  },
};

// Actions API endpoints
export const actionsAPI = {
  blockIp: async (ip, reason) => {
    const response = await api.post('/actions/block-ip', { ip, reason });
    return response.data;
  },
  
  isolateHost: async (host, reason) => {
    const response = await api.post('/actions/isolate-host', { host, reason });
    return response.data;
  },
  
  getHistory: async (params) => {
    const response = await api.get('/actions/history', { params });
    return response.data;
  },
};

// Models API endpoints
export const modelsAPI = {
  getStatus: async () => {
    const response = await api.get('/models/status');
    return response.data;
  },
};

// Health check endpoint
export const healthAPI = {
  check: async () => {
    const response = await api.get('/health');
    return response.data;
  },
};

// Replay control endpoints
export const replayAPI = {
  start: async ({ rows, interval, dataset, mode = 'safe' }) => {
    const response = await api.post('/replay/start', { rows, interval, dataset: dataset || '', mode });
    return response.data;
  },
  stop: async () => {
    const response = await api.post('/replay/stop');
    return response.data;
  },
  getStatus: async () => {
    const response = await api.get('/replay/status');
    return response.data;
  },
};

// Reset simulation — clears all alerts, actions, prediction counter
export const resetSimulation = async () => {
  const response = await api.post('/reset');
  return response.data;
};

export default api;
