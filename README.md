# Warehouse Inventory & Procurement Management Website

A modern, responsive Warehouse Inventory & Procurement Management System built with **React**, **Tailwind CSS**, **Node.js**, **Express**, and **SQLite** (with **SerpApi** integration for live e-commerce price comparison).

## Features

- **Dynamic User Accounts & Roles**: Centralized Admin-controlled user management supporting **Admin** (full control, order placement & allocation, purchase approvals), **Manager** (stock verification, vendor & e-commerce price comparison, receiving stock, exact-quantity dispatch), and **Staff** (warehouse inward/outward & inventory viewing), with customizable permissions and per-user activity logs.
- **Admin Dashboard**: Live summary cards, Stock Inward vs Outward chart, low-stock alerts with 1-click Best Deals finder, recent orders queue, recent stock activities, and personal activity log.
- **Product & Category Management**: Full CRUD, SKU uniqueness, product image upload, search, and category/status filtering.
- **Stock Inward, Stock Outward & Inventory**: Atomic transactions preventing negative inventory and duplicate invoice/reference numbers, with automatic `In Stock` / `Low Stock` / `Out of Stock` status updates.
- **Procurement & Price Comparison Workflow**: Order placement → Admin order allocation to specific Manager → automatic stock check → side-by-side Vendor & live E-Commerce (SerpApi) price comparison report → Admin approval/rejection → approved stock receipt → exact-quantity dispatch to Admin.
- **Reports, Notifications & Settings**: Total Product, Current Stock, Stock Inward, Stock Outward, and Low Stock reports with Excel, PDF, and Print support; user-scoped notifications; company branding & currency (`₹`) settings.

## Local Setup

1. Copy `.env.example` to `.env` and fill in your `SERPAPI_KEY` and `JWT_SECRET`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build frontend:
   ```bash
   npm run build
   ```
4. Start server:
   ```bash
   npm start
   ```
   Open `http://localhost:3000` (or run `npm run dev` for Vite on `http://localhost:5173`).

## Default Starter Credentials

- **Admin**: `admin@warehouse.in` (or `admin`) / `admin123`
- **Manager**: `manager@warehouse.in` (or `manager`) / `manager123`
- **Staff**: `staff@warehouse.in` (or `staff`) / `staff123`

## Deployment Guide (Vercel + Render + Supabase)

- **Vercel (Frontend)**: Deploy the React/Vite app (`Build Command: npm run build`, `Output Directory: dist`) with environment variable `VITE_API_URL=https://your-render-backend.onrender.com`.
- **Render (Backend)**: Deploy the Express API (`Start Command: node server/index.js`) with `SERPAPI_KEY`, `JWT_SECRET`, and `CORS_ORIGIN=https://your-vercel-app.vercel.app`.
- **Database Persistence (Important)**: This repository currently uses local SQLite (`data/warehouse.db` via `node:sqlite`) and local disk uploads (`uploads/`). For production persistence on free Render instances, migrate `server/db.js` to **Supabase (PostgreSQL)** and **Supabase Storage**, or mount a paid Render Persistent Disk at `/app/data` and `/app/uploads`.
