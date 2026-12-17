import mongoose from 'mongoose';
import { STORE_FERTILIZERS, StoreFertilizerItem } from '../data/storeFertilizers.js';
import { IFertilizer } from '../model/Fertilizer.js';
import { IDisease } from '../model/Disease.js';
import { fertilizerRepository } from '../repository/FertilizerRepository.js';
import { diseaseRepository } from '../repository/DiseaseRepository.js';
import { cropRepository } from '../repository/CropRepository.js';

export interface FertilizerSearchInput {
  cause?: string;
  symptoms?: string;
  plantName?: string;
  diseaseName?: string;
  diseaseId?: string;
  diseaseType?: string;
  deficiencyType?: string;
  category?: string;
  query?: string;
  limit?: number;
}

export interface RecommendedFertilizer {
  name: string;
  category: string;
  manufacturer: string;
  price: number;
  currency: string;
  description: string;
  source: 'store' | 'database';
  matchReason: string;
}

export interface StoreCatalogSummaryItem {
  name: string;
  category: string;
  price: number;
  currency: string;
  focus: string;
}

export interface FertilizerSearchResult {
  available: boolean;
  directTreatmentMatch: boolean;
  matchType: 'direct_match' | 'supportive_recovery' | 'catalog_browse' | 'no_match';
  causeAnalyzed: string;
  diseaseContext?: {
    diseaseName?: string;
    diseaseType?: string;
    deficiencyType?: string;
  };
  guidance: string;
  recommendedFertilizers: RecommendedFertilizer[];
  storeCatalogSummary: StoreCatalogSummaryItem[];
  databaseWarning?: string;
}

export interface FertilizerCatalogDependencies {
  storeFertilizers?: StoreFertilizerItem[];
  findAllDbFertilizers?: () => Promise<IFertilizer[]>;
  findDiseaseById?: (id: string) => Promise<IDisease | null>;
  findDiseaseByPlantAndName?: (plantName: string, diseaseName: string) => Promise<IDisease | null>;
}

const DEFAULT_RESULT_LIMIT = 5;
const MIN_RESULT_LIMIT = 1;
const MAX_RESULT_LIMIT = 20;

const PATHOGEN_KEYWORDS = [
  'blight',
  'mildew',
  'fungal',
  'fungus',
  'rust',
  'mosaic',
  'virus',
  'viral',
  'bacterial',
  'bacterium',
  'canker',
  'anthracnose',
  'scab',
  'mold',
  'mould',
  'pest',
  'aphid',
  'mite',
  'thrip',
  'whitefly',
  'borer',
  'spot',
];

const NON_FERTILIZER_AGENT_TERMS = [
  'fungicide',
  'bactericide',
  'pesticide',
  'insecticide',
  'miticide',
  'herbicide',
  'virucide',
  'nematicide',
  'copper oxychloride',
  'mancozeb',
  'chlorothalonil',
  'neem oil',
  'antibiotic',
  'streptomycin',
];

const SYMPTOM_SYNONYM_MAP: Record<string, string[]> = {
  yellow: ['yellowing leaves', 'pale leaves', 'chlorosis', 'vibrant leaves', 'greener leaves', 'foliage', 'liquid'],
  yellowing: ['yellowing leaves', 'pale leaves', 'chlorosis', 'vibrant leaves', 'greener leaves', 'foliage', 'liquid'],
  pale: ['pale leaves', 'yellowing leaves', 'chlorosis', 'vibrant leaves', 'greener leaves', 'foliage'],
  chlorosis: ['chlorosis', 'yellowing leaves', 'vibrant leaves', 'foliage', 'fast-acting'],
  nitrogen: ['nitrogen deficiency', 'greener leaves', 'vibrant leaves', 'foliage', 'fast-acting', 'liquid'],
  phosphorus: ['root development', 'stronger roots', 'flowering', 'blooms', 'balanced nutrition'],
  potassium: ['plant strength', 'plant vitality', 'blooms', 'stress recovery', 'balanced nutrition'],
  leaf: ['foliage', 'greener leaves', 'vibrant leaves', 'yellowing leaves'],
  leaves: ['foliage', 'greener leaves', 'vibrant leaves', 'yellowing leaves'],
  foliage: ['foliage', 'greener leaves', 'vibrant leaves', 'healthy foliage'],
  root: ['root', 'strong roots', 'stronger roots', 'healthy roots', 'root development', 'root support', 'poor nutrient absorption', 'soil health'],
  roots: ['root', 'strong roots', 'stronger roots', 'healthy roots', 'root development', 'root support', 'poor nutrient absorption', 'soil health'],
  rot: ['root rot recovery', 'root development', 'soil health', 'gentle nutrition'],
  wilt: ['wilting', 'root development', 'strong roots', 'healthy roots', 'poor nutrient absorption', 'soil health', 'stress recovery'],
  wilting: ['wilting', 'root development', 'strong roots', 'healthy roots', 'poor nutrient absorption', 'soil health', 'stress recovery'],
  absorption: ['quick nutrient absorption', 'poor nutrient absorption', 'efficient nutrient uptake', 'root development', 'soil health'],
  uptake: ['quick nutrient absorption', 'efficient nutrient uptake', 'root development'],
  flower: ['flowering', 'flowering plants', 'blooms', 'flower support'],
  flowers: ['flowering', 'flowering plants', 'blooms', 'flower support'],
  flowering: ['flowering', 'flowering plants', 'blooms', 'flower development'],
  bloom: ['blooms', 'vibrant blooms', 'flowering', 'flower health'],
  blooms: ['blooms', 'vibrant blooms', 'flowering', 'flower health'],
  bud: ['bud drop', 'bud support', 'flowering', 'blooms'],
  stunted: ['stunted growth', 'slow growth', 'vigorous growth', 'plant vitality', 'active growth'],
  slow: ['slow growth', 'stunted growth', 'vigorous growth', 'fast-acting'],
  weak: ['weak roots', 'weak stems', 'plant strength', 'plant vitality', 'extra support'],
  deficiency: ['nutrient deficiency', 'general deficiency', 'balanced nutrition', 'fast-acting', 'liquid feed'],
  nutrient: ['nutrient deficiency', 'nutrient support', 'balanced nutrition', 'quick nutrient absorption'],
  nutrients: ['nutrient deficiency', 'nutrient support', 'balanced nutrition', 'quick nutrient absorption'],
  soil: ['soil health', 'soil quality', 'soil depletion', 'organic care', 'granular'],
  organic: ['organic care', 'soil quality', 'soil health', 'gentle nutrition'],
  recovery: ['post-disease recovery', 'stress recovery', 'gentle nutrition', 'soil health', 'extra support'],
  stress: ['stress recovery', 'transplant stress', 'extra support', 'plant vitality'],
  liquid: ['liquid', 'liquid feed', 'liquid nutrition', 'fast-acting', 'concentrated liquid'],
  granular: ['granular', 'slow-release', 'granular soil application', 'steady nutrition'],
  booster: ['booster', 'extra nutrition', 'plant vitality', 'vigorous growth'],
};

const NUTRIENT_FIELD_BY_DEFICIENCY: Record<string, (fert: IFertilizer) => number> = {
  nitrogen: (f) => f.composition?.primaryNutrients?.nitrogen ?? 0,
  phosphorus: (f) => f.composition?.primaryNutrients?.phosphorus ?? 0,
  potassium: (f) => f.composition?.primaryNutrients?.potassium ?? 0,
  calcium: (f) => f.composition?.secondaryNutrients?.calcium ?? 0,
  magnesium: (f) => f.composition?.secondaryNutrients?.magnesium ?? 0,
  sulfur: (f) => f.composition?.secondaryNutrients?.sulfur ?? 0,
  zinc: (f) => f.composition?.microNutrients?.zinc ?? 0,
  boron: (f) => f.composition?.microNutrients?.boron ?? 0,
  iron: (f) => f.composition?.microNutrients?.iron ?? 0,
  copper: (f) => f.composition?.microNutrients?.copper ?? 0,
  manganese: (f) => f.composition?.microNutrients?.manganese ?? 0,
  molybdenum: (f) => f.composition?.microNutrients?.molybdenum ?? 0,
  chlorine: (f) => f.composition?.microNutrients?.chlorine ?? 0,
};

function clampLimit(limit?: number | string): number {
  const numeric = typeof limit === 'string' && limit.trim() !== '' ? Number(limit) : limit;
  if (typeof numeric !== 'number' || Number.isNaN(numeric)) {
    return DEFAULT_RESULT_LIMIT;
  }
  return Math.max(MIN_RESULT_LIMIT, Math.min(MAX_RESULT_LIMIT, Math.floor(numeric)));
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1);
}

function expandSearchConcepts(tokens: string[]): string[] {
  const expanded = new Set<string>(tokens);
  for (const token of tokens) {
    const synonyms = SYMPTOM_SYNONYM_MAP[token];
    if (synonyms) {
      for (const phrase of synonyms) {
        expanded.add(phrase.toLowerCase());
      }
    }
  }
  return Array.from(expanded);
}

function isPathogenDriven(diseaseType?: string, combinedText?: string): boolean {
  const normalizedType = (diseaseType || '').trim().toLowerCase();
  if (['fungal', 'bacterial', 'viral', 'pest'].includes(normalizedType)) {
    return true;
  }
  if (normalizedType === 'nutrientdeficiency') {
    return false;
  }
  const lower = (combinedText || '').toLowerCase();
  if (lower.includes('deficiency')) {
    return false;
  }
  return PATHOGEN_KEYWORDS.some((kw) => lower.includes(kw));
}

function asksOnlyForChemicalControl(combinedText: string): boolean {
  const lower = combinedText.toLowerCase();
  const asksChemical = NON_FERTILIZER_AGENT_TERMS.some((term) => lower.includes(term));
  if (!asksChemical) {
    return false;
  }
  const mentionsNutrition = ['fertilizer', 'nutrient', 'nutrition', 'recovery', 'booster', 'soil', 'root'].some((term) =>
    lower.includes(term)
  );
  return !mentionsNutrition;
}

export class FertilizerCatalogService {
  private readonly storeFertilizers: StoreFertilizerItem[];
  private readonly findAllDbFertilizers: () => Promise<IFertilizer[]>;
  private readonly findDiseaseById: (id: string) => Promise<IDisease | null>;
  private readonly findDiseaseByPlantAndName: (plantName: string, diseaseName: string) => Promise<IDisease | null>;

  constructor(deps: FertilizerCatalogDependencies = {}) {
    this.storeFertilizers = deps.storeFertilizers ?? STORE_FERTILIZERS;
    this.findAllDbFertilizers = deps.findAllDbFertilizers ?? (() => fertilizerRepository.findAll());
    this.findDiseaseById = deps.findDiseaseById ?? ((id) => diseaseRepository.findById(id));
    this.findDiseaseByPlantAndName =
      deps.findDiseaseByPlantAndName ??
      (async (plantName: string, diseaseName: string) => {
        const crop = await cropRepository.findByName(plantName);
        if (!crop) return null;
        return await diseaseRepository.findByNameAndCropId(diseaseName, crop._id as mongoose.Types.ObjectId);
      });
  }

  getStoreCatalog(category?: string): StoreFertilizerItem[] {
    const cleanCategory = (category || '').trim();
    if (!cleanCategory || cleanCategory.toLowerCase() === 'all') {
      return [...this.storeFertilizers];
    }
    const lowerCat = cleanCategory.toLowerCase();
    return this.storeFertilizers.filter((item) => item.category.toLowerCase() === lowerCat);
  }

  async searchAvailableFertilizers(input: FertilizerSearchInput = {}): Promise<FertilizerSearchResult> {
    const limit = clampLimit(input.limit);
    const cleanCategory = (input.category || '').trim();
    const storeCandidates = this.getStoreCatalog(cleanCategory);
    const storeCatalogSummary = this.buildCatalogSummary();

    const warnings: string[] = [];
    const diseaseRecord = await this.resolveDiseaseContext(input, warnings);

    const effectiveDiseaseName = (input.diseaseName || diseaseRecord?.name || '').trim();
    const effectiveDiseaseType = (input.diseaseType || diseaseRecord?.type || '').trim();
    const effectiveDeficiencyType = (
      input.deficiencyType ||
      (diseaseRecord?.deficiencyType && diseaseRecord.deficiencyType !== 'None' ? diseaseRecord.deficiencyType : '')
    ).trim();

    const searchParts = [
      input.cause,
      input.symptoms,
      input.query,
      effectiveDiseaseName,
      effectiveDeficiencyType,
    ]
      .map((part) => (part || '').trim())
      .filter(Boolean);

    const causeAnalyzed = searchParts.join(' | ') || cleanCategory || 'General plant nutrition';
    const combinedText = searchParts.join(' ');
    const diseaseContext =
      effectiveDiseaseName || effectiveDiseaseType || effectiveDeficiencyType
        ? {
            ...(effectiveDiseaseName ? { diseaseName: effectiveDiseaseName } : {}),
            ...(effectiveDiseaseType ? { diseaseType: effectiveDiseaseType } : {}),
            ...(effectiveDeficiencyType ? { deficiencyType: effectiveDeficiencyType } : {}),
          }
        : undefined;

    const dbFertilizers = await this.loadAvailableDbFertilizers(warnings);
    const databaseWarning = warnings.length > 0 ? warnings.join(' ') : undefined;

    // Explicit non-fertilizer chemical request (e.g., fungicide/pesticide) with no nutrition query
    if (combinedText && asksOnlyForChemicalControl(combinedText)) {
      return {
        available: false,
        directTreatmentMatch: false,
        matchType: 'no_match',
        causeAnalyzed,
        diseaseContext,
        guidance:
          'No fungicides, bactericides, or chemical pesticides are stocked in the PhytoScan Fertilizer Store or database. Follow the disease-control steps from agricultural guidance instead.',
        recommendedFertilizers: [],
        storeCatalogSummary,
        ...(databaseWarning ? { databaseWarning } : {}),
      };
    }

    // Browse mode: no cause/symptoms/query provided
    if (searchParts.length === 0) {
      const browseItems = this.deduplicateRecommendations([
        ...dbFertilizers.map((f) => this.mapDbFertilizer(f, 'Available in fertilizer database')),
        ...storeCandidates.map((item) => this.mapStoreFertilizer(item, `Listed under ${item.category} in Store`)),
      ]).slice(0, limit);

      return {
        available: browseItems.length > 0,
        directTreatmentMatch: browseItems.length > 0,
        matchType: browseItems.length > 0 ? 'catalog_browse' : 'no_match',
        causeAnalyzed,
        diseaseContext,
        guidance:
          browseItems.length > 0
            ? `Found ${browseItems.length} fertilizer(s) in the catalog.`
            : `No fertilizers matched category "${cleanCategory}".`,
        recommendedFertilizers: browseItems,
        storeCatalogSummary,
        ...(databaseWarning ? { databaseWarning } : {}),
      };
    }

    const pathogenDriven = isPathogenDriven(effectiveDiseaseType, combinedText);
    const tokens = Array.from(new Set(tokenize(combinedText)));
    const concepts = expandSearchConcepts(tokens);

    const scoredDb = this.scoreDbFertilizers(dbFertilizers, concepts, effectiveDeficiencyType);
    const scoredStore = this.scoreStoreFertilizers(storeCandidates, tokens, pathogenDriven);

    const merged = this.deduplicateRecommendations([...scoredDb, ...scoredStore]).slice(0, limit);

    if (merged.length === 0) {
      return {
        available: false,
        directTreatmentMatch: false,
        matchType: 'no_match',
        causeAnalyzed,
        diseaseContext,
        guidance: `No matching fertilizer was found in the Store catalog or database for "${causeAnalyzed}".`,
        recommendedFertilizers: [],
        storeCatalogSummary,
        ...(databaseWarning ? { databaseWarning } : {}),
      };
    }

    if (pathogenDriven) {
      return {
        available: true,
        directTreatmentMatch: false,
        matchType: 'supportive_recovery',
        causeAnalyzed,
        diseaseContext,
        guidance:
          'This condition appears pathogen- or pest-driven rather than a primary nutrient deficiency. Fertilizers do NOT cure fungal, bacterial, viral, or pest infections—prioritize disease-control steps first. Once active spread is managed, 2-3 gentle organic, root, or recovery fertilizers below can be mentioned solely for post-stress soil and plant support.',
        recommendedFertilizers: merged,
        storeCatalogSummary,
        ...(databaseWarning ? { databaseWarning } : {}),
      };
    }

    return {
      available: true,
      directTreatmentMatch: true,
      matchType: 'direct_match',
      causeAnalyzed,
      diseaseContext,
      guidance:
        'Matching fertilizers are available in the PhytoScan Store/database for this cause. Mention 2-3 suitable fertilizer names clearly in your immediate next-steps guidance without inventing custom dosages.',
      recommendedFertilizers: merged,
      storeCatalogSummary,
      ...(databaseWarning ? { databaseWarning } : {}),
    };
  }

  private buildCatalogSummary(): StoreCatalogSummaryItem[] {
    return this.storeFertilizers.map((item) => ({
      name: item.brandName,
      category: item.category,
      price: item.price,
      currency: item.currency,
      focus: item.suitableFor.slice(0, 4).join(', '),
    }));
  }

  private async resolveDiseaseContext(
    input: FertilizerSearchInput,
    warnings: string[]
  ): Promise<IDisease | null> {
    try {
      if (input.diseaseId && mongoose.Types.ObjectId.isValid(input.diseaseId)) {
        const byId = await this.findDiseaseById(input.diseaseId);
        if (byId) return byId;
      }
      if (input.plantName && input.diseaseName) {
        return await this.findDiseaseByPlantAndName(input.plantName, input.diseaseName);
      }
    } catch (error: any) {
      warnings.push(`Could not load disease metadata from database: ${error?.message || 'Unknown error'}.`);
    }
    return null;
  }

  private async loadAvailableDbFertilizers(warnings: string[]): Promise<IFertilizer[]> {
    try {
      const all = await this.findAllDbFertilizers();
      return (all || []).filter((item) => item?.pricing?.availability !== false);
    } catch (error: any) {
      warnings.push(`Database fertilizer lookup unavailable (${error?.message || 'Unknown error'}); using Store catalog.`);
      return [];
    }
  }

  private scoreDbFertilizers(
    dbItems: IFertilizer[],
    concepts: string[],
    deficiencyType: string
  ): RecommendedFertilizer[] {
    const deficiencyKey = deficiencyType.toLowerCase();
    const nutrientAccessor = NUTRIENT_FIELD_BY_DEFICIENCY[deficiencyKey];

    const scored: { item: RecommendedFertilizer; score: number }[] = [];

    for (const fert of dbItems) {
      let score = 0;
      const reasons: string[] = [];

      if (nutrientAccessor) {
        const level = nutrientAccessor(fert);
        if (level > 0) {
          score += 10;
          reasons.push(`Contains ${deficiencyType} (${level}) matching ${deficiencyType} deficiency`);
        }
      }

      const haystack = `${fert.basicInfo?.name || ''} ${fert.basicInfo?.brand || ''} ${fert.basicInfo?.type || ''} ${fert.basicInfo?.description || ''}`.toLowerCase();
      for (const concept of concepts) {
        if (haystack.includes(concept)) {
          score += 2;
        }
      }

      if (score > 0) {
        if (reasons.length === 0) {
          reasons.push(`Matched ${fert.basicInfo?.type || 'database'} fertilizer profile for current symptoms/cause`);
        }
        scored.push({
          score,
          item: this.mapDbFertilizer(fert, reasons.join('; ')),
        });
      }
    }

    return scored.sort((a, b) => b.score - a.score).map((entry) => entry.item);
  }

  private scoreStoreFertilizers(
    storeItems: StoreFertilizerItem[],
    tokens: string[],
    pathogenDriven: boolean
  ): RecommendedFertilizer[] {
    const scored: { item: RecommendedFertilizer; score: number }[] = [];

    for (const product of storeItems) {
      let score = 0;
      const matchedReasons: string[] = [];

      const tagSet = product.suitableFor.map((t) => t.toLowerCase());
      const primaryTags = tagSet.slice(0, 3);
      const descLower = `${product.brandName} ${product.category} ${product.description}`.toLowerCase();

      for (const token of tokens) {
        const tokenConcepts = expandSearchConcepts([token]);
        const primaryHit = primaryTags.some((tag) =>
          tokenConcepts.some((concept) => tag.includes(concept) || concept.includes(tag))
        );
        const tagHit = tagSet.some((tag) =>
          tokenConcepts.some((concept) => tag.includes(concept) || concept.includes(tag))
        );
        const directTextHit = descLower.includes(token);

        if (primaryHit) {
          score += 5;
        } else if (tagHit) {
          score += 3;
        } else if (directTextHit) {
          score += 2;
        }

        if ((primaryHit || tagHit || directTextHit) && matchedReasons.length < 3) {
          matchedReasons.push(token);
        }
      }

      // For infectious/pathogen causes, prioritize gentle organic, soil, and root-support options
      if (pathogenDriven) {
        if (product.isGentleRecovery) {
          score += 4;
          if (matchedReasons.length === 0) {
            matchedReasons.push('gentle soil/root recovery support');
          }
        } else {
          // Avoid pushing aggressive fast boosters during active pathogen stress
          score = Math.max(0, score - 3);
        }
      }

      if (score > 0) {
        const reasonPrefix = pathogenDriven
          ? 'Gentle supportive nutrition during recovery'
          : `Matches ${matchedReasons.join(', ') || product.category.toLowerCase()}`;
        scored.push({
          score,
          item: this.mapStoreFertilizer(product, reasonPrefix),
        });
      }
    }

    return scored.sort((a, b) => b.score - a.score).map((entry) => entry.item);
  }

  private mapStoreFertilizer(item: StoreFertilizerItem, matchReason: string): RecommendedFertilizer {
    return {
      name: item.brandName,
      category: item.category,
      manufacturer: item.manufacturer,
      price: item.price,
      currency: item.currency,
      description: item.description,
      source: 'store',
      matchReason,
    };
  }

  private mapDbFertilizer(fert: IFertilizer, matchReason: string): RecommendedFertilizer {
    return {
      name: fert.basicInfo?.name || fert.basicInfo?.brand || 'Unknown Fertilizer',
      category: fert.basicInfo?.type || 'Database Fertilizer',
      manufacturer: fert.basicInfo?.manufacturer || fert.basicInfo?.brand || 'Unknown',
      price: fert.pricing?.price ?? 0,
      currency: fert.pricing?.currency || 'INR',
      description: fert.basicInfo?.description || '',
      source: 'database',
      matchReason,
    };
  }

  private deduplicateRecommendations(items: RecommendedFertilizer[]): RecommendedFertilizer[] {
    const seen = new Set<string>();
    const unique: RecommendedFertilizer[] = [];
    for (const item of items) {
      const key = item.name.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    }
    return unique;
  }
}

export const fertilizerCatalogService = new FertilizerCatalogService();
