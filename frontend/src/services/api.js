import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000,
  headers: {
    'Content-Type': 'application/json',
  },
});

const AUTH_TOKEN_KEY = 'invoicepilot_auth_token';

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const authService = {
  getToken() {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  },

  setToken(token) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  },

  clearToken() {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  },

  async signUp(account) {
    const response = await apiClient.post('/api/auth/signup', account);
    return response.data;
  },

  async signIn(credentials) {
    const response = await apiClient.post('/api/auth/login', credentials);
    return response.data;
  },

  getCurrentUser() {
    return apiClient.get('/api/auth/me');
  },

  async signOut() {
    try {
      await apiClient.post('/api/auth/logout');
    } finally {
      this.clearToken();
    }
  },
};

export const invoiceService = {
  async checkHealth() {
    try {
      const response = await apiClient.get('/api/health', { timeout: 3000 });
      const isHealthy = response.data?.status === 'ok';
      return {
        connected: isHealthy,
        status: isHealthy ? 'online' : 'offline',
        data: response.data,
      };
    } catch (error) {
      return {
        connected: false,
        status: 'offline',
        error: error?.message || 'Unable to reach FastAPI backend',
      };
    }
  },

  async uploadInvoice(file, invoice, onProgress) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('invoice', JSON.stringify(invoice));
    return apiClient.post('/api/invoices/upload', formData, {
      headers: { 'Content-Type': undefined },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percent);
        }
      },
    });
  },

  async processReceipts(files, options = {}, onProgress) {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    if (options.provider) {
      formData.append('provider', options.provider);
    }
    return apiClient.post('/api/invoices/process', formData, {
      headers: { 'Content-Type': undefined },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percent);
        }
      },
    });
  },

  async getInvoices(params = {}) {
    return apiClient.get('/api/invoices', { params });
  },

  async saveInvoice(invoiceId, invoice) {
    return apiClient.put(`/api/invoices/${encodeURIComponent(invoiceId)}`, invoice);
  },

  async deleteInvoice(invoiceId) {
    return apiClient.delete(`/api/invoices/${encodeURIComponent(invoiceId)}`);
  },

  async downloadInvoiceFile(invoiceId) {
    return apiClient.get(`/api/invoices/${encodeURIComponent(invoiceId)}/file`, {
      responseType: 'blob',
    });
  },

  async updateReviewDecision(invoiceId, decisionPayload) {
    return apiClient.post(`/api/invoices/${encodeURIComponent(invoiceId)}/review`, decisionPayload);
  },

  async generateInvoiceSummary(invoiceId, provider = null) {
    return apiClient.post(`/api/invoices/${encodeURIComponent(invoiceId)}/summary`, {
      provider: provider || null,
    });
  },

  async getAnalyticsSummary() {
    return apiClient.get('/api/analytics/summary');
  },

  async askFinancialAssistant(query, options = {}) {
    return apiClient.post('/api/assistant/query', {
      query,
      provider: options.provider || null,
      context: options.context || {},
    });
  },

  async getAiProviders() {
    return apiClient.get('/api/ai/providers');
  },

  async generateAiResponse(prompt, options = {}) {
    const payload = { prompt };
    if (options.provider) {
      payload.provider = options.provider;
    }
    if (options.systemPrompt) {
      payload.system_prompt = options.systemPrompt;
    }
    return apiClient.post('/api/ai/generate', payload);
  },

  async getSettings() {
    return apiClient.get('/api/settings');
  },

  async saveSettings(settings) {
    return apiClient.put('/api/settings', settings);
  },

  async saveAiKeys(payload) {
    return apiClient.post('/api/settings/ai-keys', payload);
  },

  async testAiKey(provider = 'gemini') {
    return apiClient.post('/api/settings/ai-keys/test', { provider });
  },

  async getAuditLogs() {
    return apiClient.get('/api/audit-logs');
  },

  async downloadReport(path, params = {}) {
    return apiClient.get(path, {
      params,
      responseType: 'blob',
    });
  },
};
