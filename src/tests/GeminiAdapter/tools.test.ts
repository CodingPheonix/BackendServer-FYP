import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGetInstance, mockSearchAvailableFertilizers, mockProcessRetrieval, mockAppendMessage } = vi.hoisted(() => ({
  mockGetInstance: vi.fn(),
  mockSearchAvailableFertilizers: vi.fn(),
  mockProcessRetrieval: vi.fn(),
  mockAppendMessage: vi.fn(),
}));

vi.mock('../../runtime/Runtime.js', () => ({
  Runtime: {
    getInstance: mockGetInstance,
  },
}));

vi.mock('../../service/FertilizerCatalogService.js', () => ({
  fertilizerCatalogService: {
    searchAvailableFertilizers: mockSearchAvailableFertilizers,
  },
}));

vi.mock('../../service/RetrievalService.js', () => ({
  retrievalService: {
    processRetrieval: mockProcessRetrieval,
  },
}));

vi.mock('../../service/chatService.js', () => ({
  chatService: {
    appendMessage: mockAppendMessage,
  },
}));

import { geminiTools, handleToolCall } from '../../GeminiAdapter/tools.js';
import { systemPrompt } from '../../GeminiAdapter/prompt.js';

describe('GeminiAdapter tools and systemPrompt integration', () => {
  const mockController = {
    emitTaskUpdate: vi.fn(),
    sendToolResponse: vi.fn(),
    emitChatMessage: vi.fn(),
    sendTextInput: vi.fn(),
    endSession: vi.fn(),
  } as any;

  const mockRuntime = {
    getPlantDetails: vi.fn(() => ({
      cropId: 'c-1',
      cropName: 'Tomato',
      diseaseId: 'd-1',
      diseaseName: 'Nitrogen Deficiency',
    })),
    getDiseaseName: vi.fn(() => 'Nitrogen Deficiency'),
    getRagDetails: vi.fn(() => undefined),
    setRagDetails: vi.fn(),
    getPastSessions: vi.fn(() => []),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetInstance.mockResolvedValue(mockRuntime);
  });

  it('declares search_fertilizers in geminiTools and documents the workflow stage in systemPrompt', () => {
    const declarations = geminiTools[0].functionDeclarations || [];
    const fertTool = declarations.find((d) => d.name === 'search_fertilizers');

    expect(fertTool).toBeDefined();
    expect(fertTool?.parameters?.properties).toHaveProperty('cause');
    expect(fertTool?.parameters?.properties).toHaveProperty('symptoms');

    expect(systemPrompt).toContain('search_fertilizers');
    expect(systemPrompt).toContain('2 to 3 specific fertilizer names');
  });

  it('handles search_fertilizers tool calls via handleToolCall and sends tool response', async () => {
    const expectedResult = {
      available: true,
      directTreatmentMatch: true,
      recommendedFertilizers: [{ name: 'Aqua Feed' }, { name: 'Liquid Green' }],
    };
    mockSearchAvailableFertilizers.mockResolvedValue(expectedResult);

    await handleToolCall(
      {
        functionCalls: [
          {
            id: 'call-1',
            name: 'search_fertilizers',
            args: { cause: 'Nitrogen Deficiency', symptoms: 'yellowing leaves' },
          },
        ],
      },
      mockController,
      'user-1',
      'sess-1'
    );

    expect(mockController.emitTaskUpdate).toHaveBeenCalledWith('Checking available fertilizers');
    expect(mockSearchAvailableFertilizers).toHaveBeenCalledWith(
      expect.objectContaining({
        cause: 'Nitrogen Deficiency',
        symptoms: 'yellowing leaves',
        plantName: 'Tomato',
        diseaseName: 'Nitrogen Deficiency',
        diseaseId: 'd-1',
      })
    );
    expect(mockController.sendToolResponse).toHaveBeenCalledWith({
      functionResponses: [
        {
          id: 'call-1',
          name: 'search_fertilizers',
          response: { result: expectedResult },
        },
      ],
    });
  });
});
