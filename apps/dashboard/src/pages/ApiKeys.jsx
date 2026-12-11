import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { apiRequest } from "../services/api.js";

function ApiKeys() {
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [apiKeys, setApiKeys] = useState([]);

  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [error, setError] = useState("");
  const [generatedKey, setGeneratedKey] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Load projects when the page opens.
  const fetchProjects = useCallback(async () => {
    setLoadingProjects(true);
    setError("");

    try {
      const response = await apiRequest("/projects");
      const projectList = response?.data?.projects || [];

      setProjects(projectList);

      if (projectList.length > 0) {
        setSelectedProjectId((current) => {
          const stillExists = projectList.some(
            (project) => project.id === current,
          );

          return stillExists ? current : projectList[0].id;
        });
      } else {
        setSelectedProjectId("");
      }
    } catch (err) {
      setError(err.message || "Unable to load projects.");
      toast.error(err.message || "Unable to load projects.");
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  // Load API keys for the selected project.
  const fetchApiKeys = useCallback(async () => {
    if (!selectedProjectId) {
      setApiKeys([]);
      return;
    }

    setLoadingKeys(true);

    try {
      const response = await apiRequest(
        `/projects/${selectedProjectId}/api-keys`,
      );

      setApiKeys(response?.data?.apiKeys || []);
    } catch (err) {
      toast.error(err.message || "Unable to load API keys.");
      setApiKeys([]);
    } finally {
      setLoadingKeys(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  useEffect(() => {
    fetchApiKeys();
  }, [fetchApiKeys]);

  // Generate a new API key.
  async function handleGenerateKey() {
    if (!selectedProjectId || generating) return;

    setGenerating(true);

    try {
      const response = await apiRequest(
        `/projects/${selectedProjectId}/api-keys`,
        {
          method: "POST",
        },
      );

      const data = response?.data;

      if (!data?.apiKeyHeader) {
        throw new Error("The server did not return the generated API key.");
      }

      // Keep the plaintext key only in temporary component state.
      setGeneratedKey({
        keyId: data.apiKey?.keyId,
        apiKeyHeader: data.apiKeyHeader,
        createdAt: data.apiKey?.createdAt,
      });

      toast.success("API key generated successfully!");

      await fetchApiKeys();
    } catch (err) {
      toast.error(err.message || "Unable to generate API key.");
    } finally {
      setGenerating(false);
    }
  }

  // Copy the complete API key.
  async function handleCopyKey(value) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("API key copied to clipboard!");
    } catch {
      toast.error("Unable to copy. Please copy the key manually.");
    }
  }

  // Delete an existing API key.
  async function handleDeleteKey() {
    if (!deleteTarget || deleting || !selectedProjectId) return;

    setDeleting(true);

    try {
      await apiRequest(
        `/projects/${selectedProjectId}/api-keys/${deleteTarget.id}`,
        {
          method: "DELETE",
        },
      );

      toast.success("API key deleted successfully!");

      setDeleteTarget(null);
      await fetchApiKeys();
    } catch (err) {
      toast.error(err.message || "Unable to delete API key.");
    } finally {
      setDeleting(false);
    }
  }

  const selectedProject = projects.find(
    (project) => project.id === selectedProjectId,
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>API Keys</h1>
          <p>Generate and manage credentials for your API projects.</p>
        </div>

        <button
          type="button"
          className="primary-button"
          onClick={handleGenerateKey}
          disabled={!selectedProjectId || generating || loadingProjects}
        >
          {generating ? "Generating..." : "+ Generate API Key"}
        </button>
      </div>

      {/* Project selector */}
      <div className="projects-toolbar api-keys-toolbar">
        <div className="api-key-project-selector">
          <label htmlFor="api-key-project">Select project</label>

          <select
            id="api-key-project"
            value={selectedProjectId}
            onChange={(event) => {
              setSelectedProjectId(event.target.value);
              setGeneratedKey(null);
            }}
            disabled={loadingProjects || projects.length === 0}
          >
            {projects.length === 0 ? (
              <option value="">No projects available</option>
            ) : (
              projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))
            )}
          </select>
        </div>

        <span>
          {apiKeys.length} {apiKeys.length === 1 ? "API key" : "API keys"}
        </span>
      </div>

      {loadingProjects ? (
        <div className="page-state">
          <p>Loading projects...</p>
        </div>
      ) : error ? (
        <div className="page-state">
          <p>{error}</p>
          <button
            type="button"
            className="primary-button"
            onClick={fetchProjects}
          >
            Try again
          </button>
        </div>
      ) : projects.length === 0 ? (
        <div className="page-state">
          <h2>No projects available</h2>
          <p>Create a project before generating API keys.</p>
        </div>
      ) : (
        <>
          <div className="api-key-project-info">
            <div>
              <span>SELECTED PROJECT</span>
              <h3>{selectedProject?.name}</h3>
            </div>

            <span
              className={`project-status status-${selectedProject?.status}`}
            >
              {selectedProject?.status}
            </span>
          </div>

          <div className="api-keys-section">
            <div className="api-keys-section-header">
              <div>
                <h2>Your API Keys</h2>
                <p>Manage the credentials associated with this project.</p>
              </div>
            </div>

            {loadingKeys ? (
              <div className="page-state">
                <p>Loading API keys...</p>
              </div>
            ) : apiKeys.length === 0 ? (
              <div className="page-state">
                <h2>No API keys yet</h2>
                <p>
                  Generate your first API key to authenticate requests through
                  the gateway.
                </p>
              </div>
            ) : (
              <div className="api-keys-list">
                {apiKeys.map((key) => (
                  <article className="api-key-card" key={key.id}>
                    <div className="api-key-card-main">
                      <div className="api-key-icon" aria-hidden="true">
                        <span>⌘</span>
                      </div>

                      <div className="api-key-details">
                        <h3>{key.keyId}</h3>
                        <p>
                          Created{" "}
                          {key.createdAt
                            ? new Date(key.createdAt).toLocaleString()
                            : "Recently"}
                        </p>
                      </div>
                    </div>

                    <div className="api-key-card-actions">
                      <span
                        className={`project-status ${
                          key.status === "active"
                            ? "status-active"
                            : "status-disabled"
                        }`}
                      >
                        {key.status}
                      </span>

                      <button
                        type="button"
                        className="project-delete-button"
                        onClick={() => setDeleteTarget(key)}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Generated key: shown only once */}
      {generatedKey && (
        <div className="project-modal-overlay">
          <section
            className="generated-key-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="generated-key-title"
          >
            <button
              type="button"
              className="generated-key-close"
              onClick={() => setGeneratedKey(null)}
              aria-label="Close generated API key dialog"
            >
              ×
            </button>
            <div className="generated-key-icon">✓</div>

            <h2 id="generated-key-title">API Key Generated</h2>

            <p>
              Copy your API key now. For security reasons, the complete key will
              not be shown again.
            </p>

            <div className="generated-key-warning">
              <strong>Important:</strong> Store this key securely. Anyone with
              this key may be able to access your API.
            </div>

            <label htmlFor="generated-api-key">Your API key</label>

            <div className="generated-key-copy">
              <input
                id="generated-api-key"
                type="text"
                value={generatedKey.apiKeyHeader}
                readOnly
              />

              <button
                type="button"
                className="primary-button"
                onClick={() => handleCopyKey(generatedKey.apiKeyHeader)}
              >
                Copy
              </button>
            </div>

            <div className="generated-key-modal-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => setGeneratedKey(null)}
              >
                I've copied my key
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <div className="project-modal-overlay">
          <section
            className="project-delete-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-api-key-title"
          >
            <div className="delete-modal-icon">!</div>

            <h2 id="delete-api-key-title">Delete API Key?</h2>

            <p>Are you sure you want to delete this API key?</p>

            <div className="delete-warning">
              <strong>This action cannot be undone.</strong>
              <p>
                Applications using this key will no longer be able to
                authenticate with the gateway.
              </p>
            </div>

            <div className="project-modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Cancel
              </button>

              <button
                type="button"
                className="project-confirm-delete"
                onClick={handleDeleteKey}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete API Key"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default ApiKeys;
