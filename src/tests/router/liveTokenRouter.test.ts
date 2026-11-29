import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';

const { mockCreateAuthToken } = vi.hoisted(() => ({
  mockCreateAuthToken: vi.fn(),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    authTokens = {
      create: mockCreateAuthToken,
    };
  },
}));

import liveTokenRouter from '../../router/liveTokenRouter.js';

const app = express();
app.use(express.json());
app.use('/api/live', liveTokenRouter);

describe('liveTokenRouter (/api/live)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.GOOGLE_API_KEY = 'test-api-key';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('GET /api/live/config', () => {
    it('returns videoDetection=true when VIDEO_DETECTION is "true"', async () => {
      process.env.VIDEO_DETECTION = 'true';

      const res = await request(app).get('/api/live/config');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ videoDetection: true, rawDefined: true });
    });

    it('returns videoDetection=false when VIDEO_DETECTION is "false"', async () => {
      process.env.VIDEO_DETECTION = 'false';

      const res = await request(app).get('/api/live/config');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ videoDetection: false, rawDefined: true });
    });

    it('returns videoDetection=false and rawDefined=false when VIDEO_DETECTION is absent', async () => {
      delete process.env.VIDEO_DETECTION;

      const res = await request(app).get('/api/live/config');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ videoDetection: false, rawDefined: false });
    });
  });

  describe('POST /api/live/token', () => {
    it('returns visionSystemPrompt when mode is vision_scan', async () => {
      mockCreateAuthToken.mockResolvedValue({ name: 'authTokens/vision-token-1' });

      const res = await request(app).post('/api/live/token').send({
        userId: 'user-1',
        mode: 'vision_scan',
      });

      expect(res.status).toBe(200);
      expect(res.body.token).toBe('authTokens/vision-token-1');
      expect(res.body.mode).toBe('vision_scan');
      expect(res.body.systemPrompt).toContain('Potato');
      expect(res.body.systemPrompt).toContain('Early Blight');
      expect(res.body.systemPrompt).toContain('Late Blight');
      expect(res.body.systemPrompt).toContain('out of scope');
      expect(res.body.systemPrompt).toContain('submit_plant_disease_identification');
    });

    it('returns consultation systemPrompt by default', async () => {
      mockCreateAuthToken.mockResolvedValue({ name: 'authTokens/consult-token-1' });

      const res = await request(app).post('/api/live/token').send({
        userId: 'user-1',
        sessionId: 'sess-1',
      });

      expect(res.status).toBe(200);
      expect(res.body.token).toBe('authTokens/consult-token-1');
      expect(res.body.mode).toBe('consultation');
      expect(res.body.systemPrompt).toContain('search_fertilizers');
    });

    it('returns 500 when GOOGLE_API_KEY is missing', async () => {
      delete process.env.GOOGLE_API_KEY;

      const res = await request(app).post('/api/live/token').send({ mode: 'vision_scan' });

      expect(res.status).toBe(500);
      expect(res.body.error).toContain('GOOGLE_API_KEY');
    });
  });
});
