import { apiRequest } from "./api.js";

// Retrieve previously generated API documentation.
export async function getDocumentation(projectId) {
  if (!projectId) {
    throw new Error("Project ID is required.");
  }

  const response = await apiRequest(`/projects/${projectId}/documentation`);

  return response?.data;
}

// Generate documentation or retrieve the existing cached document.
export async function generateDocumentation(projectId) {
  if (!projectId) {
    throw new Error("Project ID is required.");
  }

  const response = await apiRequest(
    `/projects/${projectId}/documentation/generate`,
    {
      method: "POST",
    },
  );

  return response?.data;
}

// Force regeneration, bypassing the existing documentation cache.
export async function regenerateDocumentation(projectId) {
  if (!projectId) {
    throw new Error("Project ID is required.");
  }

  const response = await apiRequest(
    `/projects/${projectId}/documentation/generate?force=true`,
    {
      method: "POST",
    },
  );

  return response?.data;
}
