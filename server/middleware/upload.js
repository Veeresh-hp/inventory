import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';

const UPLOAD_ROOT = path.resolve('uploads');
const PRODUCTS_DIR = path.join(UPLOAD_ROOT, 'products');
const COMPANY_DIR = path.join(UPLOAD_ROOT, 'company');

for (const dir of [UPLOAD_ROOT, PRODUCTS_DIR, COMPANY_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function createStorage(targetDir) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, targetDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      const safeName = `${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
      cb(null, safeName);
    },
  });
}

function imageFilter(_req, file, cb) {
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
  if (!allowed.includes(file.mimetype)) {
    return cb(new Error('Only image files (JPG, PNG, WEBP, GIF, SVG) are allowed.'));
  }
  cb(null, true);
}

export const uploadProductImage = multer({
  storage: createStorage(PRODUCTS_DIR),
  fileFilter: imageFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

export const uploadCompanyLogo = multer({
  storage: createStorage(COMPANY_DIR),
  fileFilter: imageFilter,
  limits: { fileSize: 3 * 1024 * 1024 },
});
