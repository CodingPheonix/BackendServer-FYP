import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';

const {
  mockGetInstance,
  mockProcessRetrieval,
  mockSearchAvailableFertilizers,
  mockAddSessionSuggestions,
} = vi.hoisted(() => ({
  mockGetInstance: vi.fn(),
  mockProcessRetrieval: vi.fn(),
  mockSearchAvailableFertilizers: vi.fn(),
  mockAddSessionSuggestions: vi.fn(),
}));

vi.mock('../../runtime/Runtime.js', () => ({
  Runtime: {
    getInstance: mockGetInstance,
  },
}));

vi.mock('../../service/RetrievalService.js', () => ({
  retrievalService: {
    processRetrieval: mockProcessRetrieval,
  },
}));

vi.mock('../../service/FertilizerCatalogService.js', () => ({
  fertilizerCatalogService: {
    searchAvailableFertilizers: mockSearchAvailableFertilizers,
  },
}));

vi.mock('../../service/runtimeService.js', () => ({
  runtimeService: {
    addSessionSuggestions: mockAddSessionSuggestions,
  },
}));

import liveToolsRouter from '../../router/liveToolsRouter.js';

const app = express();
app.use(express.json());
app.use('/api/live/tools', liveToolsRouter);

describe('POST /api/live/tools/execute', () => {
  const mockRuntime = {
    getPlantDetails: vi.fn(() => ({
      cropId: 'crop-1',
      cropName: 'Tomato',
      diseaseId: 'disease-1',
      diseaseName: 'Early Blight',
    })),
    getDiseaseName: vi.fn(() => 'Early Blight'),
    getRagDetails: vi.fn(() => ({ queries: ['q'], context: 'Stored context', retrievedAt: new Date() })),
    setRagDetails: vi.fn(),
    getPastSessions: vi.fn(() => []),
    addSuggestions: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetInstance.mockResolvedValue(mockRuntime);
  });

  it('executes search_fertilizers enriched with runtime plant and disease details', async () => {
    const searchOutput = {
      available: true,
      directTreatmentMatch: false,
      matchType: 'supportive_recovery',
      recommendedFertilizers: [{ name: 'Nature Rich' }, { name: 'Pure Grow' }],
    };
    mockSearchAvailableFertilizers.mockResolvedValue(searchOutput);

    const res = await request(app)
      .post('/api/live/tools/execute')
      .send({
        name: 'search_fertilizers',
        args: { cause: 'Early Blight', symptoms: 'yellow spots' },
        userId: 'user-1',
        sessionId: 'sess-1',
      });

    expect(res.status).toBe(200);
    expect(res.body.result).toEqual(searchOutput);
    expect(mockGetInstance).toHaveBeenCalledWith('user-1', 'sess-1');
    expect(mockSearchAvailableFertilizers).toHaveBeenCalledWith({
      cause: 'Early Blight',
      symptoms: 'yellow spots',
      plantName: 'Tomato',
      diseaseName: 'Early Blight',
      diseaseId: 'disease-1',
      diseaseType: undefined,
      deficiencyType: undefined,
      category: undefined,
      query: undefined,
      limit: undefined,
    });
  });

  it('prefers explicit plantName and diseaseName args when provided to search_fertilizers', async () => {
    mockSearchAvailableFertilizers.mockResolvedValue({ available: true, recommendedFertilizers: [] });

    const res = await request(app)
      .post('/api/live/tools/execute')
      .send({
        name: 'search_fertilizers',
        args: { plantName: 'Potato', diseaseName: 'Nitrogen Deficiency', limit: 2 },
        userId: 'user-1',
        sessionId: 'sess-1',
      });

    expect(res.status).toBe(200);
    expect(mockSearchAvailableFertilizers).toHaveBeenCalledWith(
      expect.objectContaining({
        plantName: 'Potato',
        diseaseName: 'Nitrogen Deficiency',
        limit: 2,
      })
    );
  });

  it('synchronizes in-memory Runtime RAG details during perform_rag_search', async () => {
    mockProcessRetrieval.mockResolvedValue('Prune affected lower leaves and apply copper-free sanitation.');

    const res = await request(app)
      .post('/api/live/tools/execute')
      .send({
        name: 'perform_rag_search',
        args: { query: 'Tomato Early Blight immediate aid' },
        userId: 'user-1',
        sessionId: 'sess-1',
      });

    expect(res.status).toBe(200);
    expect(res.body.result.status).toBe('success');
    expect(res.body.result.context).toBe('Prune affected lower leaves and apply copper-free sanitation.');
    expect(mockRuntime.setRagDetails).toHaveBeenCalledWith(
      expect.objectContaining({
        queries: ['Tomato Early Blight immediate aid'],
        context: 'Prune affected lower leaves and apply copper-free sanitation.',
      })
    );
  });

  it('returns 400 when userId or sessionId is missing', async () => {
    const res = await request(app)
      .post('/api/live/tools/execute')
      .send({
        name: 'fetch_plant_details',
        args: {},
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('userId and sessionId are required');
  });

  it('returns an unknown tool error payload for unrecognized tool names', async () => {
    const res = await request(app)
      .post('/api/live/tools/execute')
      .send({
        name: 'non_existent_tool',
        args: {},
        userId: 'user-1',
        sessionId: 'sess-1',
      });

    expect(res.status).toBe(200);
    expect(res.body.result).toEqual({ error: 'Unknown tool: non_existent_tool' });
  });

  it('returns 500 when tool execution throws an unexpected error', async () => {
    mockSearchAvailableFertilizers.mockRejectedValue(new Error('Unexpected catalog failure'));

    const res = await request(app)
      .post('/api/live/tools/execute')
      .send({
        name: 'search_fertilizers',
        args: { cause: 'yellowing' },
        userId: 'user-1',
        sessionId: 'sess-1',
      });

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Unexpected catalog failure');
  });
});
