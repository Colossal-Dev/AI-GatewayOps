import { useCallback, useEffect, useState } from "react";

import { apiRequest } from "../services/api.js";

import {
  getDocumentation,
  generateDocumentation,
  regenerateDocumentation,
} from "../services/documentation.js";

import "../styles/documentation.css";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function isDocumentationMissing(error) {
  return (
    error?.status === 404 ||
    error?.code === "DOCUMENTATION_NOT_FOUND" ||
    error?.message?.includes("has not been generated")
  );
}

// Highlight JSON keys, strings, numbers and boolean values.
function highlightJson(json) {
  const tokenRegex =
    /("(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b)/g;

  const parts = json.split(tokenRegex);

  return parts.map((part, index) => {
    if (!part) return null;

    let className = "";

    if (/^"(?:\\.|[^"\\])*"\s*:$/.test(part)) {
      className = "documentation-json-key";
    } else if (/^"(?:\\.|[^"\\])*"$/.test(part)) {
      className = "documentation-json-string";
    } else if (/^-?\d/.test(part)) {
      className = "documentation-json-number";
    } else if (/^(true|false|null)$/.test(part)) {
      className = "documentation-json-boolean";
    } else {
      return part;
    }

    return (
      <span className={className} key={index}>
        {part}
      </span>
    );
  });
}

export default function Documentation() {
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");

  const [documentation, setDocumentation] = useState(null);

  const [projectsLoading, setProjectsLoading] = useState(true);
  const [documentationLoading, setDocumentationLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  // Fetch available projects.
  useEffect(() => {
    let active = true;

    async function fetchProjects() {
      try {
        setProjectsLoading(true);
        setError("");

        const response = await apiRequest("/projects");
        const projectList = response?.data?.projects || [];

        if (!active) return;

        setProjects(projectList);

        if (projectList.length > 0) {
          setSelectedProjectId(projectList[0].id);
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Unable to load projects.");
        }
      } finally {
        if (active) {
          setProjectsLoading(false);
        }
      }
    }

    fetchProjects();

    return () => {
      active = false;
    };
  }, []);

  // Fetch saved documentation whenever the selected project changes.
  const fetchDocumentation = useCallback(async () => {
    if (!selectedProjectId) {
      setDocumentation(null);
      return;
    }

    try {
      setDocumentationLoading(true);
      setError("");
      setDocumentation(null);

      const result = await getDocumentation(selectedProjectId);

      setDocumentation(result);
    } catch (err) {
      if (isDocumentationMissing(err)) {
        setDocumentation(null);
        setError("");
      } else {
        setDocumentation(null);
        setError(err.message || "Unable to load API documentation.");
      }
    } finally {
      setDocumentationLoading(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    fetchDocumentation();
  }, [fetchDocumentation]);

  // Generate documentation or retrieve the existing cached version.
  async function handleGenerate() {
    if (!selectedProjectId || actionLoading) return;

    try {
      setActionLoading(true);
      setError("");

      const result = await generateDocumentation(selectedProjectId);

      setDocumentation(result);
    } catch (err) {
      setError(err.message || "Unable to generate API documentation.");
    } finally {
      setActionLoading(false);
    }
  }

  // Force regeneration even when a cached document exists.
  async function handleRegenerate() {
    if (!selectedProjectId || actionLoading) return;

    try {
      setActionLoading(true);
      setError("");

      const result = await regenerateDocumentation(selectedProjectId);

      setDocumentation(result);
    } catch (err) {
      setError(err.message || "Unable to regenerate API documentation.");
    } finally {
      setActionLoading(false);
    }
  }

  // Copy the original, unmodified OpenAPI JSON.
  async function handleCopy() {
    if (!documentation?.document) return;

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(documentation.document, null, 2),
      );

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setError("Unable to copy documentation to clipboard.");
    }
  }

  const hasDocument = Boolean(documentation?.document);

  const selectedProject = projects.find(
    (project) => project.id === selectedProjectId,
  );

  if (projectsLoading) {
    return (
      <div className="documentation-page">
        <div className="documentation-state">Loading projects...</div>
      </div>
    );
  }

  return (
    <div className="documentation-page">
      {/* Page Header */}
      <div className="documentation-header">
        <div>
          <h1>API Documentation</h1>
          <p>
            Generate and manage OpenAPI documentation for your registered API
            routes.
          </p>
        </div>
      </div>

      {/* Project Selection */}
      <section className="documentation-toolbar">
        <div className="documentation-project-select">
          <label htmlFor="documentation-project">Select Project</label>

          <select
            id="documentation-project"
            value={selectedProjectId}
            onChange={(event) => setSelectedProjectId(event.target.value)}
            disabled={actionLoading}
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>

        {hasDocument && (
          <button
            type="button"
            className="documentation-regenerate-button"
            onClick={handleRegenerate}
            disabled={actionLoading || documentationLoading}
          >
            {actionLoading ? "Regenerating..." : "↻ Regenerate"}
          </button>
        )}
      </section>

      {/* No Projects */}
      {projects.length === 0 ? (
        <div className="documentation-state">
          <h2>No projects found</h2>
          <p>
            Create an API project and register routes before generating
            documentation.
          </p>
        </div>
      ) : (
        <>
          {/* Error Message */}
          {error && (
            <div className="documentation-error">
              <span>{error}</span>

              <button
                type="button"
                onClick={fetchDocumentation}
                disabled={documentationLoading}
              >
                Retry
              </button>
            </div>
          )}

          {/* Loading */}
          {documentationLoading && (
            <div className="documentation-state">
              Loading API documentation...
            </div>
          )}

          {/* Empty State */}
          {!documentationLoading && !error && !hasDocument && (
            <section className="documentation-empty">
              <div className="documentation-empty-icon">{"{}"}</div>

              <h2>Documentation not generated yet</h2>

              <p>
                Generate OpenAPI documentation for{" "}
                <strong>{selectedProject?.name}</strong>. AI GatewayOps will use
                your registered API routes to create the document.
              </p>

              <button
                type="button"
                className="documentation-generate-button"
                onClick={handleGenerate}
                disabled={actionLoading}
              >
                {actionLoading
                  ? "Generating documentation..."
                  : "Generate Documentation"}
              </button>
            </section>
          )}

          {/* Generated Documentation */}
          {!documentationLoading && hasDocument && (
            <>
              {/* Metadata */}
              <section className="documentation-metadata">
                <div className="documentation-meta-card">
                  <span>STATUS</span>

                  <strong
                    className={
                      documentation.stale
                        ? "documentation-stale"
                        : "documentation-current"
                    }
                  >
                    {documentation.stale ? "Stale" : "Up to date"}
                  </strong>
                </div>

                <div className="documentation-meta-card">
                  <span>OPENAPI VERSION</span>
                  <strong>{documentation.document.openapi || "—"}</strong>
                </div>

                <div className="documentation-meta-card">
                  <span>AI PROVIDER</span>
                  <strong>{documentation.provider || "—"}</strong>
                </div>

                <div className="documentation-meta-card">
                  <span>MODEL</span>
                  <strong>{documentation.model || "—"}</strong>
                </div>

                <div className="documentation-meta-card">
                  <span>GENERATED AT</span>
                  <strong>{formatDate(documentation.generatedAt)}</strong>
                </div>
              </section>

              {/* Stale Warning */}
              {documentation.stale && (
                <div className="documentation-warning">
                  <strong>Documentation is outdated.</strong>

                  <p>
                    Your registered API routes or project information have
                    changed. Regenerate the documentation to synchronize it.
                  </p>
                </div>
              )}

              {/* Document Viewer */}
              <section className="documentation-panel">
                <div className="documentation-panel-header">
                  <div>
                    <h2>OpenAPI Specification</h2>
                    <p>Generated API documentation in JSON format.</p>
                  </div>

                  <button
                    type="button"
                    className="documentation-copy-button"
                    onClick={handleCopy}
                  >
                    {copied ? "✓ Copied!" : "Copy JSON"}
                  </button>
                </div>

                <pre className="documentation-code">
                  <code>
                    {highlightJson(
                      JSON.stringify(documentation.document, null, 2),
                    )}
                  </code>
                </pre>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
