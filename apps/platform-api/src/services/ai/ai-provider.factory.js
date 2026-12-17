import env from "../../config/env.js";
import geminiProvider from "./providers/gemini.provider.js";

/**
 * Returns the configured AI provider.
 * All providers must implement the explainError(errorContext) method.
 */
function getAIProvider() {
  const provider = env.AI_PROVIDER.toLowerCase();

  switch (provider) {
    case "gemini":
      return geminiProvider;

    default:
      throw new Error(
        `Unsupported AI provider: ${provider}. Supported providers: gemini`,
      );
  }
}

export { getAIProvider };

export default getAIProvider;
