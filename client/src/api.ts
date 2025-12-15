import axios from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_URL,
  timeout: 10000, // 10 second timeout
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle errors globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.code === 'ECONNABORTED') {
      error.message = 'Request timeout. Please check your connection.';
    } else if (error.message === 'Network Error' || !error.response) {
      error.message = 'Network Error: Unable to connect to server. Please ensure the backend is running on http://localhost:5000';
    }
    return Promise.reject(error);
  }
);

export interface User {
  id: number;
  email: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export const authAPI = {
  register: async (email: string, password: string): Promise<AuthResponse> => {
    const response = await api.post<AuthResponse>('/auth/register', { email, password });
    return response.data;
  },
  login: async (email: string, password: string): Promise<AuthResponse> => {
    const response = await api.post<AuthResponse>('/auth/login', { email, password });
    return response.data;
  },
};

export const stocksAPI = {
  getSupported: async (): Promise<string[]> => {
    const response = await api.get<{ stocks: string[] }>('/stocks/supported');
    return response.data.stocks;
  },
  getSubscriptions: async (): Promise<string[]> => {
    const response = await api.get<{ subscriptions: string[] }>('/stocks/subscriptions');
    return response.data.subscriptions;
  },
  subscribe: async (stockTicker: string): Promise<void> => {
    await api.post('/stocks/subscribe', { stockTicker });
  },
  unsubscribe: async (stockTicker: string): Promise<void> => {
    await api.delete('/stocks/unsubscribe', { data: { stockTicker } });
  },
};

