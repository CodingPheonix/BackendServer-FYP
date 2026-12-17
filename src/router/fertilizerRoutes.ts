import { Router } from 'express';
import { fertilizerService } from '../service/FertilizerService.js';
import { fertilizerCatalogService } from '../service/FertilizerCatalogService.js';
import { IFertilizer } from '../model/Fertilizer.js';

const router = Router();

// 1. Bulk data intake
router.post('/bulk', async (req, res) => {
  try {
    const fertilizers: Partial<IFertilizer>[] = req.body;
    if (!Array.isArray(fertilizers)) {
      res.status(400).json({ error: 'Expected an array of fertilizers' });
      return;
    }

    const result = await fertilizerService.bulkIntake(fertilizers);
    res.status(201).json({ message: 'Bulk intake successful', count: result.length, data: result });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Add image
router.patch('/:id/image', async (req, res) => {
  try {
    const { id } = req.params;
    const { imageUrl } = req.body as { imageUrl: string };

    if (!imageUrl) {
      res.status(400).json({ error: 'imageUrl is required' });
      return;
    }

    const updatedFertilizer = await fertilizerService.addImage(id, imageUrl);
    res.status(200).json({ message: 'Image added successfully', data: updatedFertilizer });
  } catch (error: any) {
    if (error.message === 'Fertilizer not found') {
      res.status(404).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: error.message });
  }
});

// 3. Store catalog & search endpoints (must be before /:id)
router.get('/store', (req, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const fertilizers = fertilizerCatalogService.getStoreCatalog(category);
    res.status(200).json({ count: fertilizers.length, data: fertilizers });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/search', async (req, res) => {
  try {
    const parsedLimit =
      typeof req.query.limit === 'string' && req.query.limit.trim() !== ''
        ? Number(req.query.limit)
        : undefined;

    if (parsedLimit !== undefined && Number.isNaN(parsedLimit)) {
      res.status(400).json({ error: 'limit must be a valid number' });
      return;
    }

    const result = await fertilizerCatalogService.searchAvailableFertilizers({
      cause: typeof req.query.cause === 'string' ? req.query.cause : undefined,
      symptoms: typeof req.query.symptoms === 'string' ? req.query.symptoms : undefined,
      plantName: typeof req.query.plantName === 'string' ? req.query.plantName : undefined,
      diseaseName: typeof req.query.diseaseName === 'string' ? req.query.diseaseName : undefined,
      diseaseType: typeof req.query.diseaseType === 'string' ? req.query.diseaseType : undefined,
      deficiencyType: typeof req.query.deficiencyType === 'string' ? req.query.deficiencyType : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      query: typeof req.query.query === 'string' ? req.query.query : undefined,
      limit: parsedLimit,
    });

    res.status(200).json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Other CRUD routes (optional based on prompt but good for completeness)
router.get('/', async (req, res) => {
  try {
    const fertilizers = await fertilizerService.getAllFertilizers();
    res.status(200).json(fertilizers);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const fertilizer = await fertilizerService.getFertilizerById(req.params.id);
    if (!fertilizer) {
      res.status(404).json({ error: 'Fertilizer not found' });
      return;
    }
    res.status(200).json(fertilizer);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
