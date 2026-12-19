import OpenAI from "openai";
import env from "../../../config/env.js";

let groqClient = null;

function getGroqClient() {
  if (!env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  if (!groqClient) {
    groqClient = new OpenAI({
      apiKey: env.GROQ_API_KEY,
      baseURL: "https://api.groq.com/openai/v1",
    });
  }

  return groqClient;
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
    throw new Error("Groq returned an invalid explanation structure");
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
    throw new Error("Groq returned incomplete explanation fields");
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

  const ai = getGroqClient();

  const response = await ai.chat.completions.create({
    model: env.GROQ_MODEL,

    messages: [
      {
        role: "system",
        content: `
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
      },
      {
        role: "user",
        content: JSON.stringify(errorContext),
      },
    ],

    response_format: {
      type: "json_schema",
      json_schema: {
        name: "error_explanation",
        strict: true,
        schema: {
          type: "object",
          properties: {
            summary: { type: "string" },
            likelyCause: { type: "string" },
            impact: { type: "string" },
            recommendedChecks: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["summary", "likelyCause", "impact", "recommendedChecks"],
          additionalProperties: false,
        },
      },
    },

    temperature: 0.2,
    max_tokens: 1200,
  });

  const output = response.choices?.[0]?.message?.content?.trim();

  if (!output) {
    throw new Error("Groq returned an empty explanation");
  }

  let parsedExplanation;

  try {
    parsedExplanation = JSON.parse(output);
  } catch {
    throw new Error("Groq returned invalid JSON");
  }

  return validateExplanation(parsedExplanation);
}

// Generate descriptions for registered API routes.
async function generateDocumentation(routeContext) {
  if (
    !routeContext ||
    typeof routeContext !== "object" ||
    Array.isArray(routeContext) ||
    !Array.isArray(routeContext.routes) ||
    routeContext.routes.length === 0
  ) {
    throw new Error("A valid route context is required");
  }

  const ai = getGroqClient();

  const response = await ai.chat.completions.create({
    model: env.GROQ_MODEL,

    messages: [
      {
        role: "system",
        content: `
          You are an expert API documentation engineer.

          Generate descriptive information for registered REST API endpoints.

          The backend constructs the final OpenAPI document.
          Your responsibility is ONLY to generate endpoint descriptions.

          STRICT RULES:

          1. Return valid JSON only.
          2. Return an object containing an "operations" array.
          3. Include exactly one operation for every supplied route.
          4. Copy each supplied HTTP method exactly.
          5. Copy each supplied route path exactly.
          6. Never rename, normalize, modify, or invent paths.
          7. Every operation must contain:
             - method
             - path
             - summary
             - description
          8. Write concise and meaningful summaries and descriptions.
          9. Use only the supplied project and route information.
          10. Do not invent request bodies, parameters, response schemas,
              authentication requirements, or response status codes.
          11. Do not include upstream URLs, API keys, credentials,
              request logs, or internal infrastructure information.
          12. Do not generate OpenAPI version, info, servers, paths,
              responses, or any other OpenAPI document structure.
          13. If endpoint behavior is unclear, explicitly mention
              that its behavior is not specified in the supplied route configuration.
          14. If multiple methods share a path, return a separate
              operation for each method.
        `,
      },
      {
        role: "user",
        content: JSON.stringify(routeContext),
      },
    ],

    response_format: {
      type: "json_object",
    },

    temperature: 0.2,
    max_tokens: 3000,
  });

  const output = response.choices?.[0]?.message?.content?.trim();

  if (!output) {
    throw new Error("Groq returned empty API documentation descriptions");
  }

  let parsedResult;

  try {
    parsedResult = JSON.parse(output);
  } catch {
    throw new Error("Groq returned invalid documentation JSON");
  }

  if (
    !parsedResult ||
    typeof parsedResult !== "object" ||
    !Array.isArray(parsedResult.operations)
  ) {
    throw new Error("Groq returned an invalid operations structure");
  }

  return parsedResult.operations;
}

export { explainError, generateDocumentation };

export default {
  explainError,
  generateDocumentation,
};
