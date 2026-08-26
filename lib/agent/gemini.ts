import { GoogleGenerativeAI, type Content, type Part } from "@google/generative-ai";
import { buildSystemPrompt } from "./systemPrompt";
import { toolDeclarations, executeTool, type ToolCallResult } from "./tools";
import type { SessionData } from "../auth/session";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface EscalationProposal {
  id: string;
  accountId: string;
  orderId: string | null;
  ticketId: string | null;
  category: string;
  description: string;
  proposedResolution: string | null;
  proposedAmountInr: number | null;
  requiresManager: boolean;
  status: string;
}

export interface AgentTurnResult {
  reply: string;
  toolTrace: ToolCallResult[];
  proposals: EscalationProposal[];
}

const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";
const MAX_TOOL_ITERATIONS = 6;

let _genAI: GoogleGenerativeAI | null = null;
function getGenAI(): GoogleGenerativeAI {
  if (_genAI) return _genAI;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set. Add it to .env.local before using the chat.");
  }
  _genAI = new GoogleGenerativeAI(apiKey);
  return _genAI;
}

function toGeminiHistory(history: ChatTurn[]): Content[] {
  return history.map((turn) => ({
    role: turn.role === "user" ? "user" : "model",
    parts: [{ text: turn.content }],
  }));
}

export async function runAgentTurn(
  session: SessionData,
  history: ChatTurn[],
  userMessage: string
): Promise<AgentTurnResult> {
  const model = getGenAI().getGenerativeModel({
    model: CHAT_MODEL,
    systemInstruction: buildSystemPrompt(session),
    tools: [{ functionDeclarations: toolDeclarations }],
  });

  const chat = model.startChat({ history: toGeminiHistory(history) });

  const toolTrace: ToolCallResult[] = [];
  const proposals: EscalationProposal[] = [];

  let result = await chat.sendMessage(userMessage);
  let response = result.response;

  let iterations = 0;
  while (iterations < MAX_TOOL_ITERATIONS) {
    const calls = response.functionCalls();
    if (!calls || calls.length === 0) break;

    const responseParts: Part[] = [];
    for (const call of calls) {
      const args = (call.args ?? {}) as Record<string, unknown>;
      const toolResult = await executeTool(call.name, args, session);
      toolTrace.push({ name: call.name, args, result: toolResult });

      if (
        call.name === "propose_escalation" &&
        toolResult &&
        typeof toolResult === "object" &&
        "proposal" in (toolResult as Record<string, unknown>)
      ) {
        proposals.push((toolResult as { proposal: EscalationProposal }).proposal);
      }

      responseParts.push({
        functionResponse: {
          name: call.name,
          response: toolResult as object,
        },
      });
    }

    result = await chat.sendMessage(responseParts);
    response = result.response;
    iterations++;
  }

  return {
    reply: response.text(),
    toolTrace,
    proposals,
  };
}
