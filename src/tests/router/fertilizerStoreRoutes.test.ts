import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';

const { mockGetStoreCatalog, mockSearchAvailableFertilizers } = vi.hoisted(() => ({
  mockGetStoreCatalog: vi.fn(),
  mockSearchAvailableFertilizers: vi.fn(),
}));

vi.mock('../../service/FertilizerCatalogService.js', () => ({
  fertilizerCatalogService: {
    getStoreCatalog: mockGetStoreCatalog,
    searchAvailableFertilizers: mockSearchAvailableFertilizers,
  },
}));

vi.mock('../../service/FertilizerService.js', () => ({
  fertilizerService: {
    bulkIntake: vi.fn(),
    addImage: vi.fn(),
    createFertilizer: vi.fn(),
    getFertilizerById: vi.fn().mockResolvedValue(null),
    getAllFertilizers: vi.fn().mockResolvedValue([]),
    updateFertilizer: vi.fn(),
    deleteFertilizer: vi.fn(),
  },
}));

import fertilizerRoutes from '../../router/fertilizerRoutes.js';

const app = express();
app.use(express.json());
app.use('/api/fertilizers', fertilizerRoutes);

describe('Fertilizer Store & Search Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/fertilizers/store', () => {
    it('returns store catalog items and count with 200', async () => {
      mockGetStoreCatalog.mockReturnValue([
        { catalogId: 'store-1', brandName: 'Plant Power', category: 'Organic Fertilizers', price: 399 },
      ]);

      const res = await request(app).get('/api/fertilizers/store');

      expect(res.status).toBe(200);
      expect(res.body.count).toBe(1);
      expect(res.body.data[0].brandName).toBe('Plant Power');
      expect(mockGetStoreCatalog).toHaveBeenCalledWith(undefined);
    });

    it('passes category query parameter to catalog service', async () => {
      mockGetStoreCatalog.mockReturnValue([]);

      const res = await request(app).get('/api/fertilizers/store?category=Liquid%20Fertilizers');

      expect(res.status).toBe(200);
      expect(mockGetStoreCatalog).toHaveBeenCalledWith('Liquid Fertilizers');
    });

    it('returns 500 when catalog service throws', async () => {
      mockGetStoreCatalog.mockImplementation(() => {
        throw new Error('Catalog read failure');
      });

      const res = await request(app).get('/api/fertilizers/store');

      expect(res.status).toBe(500);
      expect(res.body.error).toBe('Catalog read failure');
    });
  });

  describe('GET /api/fertilizers/search', () => {
    it('forwards search parameters and returns 200', async () => {
      mockSearchAvailableFertilizers.mockResolvedValue({
        available: true,
        directTreatmentMatch: true,
        matchType: 'direct_match',
        recommendedFertilizers: [{ name: 'Aqua Feed' }],
      });

      const res = await request(app).get(
        '/api/fertilizers/search?cause=Nitrogen%20deficiency&symptoms=yellow%20leaves&limit=3'
      );

      expect(res.status).toBe(200);
      expect(res.body.available).toBe(true);
      expect(mockSearchAvailableFertilizers).toHaveBeenCalledWith({
        cause: 'Nitrogen deficiency',
        symptoms: 'yellow leaves',
        plantName: undefined,
        diseaseName: undefined,
        diseaseType: undefined,
        deficiencyType: undefined,
        category: undefined,
        query: undefined,
        limit: 3,
      });
    });

    it('returns 400 when limit query parameter is not a valid number', async () => {
      const res = await request(app).get('/api/fertilizers/search?limit=abc');

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('limit must be a valid number');
      expect(mockSearchAvailableFertilizers).not.toHaveBeenCalled();
    });

    it('returns 500 when search fails', async () => {
      mockSearchAvailableFertilizers.mockRejectedValue(new Error('Search engine error'));

      const res = await request(app).get('/api/fertilizers/search?cause=blight');

      expect(res.status).toBe(500);
      expect(res.body.error).toBe('Search engine error');
    });
  });
});
