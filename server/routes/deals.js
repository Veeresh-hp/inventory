import express from 'express';
import { db } from '../db.js';
import { requirePermission, requireAuth } from '../middleware/auth.js';

const router = express.Router();

// 10-minute in-memory cache keyed by `${productId}|${gl}|${query}`
const dealsCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

function currencyToCountry(currency) {
  switch (currency) {
    case '$':
      return 'us';
    case '£':
      return 'uk';
    case '€':
      return 'de';
    default:
      return 'in';
  }
}

router.get('/:productId', requireAuth, requirePermission('can_compare_prices'), async (req, res) => {
  const productId = Number(req.params.productId);
  const customQuery = String(req.query.q || '').trim();
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

  const product = db
    .prepare(`
      SELECT
        p.*,
        c.name AS category_name,
        COALESCE(i.stock_status, 'Out of Stock') AS stock_status,
        COALESCE(i.total_stock, p.available_quantity) AS total_stock
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN inventory i ON i.product_id = p.id
      WHERE p.id = ?
    `)
    .get(productId);

  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const settings = db.prepare('SELECT currency FROM settings WHERE id = 1').get();
  const gl = currencyToCountry(settings?.currency || '₹');
  const searchQuery = customQuery || product.name;

  // 1. Internal Vendors: Past suppliers for this product + all registered suppliers
  const pastVendorRows = db
    .prepare(`
      SELECT
        si.supplier_id,
        si.supplier_name,
        MIN(si.purchase_price) AS lowest_price,
        AVG(si.purchase_price) AS avg_price,
        (
          SELECT si2.purchase_price
          FROM stock_inward si2
          WHERE si2.product_id = ? AND si2.supplier_name = si.supplier_name
          ORDER BY si2.received_date DESC, si2.id DESC
          LIMIT 1
        ) AS last_price,
        SUM(si.quantity) AS total_supplied,
        MAX(si.received_date) AS last_received_date,
        COUNT(*) AS order_count,
        s.company_name,
        s.phone,
        s.email,
        s.address
      FROM stock_inward si
      LEFT JOIN suppliers s ON s.id = si.supplier_id
      WHERE si.product_id = ?
      GROUP BY si.supplier_name
      ORDER BY lowest_price ASC
    `)
    .all(productId, productId);

  const registeredSuppliers = db
    .prepare('SELECT * FROM suppliers ORDER BY supplier_name ASC')
    .all();

  const seenSupplierIds = new Set(
    pastVendorRows.map((v) => v.supplier_id).filter(Boolean)
  );
  const seenSupplierNames = new Set(
    pastVendorRows.map((v) => v.supplier_name.toLowerCase())
  );

  const pastVendors = pastVendorRows.map((v) => ({
    id: v.supplier_id || `hist-${v.supplier_name}`,
    supplier_id: v.supplier_id,
    supplier_name: v.supplier_name,
    company_name: v.company_name || '',
    phone: v.phone || '',
    email: v.email || '',
    address: v.address || '',
    has_supplied_before: true,
    last_price: Number(v.last_price) || 0,
    lowest_price: Number(v.lowest_price) || 0,
    avg_price: Number(v.avg_price) || 0,
    total_supplied: Number(v.total_supplied) || 0,
    order_count: Number(v.order_count) || 0,
    last_received_date: v.last_received_date,
    savings_vs_current:
      product.purchase_price > 0
        ? Number((product.purchase_price - Number(v.lowest_price)).toFixed(2))
        : 0,
  }));

  const otherVendors = registeredSuppliers
    .filter((s) => {
      if (seenSupplierIds.has(s.id)) return false;
      const fullLabel = s.company_name
        ? `${s.supplier_name} (${s.company_name})`.toLowerCase()
        : s.supplier_name.toLowerCase();
      return (
        !seenSupplierNames.has(s.supplier_name.toLowerCase()) &&
        !seenSupplierNames.has(fullLabel)
      );
    })
    .map((s) => ({
      id: s.id,
      supplier_id: s.id,
      supplier_name: s.supplier_name,
      company_name: s.company_name || '',
      phone: s.phone || '',
      email: s.email || '',
      address: s.address || '',
      has_supplied_before: false,
      last_price: null,
      lowest_price: null,
      avg_price: null,
      total_supplied: 0,
      order_count: 0,
      last_received_date: null,
      savings_vs_current: 0,
    }));

  const vendors = [...pastVendors, ...otherVendors];
  const bestVendorDeal =
    pastVendors.length > 0
      ? pastVendors.reduce((best, cur) =>
          cur.lowest_price < best.lowest_price ? cur : best
        )
      : null;

  // 2. Live E-Commerce Market Deals via SerpApi
  const apiKey = process.env.SERPAPI_KEY;
  const cacheKey = `${productId}|${gl}|${searchQuery.toLowerCase()}`;
  let ecommerceDeals = [];
  let serpError = null;
  let fromCache = false;

  const cached = dealsCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    ecommerceDeals = cached.deals;
    fromCache = true;
  } else if (!apiKey) {
    serpError = 'SerpApi key is not configured on the server.';
  } else {
    try {
      const url = new URL('https://serpapi.com/search.json');
      url.searchParams.set('engine', 'google_shopping');
      url.searchParams.set('q', searchQuery);
      url.searchParams.set('gl', gl);
      url.searchParams.set('hl', 'en');
      url.searchParams.set('api_key', apiKey);

      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      const data = await response.json();

      if (!response.ok || data.error) {
        serpError = data.error || `SerpApi returned status ${response.status}`;
      } else {
        const rawResults = Array.isArray(data.shopping_results)
          ? data.shopping_results
          : [];

        ecommerceDeals = rawResults
          .filter((item) => typeof item.extracted_price === 'number' && item.extracted_price > 0)
          .slice(0, 24)
          .map((item, idx) => {
            const dealPrice = Number(item.extracted_price);
            const basePrice = Number(product.purchase_price) || 0;
            const savings = basePrice > 0 ? Number((basePrice - dealPrice).toFixed(2)) : 0;
            const savingsPercent =
              basePrice > 0 ? Number(((savings / basePrice) * 100).toFixed(1)) : 0;

            return {
              id: item.product_id || `serp-${idx}`,
              position: item.position || idx + 1,
              title: item.title || searchQuery,
              source: item.source || 'Online Store',
              source_icon: item.source_icon || '',
              price: item.price || `${settings?.currency || '₹'}${dealPrice}`,
              extracted_price: dealPrice,
              old_price: item.old_price || '',
              tag: item.tag || '',
              rating: item.rating || null,
              reviews: item.reviews || null,
              delivery: item.delivery || '',
              thumbnail: item.thumbnail || item.serpapi_thumbnail || '',
              link: item.link || item.product_link || '',
              multiple_sources: Boolean(item.multiple_sources),
              savings_vs_current: savings,
              savings_percent: savingsPercent,
            };
          })
          .sort((a, b) => a.extracted_price - b.extracted_price);

        dealsCache.set(cacheKey, {
          deals: ecommerceDeals,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
      }
    } catch (err) {
      serpError = err.message || 'Failed to fetch live e-commerce deals.';
    }
  }

  const bestMarketDeal = ecommerceDeals.length > 0 ? ecommerceDeals[0] : null;
  const recommendedReorderQty = Math.max(
    (Number(product.minimum_stock_level) || 5) * 2 - (Number(product.available_quantity) || 0),
    10
  );

  res.json({
    product,
    searchQuery,
    gl,
    recommendedReorderQty,
    vendors,
    bestVendorDeal,
    ecommerceDeals,
    bestMarketDeal,
    serpError,
    fromCache,
  });
});

export default router;
