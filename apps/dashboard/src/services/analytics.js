import { apiRequest } from "./api.js";

// Fetch all analytics data for one selected project.
export async function getProjectAnalytics(
  projectId,
  { from, to, limit = 20 } = {},
) {
  if (!projectId) {
    throw new Error("Project ID is required.");
  }

  const params = new URLSearchParams();

  if (from) params.set("from", from);
  if (to) params.set("to", to);

  const query = params.toString();
  const queryString = query ? `?${query}` : "";

  const requests = await Promise.all([
    apiRequest(`/projects/${projectId}/analytics/overview${queryString}`),

    apiRequest(`/projects/${projectId}/analytics/requests${queryString}`),

    apiRequest(`/projects/${projectId}/analytics/status-codes${queryString}`),

    apiRequest(`/projects/${projectId}/analytics/top-routes${queryString}`),

    apiRequest(
      `/projects/${projectId}/analytics/recent-requests${queryString}${queryString ? "&" : "?"}limit=${limit}`,
    ),
  ]);

  return {
    overview: requests[0]?.data?.overview || {},
    requests: requests[1]?.data?.requests || [],
    statusCodes: requests[2]?.data?.statusCodes || [],
    topRoutes: requests[3]?.data?.topRoutes || [],
    recentRequests: requests[4]?.data?.recentRequests || [],
    dateRange: requests[0]?.data?.dateRange || null,
  };
}

// Generate or retrieve an AI explanation for a failed request.
export async function explainRequestError(projectId, requestId) {
  if (!projectId || !requestId) {
    throw new Error("Project ID and request ID are required.");
  }

  const response = await apiRequest(
    `/projects/${projectId}/requests/${requestId}/explain`,
    {
      method: "POST",
    },
  );

  return response?.data;
}
