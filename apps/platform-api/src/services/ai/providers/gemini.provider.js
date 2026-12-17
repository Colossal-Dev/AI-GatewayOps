import { GoogleGenAI } from "@google/genai";
import env from "../../../config/env.js";

let geminiClient = null;

function getGeminiClient() {
  if (!env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
    });
  }

  return geminiClient;
}

function validateExplanation(explanation) {
  if (
    !explanation ||
    typeof explanation !== "object" ||
    typeof explanation.summary !== "string" ||
    typeof explanation.likelyCause !== "string" ||
    typeof explanation.impact !== "string" ||
    !Array.isArray(explanation.recommendedChecks) ||
    !explanation.recommendedChecks.every((check) => typeof check === "string")
  ) {
    throw new Error("Gemini returned an invalid explanation structure");
  }

  const result = {
    summary: explanation.summary.trim(),
    likelyCause: explanation.likelyCause.trim(),
    impact: explanation.impact.trim(),
    recommendedChecks: explanation.recommendedChecks.map((check) =>
      check.trim(),
    ),
  };

  if (
    !result.summary ||
    !result.likelyCause ||
    !result.impact ||
    result.recommendedChecks.length === 0 ||
    result.recommendedChecks.some((check) => !check)
  ) {
    throw new Error("Gemini returned incomplete explanation fields");
  }

  return result;
}

async function explainError(errorContext) {
  if (
    !errorContext ||
    typeof errorContext !== "object" ||
    Array.isArray(errorContext)
  ) {
    throw new Error("A valid error context is required");
  }

  const ai = getGeminiClient();

  const interaction = await ai.interactions.create({
    model: env.GEMINI_MODEL,
    store: false,

    system_instruction: `
      You are an experienced backend engineer helping developers
      understand API Gateway errors.

      Explain errors in simple, technically accurate language.
      Use only the supplied error context.
      Do not invent details that are not provided.

      Return a structured JSON explanation containing:
      - summary: What happened.
      - likelyCause: The most likely cause.
      - impact: The possible impact.
      - recommendedChecks: Practical debugging steps.

      If the available information is insufficient to identify
      the exact cause, clearly state that in likelyCause.
    `,

    input: JSON.stringify(errorContext),

    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          summary: {
            type: "string",
          },
          likelyCause: {
            type: "string",
          },
          impact: {
            type: "string",
          },
          recommendedChecks: {
            type: "array",
            items: {
              type: "string",
            },
          },
        },
        required: ["summary", "likelyCause", "impact", "recommendedChecks"],
      },
    },

    generation_config: {
      temperature: 0.2,
      max_output_tokens: 1200,
    },
  });

  const output = interaction.output_text?.trim();

  if (!output) {
    throw new Error("Gemini returned an empty explanation");
  }

  let parsedExplanation;

  try {
    parsedExplanation = JSON.parse(output);
  } catch {
    throw new Error("Gemini returned invalid JSON");
  }

  return validateExplanation(parsedExplanation);
}

export { explainError };

export default {
  explainError,
};
