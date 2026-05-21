import { GoogleGenerativeAI } from '@google/generative-ai';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
  throw new Error('GEMINI_API_KEY not found in .env file');
}

const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

// gemini-2.0-flash: 1500 requests/day on free tier (vs 20 for gemini-2.5-flash)
export const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });