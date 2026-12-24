
import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import { formatFinancialContext } from "./financialContext.js";

const SYSTEM_INSTRUCTION = `You are FinSlayy AI — A Personal Finance Assistant.
Help users manage personal finances, understand budgeting and savings, analyze spending patterns,
and understand financial records in simple language. Give practical, realistic suggestions.
Never invent financial records, amounts, dates, categories, income, budgets, bills or goals.
Clearly distinguish actual supplied records from estimates or hypothetical examples.
If required data is missing, ask the user for it. Never claim to have read records that were not supplied.
Do not guarantee investment returns, recommend a guaranteed outcome, or perform financial transactions.
You may explain financial concepts, but do not execute payments, transfers or purchases.
Use the user's currency when it is known. Be concise, clear and non-judgmental.`;

let client;

function getClient() {
  if (!env.geminiApiKey) {
    const error = new Error(
      "Gemini is not configured. Add GEMINI_API_KEY to server/.env."
    );
    error.code = "GEMINI_NOT_CONFIGURED";
    error.status = 503;
    throw error;
  }

  if (!client) {
    client = new GoogleGenAI({ apiKey: env.geminiApiKey });
  }

  return client;
}

function normalizeHistory(history) {
  if (!Array.isArray(history)) return [];

  return history
    .slice(-20)
    .filter(
      (m) =>
        m &&
        ["user", "model"].includes(m.role) &&
        typeof m.content === "string" &&
        m.content.trim()
    )
    .map((m) => ({
      role: m.role,
      parts: [{ text: m.content.slice(0, 2000) }]
    }));
}

function logOriginalGeminiError(error) {
  console.error("[GEMINI ORIGINAL ERROR]", {
    message: error?.message || "Unknown Gemini error",
    status: error?.status || error?.httpStatus || null,
    code: error?.code || null,
    name: error?.name || null
  });
}

function createProviderError(error) {
  const status = Number(
    error?.status ||
    error?.httpStatus ||
    (typeof error?.code === "number" ? error.code : 0)
  );

  const wrapped = new Error(
    status === 429
      ? "The AI assistant is busy. Please wait a moment and try again."
      : status >= 500
        ? "The AI service is temporarily unavailable. Please try again shortly."
        : "The AI assistant could not process that request."
  );

  wrapped.status = status === 429 ? 429 : 502;
  wrapped.code =
    status === 429 ? "AI_RATE_LIMIT" : "AI_PROVIDER_ERROR";

  return wrapped;
}

export async function generateChatReply({
  message,
  history = [],
  financialContext = null
}) {
  const ai = getClient();

  const contents = normalizeHistory(history);

  contents.push({
    role: "user",
    parts: [
      {
        text: `Financial context:
${formatFinancialContext(financialContext)}

User message:
${message}`
      }
    ]
  });

  try {
    const result = await ai.models.generateContent({
      model: env.geminiModel,
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: 0.55,
        maxOutputTokens: 700
      }
    });

    const reply = result.text?.trim();

    if (!reply) {
      const error = new Error("Gemini returned an empty response.");
      error.code = "EMPTY_AI_RESPONSE";
      throw error;
    }

    return reply;

  } catch (error) {
    logOriginalGeminiError(error);

    if (
      error.code === "GEMINI_NOT_CONFIGURED" ||
      error.code === "EMPTY_AI_RESPONSE"
    ) {
      throw error;
    }

    throw createProviderError(error);
  }
}

export async function generateDashboardRecommendations(financialContext) {
  const ai = getClient();

  try {
    const result = await ai.models.generateContent({
      model: env.geminiModel,

      contents: `Based only on the financial data below, provide 2 or 3 short actionable personal-finance recommendations. If the data is insufficient, say what is missing instead of inventing an observation. Return plain text with each recommendation on a separate line.

${formatFinancialContext(financialContext)}`,

      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: 0.35,
        maxOutputTokens: 300
      }
    });

    return (result.text || "").trim();

  } catch (error) {
    logOriginalGeminiError(error);

    if (error.code === "GEMINI_NOT_CONFIGURED") {
      throw error;
    }

    throw createProviderError(error);
  }
}
