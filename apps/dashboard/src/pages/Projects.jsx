import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";

import { apiRequest } from "../services/api.js";

const INITIAL_FORM = {
  name: "",
  upstream: "",
  description: "",
  status: "active",
};

function Projects() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [closingModal, setClosingModal] = useState(false);
  const [modalMode, setModalMode] = useState("create");
  const [editingProject, setEditingProject] = useState(null);

  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await apiRequest("/projects");
      setProjects(response?.data?.projects || []);
    } catch (err) {
      setError(err.message || "Unable to load projects.");
      toast.error(err.message || "Unable to load projects.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  function handleChange(event) {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function openCreateModal() {
    setModalMode("create");
    setEditingProject(null);
    setForm(INITIAL_FORM);
    setClosingModal(false);
    setShowCreateModal(true);
  }

  function openEditModal(project) {
    setModalMode("edit");
    setEditingProject(project);

    setForm({
      name: project.name || "",
      upstream: project.upstream || "",
      description: project.description || "",
      status: project.status || "active",
    });

    setClosingModal(false);
    setShowCreateModal(true);
  }

  function closeCreateModal() {
    if (submitting || closingModal) return;

    setClosingModal(true);

    setTimeout(() => {
      setShowCreateModal(false);
      setClosingModal(false);
      setModalMode("create");
      setEditingProject(null);
      setForm(INITIAL_FORM);
    }, 200);
  }

  function validateForm() {
    if (!form.name.trim()) {
      toast.error("Project name is required.");
      return false;
    }

    if (!form.upstream.trim()) {
      toast.error("Upstream URL is required.");
      return false;
    }

    try {
      const parsedUrl = new URL(form.upstream.trim());

      if (
        !["http:", "https:"].includes(parsedUrl.protocol) ||
        parsedUrl.username ||
        parsedUrl.password
      ) {
        toast.error("Please enter a valid HTTP or HTTPS URL.");
        return false;
      }
    } catch {
      toast.error("Please enter a valid upstream URL.");
      return false;
    }

    return true;
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!validateForm()) return;

    setSubmitting(true);

    try {
      const payload = {
        name: form.name.trim(),
        upstream: form.upstream.trim(),
        description: form.description.trim(),
        status: form.status,
      };

      if (modalMode === "edit") {
        await apiRequest(`/projects/${editingProject.id}`, {
          method: "PATCH",
          body: payload,
        });

        toast.success("Project updated successfully!");
      } else {
        await apiRequest("/projects", {
          method: "POST",
          body: payload,
        });

        toast.success("Project created successfully!");
      }

      setClosingModal(true);

      setTimeout(() => {
        setShowCreateModal(false);
        setClosingModal(false);
        setModalMode("create");
        setEditingProject(null);
        setForm(INITIAL_FORM);
      }, 200);

      await fetchProjects();
    } catch (err) {
      toast.error(
        err.message ||
          (modalMode === "edit"
            ? "Unable to update project."
            : "Unable to create project."),
      );
    } finally {
      setSubmitting(false);
    }
  }
  async function handleDeleteProject() {
    if (!deleteTarget || deleting) return;

    setDeleting(true);

    try {
      await apiRequest(`/projects/${deleteTarget.id}`, {
        method: "DELETE",
      });

      toast.success(`${deleteTarget.name} deleted successfully!`);

      setDeleteTarget(null);

      await fetchProjects();
    } catch (err) {
      toast.error(err.message || "Unable to delete project.");
    } finally {
      setDeleting(false);
    }
  }

  const filteredProjects = projects.filter((project) =>
    project.name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Projects</h1>
          <p>Manage your API projects and upstream configurations.</p>
        </div>

        <button
          className="primary-button"
          type="button"
          onClick={openCreateModal}
        >
          + Create Project
        </button>
      </div>

      <div className="projects-toolbar">
        <input
          type="search"
          placeholder="Search projects..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <span>
          {projects.length} {projects.length === 1 ? "project" : "projects"}
        </span>
      </div>

      {loading ? (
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
      ) : filteredProjects.length === 0 ? (
        <div className="page-state">
          <h2>
            {projects.length === 0 ? "No projects yet" : "No matching projects"}
          </h2>

          <p>
            {projects.length === 0
              ? "Create your first project to start managing your APIs."
              : "Try searching with a different project name."}
          </p>

          {projects.length === 0 && (
            <button
              type="button"
              className="primary-button"
              onClick={openCreateModal}
            >
              + Create your first project
            </button>
          )}
        </div>
      ) : (
        <div className="projects-grid">
          {filteredProjects.map((project) => (
            <article className="project-card" key={project.id}>
              <div className="project-card-header">
                <h3>{project.name}</h3>

                <span className={`project-status status-${project.status}`}>
                  {project.status}
                </span>
              </div>

              <p className="project-description">
                {project.description || "No description provided."}
              </p>

              <div className="project-upstream">
                <span>UPSTREAM URL</span>
                <p title={project.upstream}>{project.upstream}</p>
              </div>

              <div className="project-card-footer">
                <span>
                  Created{" "}
                  {project.createdAt
                    ? new Date(project.createdAt).toLocaleDateString()
                    : "Recently"}
                </span>

                <div className="project-card-actions">
                  <button
                    type="button"
                    className="project-edit-button"
                    onClick={() => openEditModal(project)}
                  >
                    <span aria-hidden="true">✎</span> Edit
                  </button>

                  <button
                    type="button"
                    className="project-delete-button"
                    onClick={() => setDeleteTarget(project)}
                  >
                    <span aria-hidden="true">🗑</span> Delete
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {showCreateModal && (
        <div
          className={`project-modal-overlay ${closingModal ? "closing" : ""}`}
        >
          <section
            className={`project-modal ${closingModal ? "closing" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-modal-title"
          >
            <div className="project-modal-header">
              <div>
                <h2 id="project-modal-title">
                  {modalMode === "edit" ? "Edit Project" : "Create Project"}
                </h2>

                <p>
                  {modalMode === "edit"
                    ? "Update your API project configuration."
                    : "Configure a new API project for your gateway."}
                </p>
              </div>

              <button
                type="button"
                className="project-modal-close"
                onClick={closeCreateModal}
                disabled={submitting}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="project-form-field">
                <label htmlFor="project-name">Project name</label>
                <input
                  id="project-name"
                  name="name"
                  type="text"
                  placeholder="e.g. E-commerce API"
                  value={form.name}
                  onChange={handleChange}
                  maxLength={100}
                  required
                />
              </div>

              <div className="project-form-field">
                <label htmlFor="project-upstream">Upstream URL</label>
                <input
                  id="project-upstream"
                  name="upstream"
                  type="url"
                  placeholder="https://api.example.com"
                  value={form.upstream}
                  onChange={handleChange}
                  required
                />

                <small>
                  The base URL of the API you want to connect to your gateway.
                </small>
              </div>

              <div className="project-form-field">
                <label htmlFor="project-description">
                  Description <span>(Optional)</span>
                </label>

                <textarea
                  id="project-description"
                  name="description"
                  placeholder="Describe what this project is used for..."
                  value={form.description}
                  onChange={handleChange}
                  rows={3}
                />
              </div>

              <div className="project-form-field">
                <label htmlFor="project-status">Project status</label>

                <select
                  id="project-status"
                  name="status"
                  value={form.status}
                  onChange={handleChange}
                >
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>

              <div className="project-modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={closeCreateModal}
                  disabled={submitting}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={submitting || closingModal}
                >
                  {submitting
                    ? modalMode === "edit"
                      ? "Saving..."
                      : "Creating..."
                    : modalMode === "edit"
                      ? "Save Changes"
                      : "Create Project"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteTarget && (
        <div className="project-modal-overlay">
          <section
            className="project-delete-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-project-title"
          >
            <div className="delete-modal-icon">!</div>

            <h2 id="delete-project-title">Delete Project?</h2>

            <p>
              Are you sure you want to delete{" "}
              <strong>{deleteTarget.name}</strong>?
            </p>

            <div className="delete-warning">
              <strong>This action cannot be undone.</strong>
              <p>
                All associated API keys and routes belonging to this project
                will also be permanently deleted.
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
                onClick={handleDeleteProject}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete Project"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default Projects;
