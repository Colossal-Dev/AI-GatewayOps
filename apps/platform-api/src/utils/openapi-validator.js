const ALLOWED_METHODS = ["get", "post", "put", "patch", "delete"];

const STANDARD_HTTP_METHODS = [
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options",
  "trace",
  "connect",
];

const ALLOWED_PATH_ITEM_FIELDS = [
  "summary",
  "description",
  "servers",
  "parameters",
  "$ref",
];

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

// Convert Express route parameters into OpenAPI path parameters.
// Example: /users/:id -> /users/{id}
function normalizeRoutePath(path) {
  if (!isNonEmptyString(path)) {
    throw new Error("Registered route contains an invalid path");
  }

  return path.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, "{$1}");
}

function validateOperation(operation, method, path) {
  if (!operation || typeof operation !== "object" || Array.isArray(operation)) {
    throw new Error(
      `Invalid operation definition: ${method.toUpperCase()} ${path}`,
    );
  }

  if (!isNonEmptyString(operation.summary)) {
    throw new Error(
      `Missing operation summary: ${method.toUpperCase()} ${path}`,
    );
  }

  if (!isNonEmptyString(operation.description)) {
    throw new Error(
      `Missing operation description: ${method.toUpperCase()} ${path}`,
    );
  }

  if (
    !operation.responses ||
    typeof operation.responses !== "object" ||
    Array.isArray(operation.responses) ||
    Object.keys(operation.responses).length === 0
  ) {
    throw new Error(
      `Missing or invalid responses: ${method.toUpperCase()} ${path}`,
    );
  }

  for (const [statusCode, response] of Object.entries(operation.responses)) {
    if (
      !isNonEmptyString(statusCode) ||
      !response ||
      typeof response !== "object" ||
      Array.isArray(response) ||
      !isNonEmptyString(response.description)
    ) {
      throw new Error(
        `Invalid response definition for ${method.toUpperCase()} ${path}`,
      );
    }
  }
}

function validateOpenApiDocument(document, registeredRoutes) {
  if (!document || typeof document !== "object" || Array.isArray(document)) {
    throw new Error("OpenAPI document must be a valid object");
  }

  if (document.openapi !== "3.1.0") {
    throw new Error("OpenAPI version must be 3.1.0");
  }

  if (
    !document.info ||
    typeof document.info !== "object" ||
    Array.isArray(document.info) ||
    !isNonEmptyString(document.info.title) ||
    !isNonEmptyString(document.info.version) ||
    !isNonEmptyString(document.info.description)
  ) {
    throw new Error("OpenAPI document contains invalid info");
  }

  // V1 uses the relative Gateway base URL.
  if (
    !Array.isArray(document.servers) ||
    document.servers.length !== 1 ||
    document.servers[0]?.url !== "/proxy"
  ) {
    throw new Error("OpenAPI server URL must be /proxy");
  }

  if (!isNonEmptyString(document.servers[0].description)) {
    throw new Error("OpenAPI server description is missing");
  }

  if (!Array.isArray(registeredRoutes) || registeredRoutes.length === 0) {
    throw new Error("No registered routes are available for documentation");
  }

  if (
    !document.paths ||
    typeof document.paths !== "object" ||
    Array.isArray(document.paths)
  ) {
    throw new Error("OpenAPI document must contain valid paths");
  }

  const registeredOperations = new Set();

  for (const route of registeredRoutes) {
    if (
      !route ||
      !isNonEmptyString(route.path) ||
      !isNonEmptyString(route.method)
    ) {
      throw new Error("A registered route contains invalid method or path");
    }

    const method = route.method.toLowerCase();

    if (!ALLOWED_METHODS.includes(method)) {
      throw new Error(`Unsupported registered HTTP method: ${route.method}`);
    }

    const path = normalizeRoutePath(route.path);
    const operationKey = `${path}:${method}`;

    if (registeredOperations.has(operationKey)) {
      throw new Error(
        `Duplicate registered route: ${method.toUpperCase()} ${path}`,
      );
    }

    registeredOperations.add(operationKey);
  }

  const documentedOperations = new Set();

  for (const [path, pathItem] of Object.entries(document.paths)) {
    if (
      !path.startsWith("/") ||
      !pathItem ||
      typeof pathItem !== "object" ||
      Array.isArray(pathItem)
    ) {
      throw new Error(`Invalid OpenAPI path: ${path}`);
    }

    for (const [key, value] of Object.entries(pathItem)) {
      if (STANDARD_HTTP_METHODS.includes(key)) {
        if (!ALLOWED_METHODS.includes(key)) {
          throw new Error(
            `Unsupported HTTP method in documentation: ${key.toUpperCase()} ${path}`,
          );
        }

        const operationKey = `${path}:${key}`;

        if (!registeredOperations.has(operationKey)) {
          throw new Error(
            `AI generated an unregistered endpoint: ${key.toUpperCase()} ${path}`,
          );
        }

        validateOperation(value, key, path);
        documentedOperations.add(operationKey);
      } else if (
        !ALLOWED_PATH_ITEM_FIELDS.includes(key) &&
        !key.startsWith("x-")
      ) {
        throw new Error(`Invalid OpenAPI path item field: ${key}`);
      }
    }
  }

  // Every registered route must appear in the generated document.
  for (const operationKey of registeredOperations) {
    if (!documentedOperations.has(operationKey)) {
      const separatorIndex = operationKey.lastIndexOf(":");
      const path = operationKey.slice(0, separatorIndex);
      const method = operationKey.slice(separatorIndex + 1);

      throw new Error(
        `Missing registered endpoint: ${method.toUpperCase()} ${path}`,
      );
    }
  }

  return document;
}

export { validateOpenApiDocument, normalizeRoutePath };
