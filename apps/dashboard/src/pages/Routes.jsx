import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { apiRequest } from "../services/api.js";

const INITIAL_FORM = {
  path: "",
  method: "GET",
  upstreamUrl: "",
  cacheEnabled: false,
  ttlSeconds: "300",
};

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

function Routes() {
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [routes, setRoutes] = useState([]);

  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadingRoutes, setLoadingRoutes] = useState(false);
  const [error, setError] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState("create");
  const [editingRoute, setEditingRoute] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Load projects.
  const fetchProjects = useCallback(async () => {
    setLoadingProjects(true);
    setError("");

    try {
      const response = await apiRequest("/projects");
      const projectList = response?.data?.projects || [];

      setProjects(projectList);

      setSelectedProjectId((current) => {
        if (projectList.some((project) => project.id === current)) {
          return current;
        }

        return projectList[0]?.id || "";
      });
    } catch (err) {
      setError(err.message || "Unable to load projects.");
      toast.error(err.message || "Unable to load projects.");
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  // Load routes for the selected project.
  const fetchRoutes = useCallback(async () => {
    if (!selectedProjectId) {
      setRoutes([]);
      return;
    }

    setLoadingRoutes(true);

    try {
      const response = await apiRequest(
        `/projects/${selectedProjectId}/routes`,
      );

      setRoutes(response?.data?.routes || []);
    } catch (err) {
      toast.error(err.message || "Unable to load routes.");
      setRoutes([]);
    } finally {
      setLoadingRoutes(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  useEffect(() => {
    fetchRoutes();
  }, [fetchRoutes]);

  function handleChange(event) {
    const { name, value, type, checked } = event.target;

    setForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function openCreateModal() {
    setModalMode("create");
    setEditingRoute(null);
    setForm(INITIAL_FORM);
    setShowModal(true);
  }

  function openEditModal(route) {
    setModalMode("edit");
    setEditingRoute(route);

    setForm({
      path: route.path || "",
      method: route.method || "GET",
      upstreamUrl: route.upstreamUrl || "",
      cacheEnabled: route.cache?.enabled ?? false,
      ttlSeconds: String(route.cache?.ttlSeconds ?? 300),
    });

    setShowModal(true);
  }

  function closeModal() {
    if (submitting) return;

    setShowModal(false);
    setModalMode("create");
    setEditingRoute(null);
    setForm(INITIAL_FORM);
  }

  function validateForm() {
    const path = form.path.trim();
    const upstreamUrl = form.upstreamUrl.trim();
    const ttl = Number(form.ttlSeconds);

    if (!path || !path.startsWith("/")) {
      toast.error('Route path must start with "/".');
      return false;
    }

    if (!HTTP_METHODS.includes(form.method)) {
      toast.error("Please select a valid HTTP method.");
      return false;
    }

    try {
      const parsedUrl = new URL(upstreamUrl);

      if (
        !["http:", "https:"].includes(parsedUrl.protocol) ||
        parsedUrl.username ||
        parsedUrl.password
      ) {
        toast.error("Please enter a valid HTTP or HTTPS upstream URL.");
        return false;
      }
    } catch {
      toast.error("Please enter a valid upstream URL.");
      return false;
    }

    if (!Number.isInteger(ttl) || ttl < 1) {
      toast.error("Cache TTL must be a positive integer.");
      return false;
    }

    return true;
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!validateForm() || submitting || !selectedProjectId) return;

    setSubmitting(true);

    const payload = {
      path: form.path.trim(),
      method: form.method,
      upstreamUrl: form.upstreamUrl.trim(),
      cache: {
        enabled: form.cacheEnabled,
        ttlSeconds: Number(form.ttlSeconds),
      },
    };

    try {
      if (modalMode === "edit") {
        await apiRequest(
          `/projects/${selectedProjectId}/routes/${editingRoute.id}`,
          {
            method: "PATCH",
            body: payload,
          },
        );

        toast.success("Route updated successfully!");
      } else {
        await apiRequest(`/projects/${selectedProjectId}/routes`, {
          method: "POST",
          body: payload,
        });

        toast.success("Route created successfully!");
      }

      setShowModal(false);
      setForm(INITIAL_FORM);
      setEditingRoute(null);
      setModalMode("create");

      await fetchRoutes();
    } catch (err) {
      toast.error(
        err.message ||
          (modalMode === "edit"
            ? "Unable to update route."
            : "Unable to create route."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteRoute() {
    if (!deleteTarget || deleting || !selectedProjectId) return;

    setDeleting(true);

    try {
      await apiRequest(
        `/projects/${selectedProjectId}/routes/${deleteTarget.id}`,
        {
          method: "DELETE",
        },
      );

      toast.success("Route deleted successfully!");
      setDeleteTarget(null);

      await fetchRoutes();
    } catch (err) {
      toast.error(err.message || "Unable to delete route.");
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
          <h1>API Routes</h1>
          <p>Configure and manage the routes handled by your gateway.</p>
        </div>

        <button
          type="button"
          className="primary-button"
          onClick={openCreateModal}
          disabled={!selectedProjectId || loadingProjects}
        >
          + Create Route
        </button>
      </div>

      {/* Project selector */}
      <div className="projects-toolbar api-keys-toolbar">
        <div className="api-key-project-selector">
          <label htmlFor="routes-project">Select project</label>

          <select
            id="routes-project"
            value={selectedProjectId}
            onChange={(event) => setSelectedProjectId(event.target.value)}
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
          {routes.length} {routes.length === 1 ? "route" : "routes"}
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
          <p>Create a project before configuring API routes.</p>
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

          {loadingRoutes ? (
            <div className="page-state">
              <p>Loading routes...</p>
            </div>
          ) : routes.length === 0 ? (
            <div className="page-state">
              <h2>No routes configured</h2>
              <p>
                Create your first API route to connect an endpoint to its
                upstream service.
              </p>

              <button
                type="button"
                className="primary-button"
                onClick={openCreateModal}
              >
                + Create your first route
              </button>
            </div>
          ) : (
            <div className="api-routes-list">
              {routes.map((route) => (
                <article className="api-route-card" key={route.id}>
                  <div className="api-route-main">
                    <div className="api-route-heading">
                      <span
                        className={`http-method method-${route.method.toLowerCase()}`}
                      >
                        {route.method}
                      </span>

                      <h3>{route.path}</h3>
                    </div>

                    <div className="api-route-upstream">
                      <span>UPSTREAM URL</span>
                      <p title={route.upstreamUrl}>{route.upstreamUrl}</p>
                    </div>
                  </div>

                  <div className="api-route-footer">
                    <div className="api-route-cache">
                      <span
                        className={`cache-indicator ${
                          route.cache?.enabled
                            ? "cache-enabled"
                            : "cache-disabled"
                        }`}
                      >
                        {route.cache?.enabled
                          ? "Cache enabled"
                          : "Cache disabled"}
                      </span>

                      {route.cache?.enabled && (
                        <span className="cache-ttl">
                          TTL: {route.cache.ttlSeconds}s
                        </span>
                      )}
                    </div>

                    <div className="project-card-actions">
                      <button
                        type="button"
                        className="project-edit-button"
                        onClick={() => openEditModal(route)}
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        className="project-delete-button"
                        onClick={() => setDeleteTarget(route)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* Create / Edit modal */}
      {showModal && (
        <div className="project-modal-overlay">
          <section
            className="project-modal route-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="route-modal-title"
          >
            {/* Fixed header */}
            <div className="project-modal-header">
              <div>
                <h2 id="route-modal-title">
                  {modalMode === "edit" ? "Edit API Route" : "Create API Route"}
                </h2>

                <p>Configure the endpoint and its upstream destination.</p>
              </div>

              <button
                type="button"
                className="project-modal-close"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              {/* Scrollable form body */}
              <div className="project-modal-body">
                <div className="project-form-field">
                  <label htmlFor="route-method">HTTP Method</label>

                  <select
                    id="route-method"
                    name="method"
                    value={form.method}
                    onChange={handleChange}
                  >
                    {HTTP_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="project-form-field">
                  <label htmlFor="route-path">Route Path</label>

                  <input
                    id="route-path"
                    name="path"
                    type="text"
                    placeholder="/users or /users/:id"
                    value={form.path}
                    onChange={handleChange}
                    required
                  />

                  <small>The path must begin with a forward slash (/).</small>
                </div>

                <div className="project-form-field">
                  <label htmlFor="route-upstream">Upstream URL</label>

                  <input
                    id="route-upstream"
                    name="upstreamUrl"
                    type="url"
                    placeholder="https://api.example.com/users"
                    value={form.upstreamUrl}
                    onChange={handleChange}
                    required
                  />
                </div>

                <div className="route-cache-settings">
                  <label className="route-cache-toggle">
                    <input
                      type="checkbox"
                      name="cacheEnabled"
                      checked={form.cacheEnabled}
                      onChange={handleChange}
                    />

                    <span>Enable response caching</span>
                  </label>

                  <p>
                    Cache eligible responses to reduce upstream requests and
                    improve performance.
                  </p>

                  {form.cacheEnabled && (
                    <div className="project-form-field">
                      <label htmlFor="route-ttl">Cache TTL (seconds)</label>

                      <input
                        id="route-ttl"
                        name="ttlSeconds"
                        type="number"
                        min="1"
                        step="1"
                        value={form.ttlSeconds}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Fixed footer */}
              <div className="project-modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={closeModal}
                  disabled={submitting}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={submitting}
                >
                  {submitting
                    ? "Saving..."
                    : modalMode === "edit"
                      ? "Save Changes"
                      : "Create Route"}
                </button>
              </div>
            </form>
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
            aria-labelledby="delete-route-title"
          >
            <div className="delete-modal-icon">!</div>

            <h2 id="delete-route-title">Delete API Route?</h2>

            <p>
              Delete{" "}
              <strong>
                {deleteTarget.method} {deleteTarget.path}
              </strong>
              ?
            </p>

            <div className="delete-warning">
              <strong>This action cannot be undone.</strong>
              <p>
                Requests to this route will no longer be handled by the gateway.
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
                onClick={handleDeleteRoute}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete Route"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default Routes;
