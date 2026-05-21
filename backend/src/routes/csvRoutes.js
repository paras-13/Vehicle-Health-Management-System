import express from 'express'
import multer from 'multer'
import { uploadCsv } from '../controllers/csvController.js';

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (req, file, cb) => {
    if (!file.originalname.endsWith('.csv')) {
      return cb(new Error('Only CSV files are allowed.'), false);
    }
    cb(null, true);
  },
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max
  },
});

router.post('/upload-csv', upload.single('file'), uploadCsv);

export default router;
