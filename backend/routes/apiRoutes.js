import { Router } from 'express';
import {
  getHealth,
  getDatabaseHealth,
  getGroqHealth,
  getHindsightHealth,
} from '../controllers/healthController.js';
import {
  listCustomers,
  createCustomer,
  createCustomerSchema,
  getCustomerById,
} from '../controllers/customersController.js';
import {
  listAgents,
  listTickets,
  createTicket,
  createTicketSchema,
  getTicketById,
  updateTicket,
  updateTicketSchema,
} from '../controllers/ticketsController.js';
import {
  handleChat,
  chatMessageSchema,
  compareMemoryModes,
  compareMemorySchema,
} from '../controllers/chatController.js';
import {
  listResolutions,
  createResolution,
  createResolutionSchema,
} from '../controllers/resolutionsController.js';
import {
  getMemoryInsights,
  getCustomerMemory,
  triggerCustomerReflect,
  reflectRequestSchema,
} from '../controllers/memoryController.js';
import { getAnalytics } from '../controllers/analyticsController.js';
import { validateBody } from '../middleware/errorHandler.js';
import { requireAdminIfConfigured } from '../middleware/authGuard.js';
import { seedSampleData } from '../database/seed.js';

const router = Router();

// Health & Configuration Status
router.get('/health', getHealth);
router.get('/health/database', getDatabaseHealth);
router.get('/health/groq', getGroqHealth);
router.get('/health/hindsight', getHindsightHealth);

// Support Agents
router.get('/agents', listAgents);

// Customers
router.get('/customers', listCustomers);
router.post('/customers', validateBody(createCustomerSchema), createCustomer);
router.get('/customers/:id', getCustomerById);

// Tickets
router.get('/tickets', listTickets);
router.post('/tickets', validateBody(createTicketSchema), createTicket);
router.get('/tickets/:id', getTicketById);
router.patch('/tickets/:id', validateBody(updateTicketSchema), updateTicket);

// AI Support Chat & Memory Comparison
router.post('/chat', validateBody(chatMessageSchema), handleChat);
router.post('/chat/compare', validateBody(compareMemorySchema), compareMemoryModes);

// Confirmed Resolution Outcomes
router.get('/resolutions', listResolutions);
router.post('/resolutions', validateBody(createResolutionSchema), createResolution);

// Hindsight Memory Insights
router.get('/memory/insights', getMemoryInsights);
router.get('/memory/:customerId', getCustomerMemory);
router.post(
  '/memory/:customerId/reflect',
  validateBody(reflectRequestSchema),
  triggerCustomerReflect
);

// Analytics
router.get('/analytics', getAnalytics);

// Sample Demo Data Seeder (clearly marked as sample data)
router.post('/demo/seed', requireAdminIfConfigured, async (req, res, next) => {
  try {
    const resetSample = Boolean(req.body?.reset);
    const result = await seedSampleData({ resetSample });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;

