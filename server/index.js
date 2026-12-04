import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { initDatabase } from './db.js';

import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import categoriesRoutes from './routes/categories.js';
import productsRoutes from './routes/products.js';
import inventoryRoutes from './routes/inventory.js';
import stockInwardRoutes from './routes/stockInward.js';
import stockOutwardRoutes from './routes/stockOutward.js';
import suppliersRoutes from './routes/suppliers.js';
import customersRoutes from './routes/customers.js';
import staffRoutes from './routes/staff.js';
import reportsRoutes from './routes/reports.js';
import notificationsRoutes from './routes/notifications.js';
import settingsRoutes from './routes/settings.js';
import dealsRoutes from './routes/deals.js';
import accountsRoutes from './routes/accounts.js';
import ordersRoutes from './routes/orders.js';
import approvalsRoutes from './routes/approvals.js';

if (fs.existsSync(path.resolve('.env'))) {
  process.loadEnvFile(path.resolve('.env'));
}

initDatabase();

const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
  : true;

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.use('/uploads', express.static(path.resolve('uploads')));

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/stock-inward', stockInwardRoutes);
app.use('/api/stock-outward', stockOutwardRoutes);
app.use('/api/suppliers', suppliersRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/deals', dealsRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/approvals', approvalsRoutes);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Serve built React app if dist exists
const distDir = path.resolve('dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Global error handler (including Multer upload errors)
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 400).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`Warehouse Inventory server running on http://localhost:${PORT}`);
});
