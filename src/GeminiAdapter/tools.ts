import { retrievalService } from "../service/RetrievalService.js";
import { fertilizerCatalogService } from "../service/FertilizerCatalogService.js";
import { Runtime } from "../runtime/Runtime.js";
import { LiveAPIController } from "./LiveAPIController.js";
import { chatService } from "../service/chatService.js";
import { Type, Tool } from "@google/genai";

// Define the tool declarations to be passed to Gemini
export const geminiTools: Tool[] = [
    {
        functionDeclarations: [
            {
                name: "fetch_rag_details",
                description: "Fetches the current RAG (Retrieval-Augmented Generation) details for this session.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        userId: { type: Type.STRING },
                        sessionId: { type: Type.STRING }
                    }
                }
            },
            {
                name: "fetch_plant_details",
                description: "Fetches the details of the plant currently being discussed.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        userId: { type: Type.STRING },
                        sessionId: { type: Type.STRING }
                    }
                }
            },
            {
                name: "fetch_plant_disease",
                description: "Fetches the disease affecting the plant currently being discussed.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        userId: { type: Type.STRING },
                        sessionId: { type: Type.STRING }
                    }
                }
            },
            {
                name: "fetch_userId_sessionId",
                description: "Fetches the current userId and sessionId. Always run this first if you don't know them.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {}
                }
            },
            {
                name: "perform_rag_search",
                description: "Performs a RAG search in the background for a given query. Updates the session data when complete.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        query: { type: Type.STRING, description: "The search query." },
                        userId: { type: Type.STRING },
                        sessionId: { type: Type.STRING }
                    },
                    required: ["query"]
                }
            },
            {
                name: "search_fertilizers",
                description: "Researches available fertilizers in the PhytoScan Store catalog and fertilizer database for a given plant cause, disease, nutrient deficiency, symptoms, or category.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        cause: { type: Type.STRING, description: "Detected disease, deficiency, or suspected cause (e.g., Early Blight, Nitrogen deficiency, root stress)." },
                        symptoms: { type: Type.STRING, description: "Observed plant symptoms reported by the grower (e.g., yellowing leaves, weak roots, stunted growth)." },
                        plantName: { type: Type.STRING, description: "Plant or crop name." },
                        category: { type: Type.STRING, description: "Optional store category filter: Organic Fertilizers, Liquid Fertilizers, Granular Fertilizers, Plant Boosters, Best Sellers, or All." },
                        query: { type: Type.STRING, description: "Optional free-text search query for fertilizer attributes or benefits." },
                        userId: { type: Type.STRING },
                        sessionId: { type: Type.STRING }
                    }
                }
            },
            {
                name: "fetch_past_sessions",
                description: "Fetches past consultation sessions, previous suggestions, and dates for this plant and disease.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        userId: { type: Type.STRING },
                        sessionId: { type: Type.STRING }
                    }
                }
            },
            {
                name: "save_session_suggestions",
                description: "Saves 3-5 concrete immediate aid suggestions (including fertilizer names, 2-day steps) for this session to the database.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        userId: { type: Type.STRING },
                        sessionId: { type: Type.STRING },
                        suggestions: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                            description: "3 to 5 clear, actionable immediate-aid steps and fertilizer suggestions for the next 2 days."
                        }
                    },
                    required: ["suggestions"]
                }
            },
            {
                name: "close_consultation_session",
                description: "Closes the current session after all advice and user questions are resolved, saying goodbye and returning the user to the sessions dashboard.",
                parameters: {
                    type: Type.OBJECT,
                    properties: {
                        farewellMessage: {
                            type: Type.STRING,
                            description: "Polite farewell message like 'Thank you for your session. You can follow up in a 1-week interval. Take care!'"
                        }
                    }
                }
            }
        ]
    }
];

export async function handleToolCall(toolCall: any, controller: LiveAPIController, sessionUserId: string, sessionSessionId: string) {
    const functionResponses: any[] = [];

    for (const fc of toolCall.functionCalls) {
        const { name, id, args } = fc;
        const userId = args?.userId || sessionUserId;
        const sessionId = args?.sessionId || sessionSessionId;

        let result: any = {};

        try {
            let taskText = `Executing ${name}`;
            if (name === "fetch_rag_details") taskText = "Fetching context";
            else if (name === "fetch_plant_details") taskText = "Gathering plant details";
            else if (name === "fetch_plant_disease") taskText = "Checking diseases";
            else if (name === "fetch_userId_sessionId") taskText = "Gathering credentials";
            else if (name === "perform_rag_search") taskText = "Initiating search";
            else if (name === "search_fertilizers") taskText = "Checking available fertilizers";

            // send info to client
            controller.emitTaskUpdate(taskText);

            const runtime = await Runtime.getInstance(userId, sessionId);
            console.log(`[Tool Call: ${name}] Current Runtime:`, runtime);

            switch (name) {
                case "fetch_rag_details": {
                    const runtime = await Runtime.getInstance(userId, sessionId);
                    result = runtime.getRagDetails() || { status: "No RAG details found." };
                    break;
                }
                case "fetch_plant_details": {
                    const runtime = await Runtime.getInstance(userId, sessionId);
                    result = runtime.getPlantDetails();
                    break;
                }
                case "fetch_plant_disease": {
                    const runtime = await Runtime.getInstance(userId, sessionId);
                    result = { diseaseName: runtime.getDiseaseName() || "Unknown" };
                    break;
                }
                case "fetch_userId_sessionId": {
                    // Return the injected credentials
                    result = { userId: sessionUserId, sessionId: sessionSessionId };
                    break;
                }
                case "perform_rag_search": {
                    // Respond immediately that search has started
                    result = { status: "Search started in background. Ask the user to kindly be patient while data is fetched." };

                    // Execute the RAG pipeline in the background
                    const { query } = args;
                    if (query) {
                        (async () => {
                            try {
                                const compressedContext = await retrievalService.processRetrieval(userId, sessionId, query);

                                // Fetch updated runtime to ensure in-memory state is aligned
                                const updatedRuntime = await Runtime.getInstance(userId, sessionId);
                                updatedRuntime.setRagDetails({
                                    queries: [query],
                                    context: compressedContext,
                                    retrievedAt: new Date()
                                });

                                // Log the RAG context into the chat history for UI display
                                const ragContext = compressedContext || updatedRuntime.getRagDetails()?.context || "No context found.";
                                const ragMessageContent = `[RAG Retrieval Complete for "${query}"]\n\nContext:\n${ragContext}`;
                                chatService.appendMessage(userId, sessionId, 'rag', ragMessageContent);
                                controller.emitChatMessage('rag', ragMessageContent);

                                // Trigger the text input to the model to act as a signal
                                controller.sendTextInput(`[SYSTEM EVENT]: Background RAG retrieval is complete for the query "${query}". Please check the recent question asked in the conversation and the newly updated RAG context, and call "search_fertilizers" to check available Store/database fertilizers before presenting the next steps.`);
                            } catch (err) {
                                console.error("Background RAG error:", err);
                                controller.sendTextInput(`[SYSTEM EVENT]: Background data fetch failed for query: "${query}". Please inform the user.`);
                            }
                        })();
                    }
                    break;
                }
                case "search_fertilizers": {
                    const runtime = await Runtime.getInstance(userId, sessionId);
                    const plantDetails = runtime.getPlantDetails();
                    result = await fertilizerCatalogService.searchAvailableFertilizers({
                        cause: args?.cause,
                        symptoms: args?.symptoms,
                        plantName: args?.plantName || plantDetails?.cropName,
                        diseaseName: args?.diseaseName || plantDetails?.diseaseName,
                        diseaseId: plantDetails?.diseaseId,
                        diseaseType: args?.diseaseType,
                        deficiencyType: args?.deficiencyType,
                        category: args?.category,
                        query: args?.query,
                        limit: args?.limit
                    });
                    break;
                }
                case "fetch_past_sessions": {
                    const runtime = await Runtime.getInstance(userId, sessionId);
                    const past = runtime.getPastSessions();
                    result = {
                        hasPastSessions: past.length > 0,
                        pastSessionsCount: past.length,
                        pastSessions: past
                    };
                    break;
                }
                case "save_session_suggestions": {
                    const { suggestions } = args;
                    if (Array.isArray(suggestions) && suggestions.length > 0) {
                        const { runtimeService } = await import('../service/runtimeService.js');
                        await runtimeService.addSessionSuggestions(userId, sessionId, suggestions);

                        const runtime = await Runtime.getInstance(userId, sessionId);
                        runtime.addSuggestions(suggestions);

                        result = {
                            status: "success",
                            message: `${suggestions.length} suggestions recorded in session history.`
                        };
                    } else {
                        result = { error: "suggestions must be a non-empty array of strings" };
                    }
                    break;
                }
                case "close_consultation_session": {
                    const farewell = args?.farewellMessage || "Thank you for consulting PhytoScan. You can check back in a 1-week interval. Take care!";
                    controller.endSession(farewell);
                    result = { status: "Session closed and user redirected." };
                    break;
                }
                default:
                    result = { error: `Unknown tool: ${name}` };
            }
        } catch (error: any) {
            console.error(`Error executing tool ${name}:`, error);
            result = { error: error.message };
        }

        functionResponses.push({
            name,
            id,
            response: { result }
        });
    }

    controller.sendToolResponse({ functionResponses });
}
