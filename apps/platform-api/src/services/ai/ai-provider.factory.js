import env from "../../config/env.js";

import geminiProvider from "./providers/gemini.provider.js";
import openaiProvider from "./providers/openai.provider.js";
import groqProvider from "./providers/groq.provider.js";

function getAIProvider(providerName = env.AI_PROVIDER) {
  const provider = providerName.toLowerCase();

  switch (provider) {
    case "gemini":
      return geminiProvider;

    case "openai":
      return openaiProvider;

    case "groq":
      return groqProvider;

    default:
      throw new Error(
        `Unsupported AI provider: ${provider}. Supported providers: gemini, openai, groq`,
      );
  }
}

export { getAIProvider };

export default getAIProvider;
