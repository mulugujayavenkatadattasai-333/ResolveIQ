import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function extractApiError(err, fallback = 'Request failed') {
  if (err?.response?.data?.error) {
    return err.response.data.error;
  }
  if (err?.message) {
    return err.message;
  }
  return fallback;
}

export const resolveApi = {
  getHealth: (refresh = false) =>
    api.get('/health', { params: refresh ? { refresh: 'true' } : {} }).then((r) => r.data),
  getDatabaseHealth: () => api.get('/health/database').then((r) => r.data),
  getGroqHealth: (refresh = false) =>
    api.get('/health/groq', { params: refresh ? { refresh: 'true' } : {} }).then((r) => r.data),
  getHindsightHealth: () => api.get('/health/hindsight').then((r) => r.data),
  getAgents: () => api.get('/agents').then((r) => r.data),

  // Customers
  getCustomers: (params) => api.get('/customers', { params }).then((r) => r.data),
  createCustomer: (payload) => api.post('/customers', payload).then((r) => r.data),
  getCustomer: (id) => api.get(`/customers/${id}`).then((r) => r.data),

  // Tickets
  getTickets: (params) => api.get('/tickets', { params }).then((r) => r.data),
  createTicket: (payload) => api.post('/tickets', payload).then((r) => r.data),
  getTicket: (id) => api.get(`/tickets/${id}`).then((r) => r.data),
  updateTicket: (id, payload) => api.patch(`/tickets/${id}`, payload).then((r) => r.data),

  // Chat & Comparison
  sendChat: (payload) => api.post('/chat', payload).then((r) => r.data),
  compareMemory: (payload) => api.post('/chat/compare', payload).then((r) => r.data),

  // Resolutions
  getResolutions: (params) => api.get('/resolutions', { params }).then((r) => r.data),
  createResolution: (payload) => api.post('/resolutions', payload).then((r) => r.data),

  // Memory Insights
  getMemoryInsights: () => api.get('/memory/insights').then((r) => r.data),
  getCustomerMemory: (customerId, params) =>
    api.get(`/memory/${customerId}`, { params }).then((r) => r.data),
  reflectCustomerMemory: (customerId, payload) =>
    api.post(`/memory/${customerId}/reflect`, payload).then((r) => r.data),

  // Analytics
  getAnalytics: (params) => api.get('/analytics', { params }).then((r) => r.data),

  // Demo Seed
  seedDemo: (reset = false) => api.post('/demo/seed', { reset }).then((r) => r.data),
};

