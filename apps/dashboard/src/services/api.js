const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api"
).replace(/\/+$/, "");

// Access token stays in memory, not localStorage.
let accessToken = null;

// Prevent concurrent requests from triggering multiple refresh calls.
let refreshPromise = null;

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

export function clearAccessToken() {
  accessToken = null;
}

export class ApiError extends Error {
  constructor(message, status, code = null, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

async function parseResponse(response) {
  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    return response.json();
  }

  return response.text();
}

function createApiError(response, payload) {
  const message =
    payload?.message ||
    payload?.error?.message ||
    (typeof payload === "string" ? payload : null) ||
    `Request failed with status ${response.status}`;

  return new ApiError(
    message,
    response.status,
    payload?.code || payload?.error?.code || null,
    payload,
  );
}

// Refresh access token using the httpOnly refresh-token cookie.
export async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: {
            Accept: "application/json",
          },
        });

        const payload = await parseResponse(response);

        if (!response.ok || !payload?.data?.accessToken) {
          clearAccessToken();
          throw createApiError(response, payload);
        }

        setAccessToken(payload.data.accessToken);

        return payload.data;
      } catch (error) {
        clearAccessToken();
        throw error;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

// Centralized API request function.
export async function apiRequest(
  path,
  {
    method = "GET",
    body,
    headers = {},
    auth = true,
    retryOnUnauthorized = true,
    ...fetchOptions
  } = {},
) {
  const url = `${API_BASE_URL}/${path.replace(/^\/+/, "")}`;

  const requestHeaders = new Headers(headers);
  requestHeaders.set("Accept", "application/json");

  let requestBody = body;

  if (
    body !== undefined &&
    body !== null &&
    typeof body === "object" &&
    !(typeof FormData !== "undefined" && body instanceof FormData)
  ) {
    requestHeaders.set("Content-Type", "application/json");
    requestBody = JSON.stringify(body);
  }

  if (auth && accessToken) {
    requestHeaders.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(url, {
    ...fetchOptions,
    method,
    headers: requestHeaders,
    body: requestBody,
    credentials: "include",
  });

  // Retry once after refreshing an expired access token.
  if (
    response.status === 401 &&
    auth &&
    retryOnUnauthorized &&
    !path.includes("/auth/refresh")
  ) {
    await refreshAccessToken();

    return apiRequest(path, {
      method,
      body,
      headers,
      auth,
      retryOnUnauthorized: false,
      ...fetchOptions,
    });
  }

  const payload = await parseResponse(response);

  if (!response.ok) {
    throw createApiError(response, payload);
  }

  return payload;
}

export { API_BASE_URL };
