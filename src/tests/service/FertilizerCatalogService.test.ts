import { describe, it, expect, vi } from 'vitest';
import mongoose from 'mongoose';
import { FertilizerCatalogService } from '../../service/FertilizerCatalogService.js';
import { STORE_FERTILIZERS } from '../../data/storeFertilizers.js';
import { IFertilizer } from '../../model/Fertilizer.js';
import { IDisease } from '../../model/Disease.js';

function createMockDbFertilizer(overrides: Partial<IFertilizer> = {}): IFertilizer {
  return {
    basicInfo: {
      name: 'Nitrogen Pro Plus',
      brand: 'AgroLab',
      manufacturer: 'AgroLab India',
      type: 'Liquid',
      description: 'High-nitrogen liquid fertilizer for rapid leaf greening.',
      image: 'dummy_image_url',
    },
    composition: {
      primaryNutrients: { nitrogen: 28, phosphorus: 5, potassium: 5 },
      secondaryNutrients: { calcium: 1, magnesium: 1, sulfur: 1 },
      microNutrients: {
        zinc: 0.1,
        boron: 0,
        iron: 0.2,
        copper: 0,
        manganese: 0.1,
        molybdenum: 0,
        chlorine: 0,
      },
    },
    safety: {
      storage: 'Cool dry place',
      shelfLifeMonths: 24,
      toxicity: 'Low',
      manufacturingDate: Date.now(),
    },
    pricing: {
      price: 650,
      currency: 'INR',
      packageWeight: '1L',
      availability: true,
    },
    ...overrides,
  } as unknown as IFertilizer;
}

describe('FertilizerCatalogService', () => {
  describe('getStoreCatalog', () => {
    it('returns all 20 static store fertilizers when no category is provided', () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
      });

      const catalog = service.getStoreCatalog();
      expect(catalog).toHaveLength(20);
      expect(catalog.some((f) => f.brandName === 'Plant Power')).toBe(true);
      expect(catalog.some((f) => f.brandName === 'Root Power')).toBe(true);
    });

    it('filters store fertilizers case-insensitively by category', () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
      });

      const liquid = service.getStoreCatalog('liquid fertilizers');
      expect(liquid.length).toBe(4);
      expect(liquid.every((item) => item.category === 'Liquid Fertilizers')).toBe(true);
    });

    it('returns empty array for an unknown category', () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
      });

      expect(service.getStoreCatalog('NonExistentCategory')).toEqual([]);
    });
  });

  describe('searchAvailableFertilizers - happy paths', () => {
    it('recommends foliar and liquid fertilizers for yellowing leaves / nutrient deficiency', async () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
        findDiseaseByPlantAndName: async () => null,
      });

      const res = await service.searchAvailableFertilizers({
        cause: 'Nitrogen deficiency',
        symptoms: 'yellowing lower leaves and slow growth',
        plantName: 'Tomato',
      });

      expect(res.available).toBe(true);
      expect(res.directTreatmentMatch).toBe(true);
      expect(res.matchType).toBe('direct_match');
      expect(res.recommendedFertilizers.length).toBeGreaterThanOrEqual(3);
      expect(res.storeCatalogSummary).toHaveLength(STORE_FERTILIZERS.length);

      const names = res.recommendedFertilizers.map((f) => f.name);
      expect(names.some((n) => ['Aqua Feed', 'Liquid Green', 'Green Drops', 'GrowMax', 'Plant Power'].includes(n))).toBe(true);
    });

    it('recommends root-focused fertilizers for weak roots and poor nutrient absorption', async () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
        findDiseaseByPlantAndName: async () => null,
      });

      const res = await service.searchAvailableFertilizers({
        cause: 'Weak root system',
        symptoms: 'wilting and poor nutrient absorption',
      });

      expect(res.available).toBe(true);
      expect(res.directTreatmentMatch).toBe(true);
      const names = res.recommendedFertilizers.map((f) => f.name);
      expect(names[0]).toBe('Root Power');
      expect(names.some((n) => n === 'Soil Boost' || n === 'Nature Rich')).toBe(true);
    });

    it('recommends bloom fertilizers for flowering issues', async () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
        findDiseaseByPlantAndName: async () => null,
      });

      const res = await service.searchAvailableFertilizers({
        cause: 'Poor flowering and bud drop',
      });

      expect(res.available).toBe(true);
      const names = res.recommendedFertilizers.map((f) => f.name);
      expect(names).toEqual(expect.arrayContaining(['Organic Bloom', 'Bloom Boost', 'Bloom Pro']));
    });

    it('enriches search using DiseaseRepository metadata and matches DB nutrient composition', async () => {
      const mockDiseaseId = new mongoose.Types.ObjectId().toString();
      const mockDisease = {
        _id: mockDiseaseId,
        name: 'Nitrogen Chlorosis',
        type: 'NutrientDeficiency',
        deficiencyType: 'Nitrogen',
      } as unknown as IDisease;

      const dbFert = createMockDbFertilizer();
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [dbFert],
        findDiseaseById: async (id) => (id === mockDiseaseId ? mockDisease : null),
      });

      const res = await service.searchAvailableFertilizers({
        diseaseId: mockDiseaseId,
        symptoms: 'pale leaves',
      });

      expect(res.available).toBe(true);
      expect(res.directTreatmentMatch).toBe(true);
      expect(res.diseaseContext?.deficiencyType).toBe('Nitrogen');
      expect(res.recommendedFertilizers[0].name).toBe('Nitrogen Pro Plus');
      expect(res.recommendedFertilizers[0].source).toBe('database');
      expect(res.recommendedFertilizers[0].matchReason).toContain('Nitrogen');
    });
  });

  describe('searchAvailableFertilizers - pathogen causes & non-matches', () => {
    it('flags fungal diseases as supportive recovery only and prioritizes gentle organic/soil/root options', async () => {
      const mockDisease = {
        name: 'Early Blight',
        type: 'Fungal',
        deficiencyType: 'None',
      } as unknown as IDisease;

      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
        findDiseaseByPlantAndName: async () => mockDisease,
      });

      const res = await service.searchAvailableFertilizers({
        plantName: 'Potato',
        diseaseName: 'Early Blight',
        symptoms: 'dark concentric spots on lower leaves',
      });

      expect(res.available).toBe(true);
      expect(res.directTreatmentMatch).toBe(false);
      expect(res.matchType).toBe('supportive_recovery');
      expect(res.guidance).toContain('do NOT cure');
      expect(res.recommendedFertilizers.length).toBeGreaterThanOrEqual(2);
    });

    it('returns no_match when user specifically asks for a fungicide or chemical pesticide', async () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
      });

      const res = await service.searchAvailableFertilizers({
        query: 'copper oxychloride fungicide spray',
      });

      expect(res.available).toBe(false);
      expect(res.directTreatmentMatch).toBe(false);
      expect(res.matchType).toBe('no_match');
      expect(res.recommendedFertilizers).toEqual([]);
    });

    it('returns no_match for completely unrecognized query terms', async () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
      });

      const res = await service.searchAvailableFertilizers({
        query: 'quantum teleportation module',
      });

      expect(res.available).toBe(false);
      expect(res.matchType).toBe('no_match');
      expect(res.recommendedFertilizers).toEqual([]);
    });
  });

  describe('boundary, filtering, deduplication, and error handling', () => {
    it('supports browse mode when no search text is given and clamps limit boundaries', async () => {
      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [],
      });

      const minRes = await service.searchAvailableFertilizers({ limit: 0 });
      expect(minRes.matchType).toBe('catalog_browse');
      expect(minRes.recommendedFertilizers).toHaveLength(1);

      const maxRes = await service.searchAvailableFertilizers({ limit: 999 });
      expect(maxRes.recommendedFertilizers).toHaveLength(20);

      const stringLimitRes = await service.searchAvailableFertilizers({ limit: '3' as unknown as number });
      expect(stringLimitRes.recommendedFertilizers).toHaveLength(3);
    });

    it('ignores unavailable DB fertilizers and deduplicates identical names', async () => {
      const unavailableDb = createMockDbFertilizer({
        basicInfo: {
          name: 'Unavailable Gold',
          brand: 'AgroLab',
          manufacturer: 'AgroLab',
          type: 'Liquid',
          description: 'Nitrogen liquid fertilizer',
          image: 'x',
        },
        pricing: { price: 200, currency: 'INR', packageWeight: '1kg', availability: false },
      });
      const duplicateStoreName = createMockDbFertilizer({
        basicInfo: {
          name: 'Aqua Feed',
          brand: 'NatureCare',
          manufacturer: 'NatureCare Pvt. Ltd.',
          type: 'Liquid',
          description: 'Fast-acting nitrogen liquid feed for yellowing leaves',
          image: 'x',
        },
      });

      const service = new FertilizerCatalogService({
        findAllDbFertilizers: async () => [unavailableDb, duplicateStoreName],
      });

      const res = await service.searchAvailableFertilizers({
        cause: 'Nitrogen deficiency',
        symptoms: 'yellowing leaves',
        limit: 20,
      });

      const names = res.recommendedFertilizers.map((f) => f.name);
      expect(names).not.toContain('Unavailable Gold');
      expect(names.filter((n) => n === 'Aqua Feed')).toHaveLength(1);
    });

    it('falls back gracefully to Store catalog when database queries fail', async () => {
      const findAllDbFertilizers = vi.fn().mockRejectedValue(new Error('Mongo network timeout'));
      const findDiseaseByPlantAndName = vi.fn().mockRejectedValue(new Error('Disease lookup timeout'));

      const service = new FertilizerCatalogService({
        findAllDbFertilizers,
        findDiseaseByPlantAndName,
      });

      const res = await service.searchAvailableFertilizers({
        plantName: 'Tomato',
        diseaseName: 'Yellowing leaves',
        symptoms: 'pale foliage',
      });

      expect(res.available).toBe(true);
      expect(res.recommendedFertilizers.length).toBeGreaterThan(0);
      expect(res.databaseWarning).toContain('Disease lookup timeout');
      expect(res.databaseWarning).toContain('Mongo network timeout');
    });
  });
});
