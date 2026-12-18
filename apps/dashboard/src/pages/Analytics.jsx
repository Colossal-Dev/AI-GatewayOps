import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../services/api.js";
import {
  getProjectAnalytics,
  explainRequestError,
} from "../services/analytics.js";

import TrafficChart from "../components/charts/TrafficChart.jsx";
import StatusCodeChart from "../components/charts/StatusCodeChart.jsx";

import "../styles/analytics.css";

function getDateDaysAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

function getToday() {
  return new Date().toISOString().slice(0, 10);
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-IN").format(value ?? 0);
}

function formatPercentage(value) {
  return `${Number(value ?? 0).toFixed(2)}%`;
}

function formatLatency(value) {
  return `${Number(value ?? 0).toFixed(2)} ms`;
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function getStatusClass(statusCode) {
  if (statusCode >= 500) return "analytics-status-error";
  if (statusCode >= 400) return "analytics-status-warning";
  if (statusCode >= 300) return "analytics-status-info";
  return "analytics-status-success";
}

export default function Analytics() {
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [from, setFrom] = useState(getDateDaysAgo(7));
  const [to, setTo] = useState(getToday());
  const [analytics, setAnalytics] = useState(null);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [error, setError] = useState("");

  const [explanationModal, setExplanationModal] = useState({
    open: false,
    requestId: null,
    loading: false,
    data: null,
    error: "",
  });

  // Fetch projects when the page loads.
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

  // Fetch analytics whenever project or date range changes.
  const fetchAnalytics = useCallback(async () => {
    if (!selectedProjectId) return;

    try {
      setAnalyticsLoading(true);
      setError("");

      const result = await getProjectAnalytics(selectedProjectId, {
        from: `${from}T00:00:00`,
        to: `${to}T23:59:59.999`,
        limit: 20,
      });

      setAnalytics(result);
    } catch (err) {
      setAnalytics(null);
      setError(err.message || "Unable to load analytics.");
    } finally {
      setAnalyticsLoading(false);
    }
  }, [selectedProjectId, from, to]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  // Generate AI explanation for a failed request.
  async function handleExplainError(requestId) {
    setExplanationModal({
      open: true,
      requestId,
      loading: true,
      data: null,
      error: "",
    });

    try {
      const result = await explainRequestError(selectedProjectId, requestId);

      setExplanationModal({
        open: true,
        requestId,
        loading: false,
        data: result,
        error: "",
      });
    } catch (err) {
      setExplanationModal({
        open: true,
        requestId,
        loading: false,
        data: null,
        error: err.message || "Unable to generate error explanation.",
      });
    }
  }

  function closeExplanationModal() {
    setExplanationModal({
      open: false,
      requestId: null,
      loading: false,
      data: null,
      error: "",
    });
  }

  function handlePreset(days) {
    setFrom(getDateDaysAgo(days));
    setTo(getToday());
  }

  const overview = analytics?.overview || {};

  if (projectsLoading) {
    return (
      <div className="analytics-page">
        <div className="analytics-state">Loading projects...</div>
      </div>
    );
  }

  return (
    <div className="analytics-page">
      <div className="analytics-header">
        <div>
          <h1>Analytics</h1>
          <p>Monitor API performance, traffic, and request activity.</p>
        </div>
      </div>

      <section className="analytics-filters">
        <div className="analytics-filter-group">
          <label htmlFor="analytics-project">Project</label>
          <select
            id="analytics-project"
            value={selectedProjectId}
            onChange={(event) => setSelectedProjectId(event.target.value)}
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>

        <div className="analytics-filter-group">
          <label htmlFor="analytics-from">From</label>
          <input
            id="analytics-from"
            type="date"
            value={from}
            max={to}
            onChange={(event) => setFrom(event.target.value)}
          />
        </div>

        <div className="analytics-filter-group">
          <label htmlFor="analytics-to">To</label>
          <input
            id="analytics-to"
            type="date"
            value={to}
            min={from}
            max={getToday()}
            onChange={(event) => setTo(event.target.value)}
          />
        </div>

        <div className="analytics-presets">
          <button type="button" onClick={() => handlePreset(7)}>
            Last 7 days
          </button>

          <button type="button" onClick={() => handlePreset(30)}>
            Last 30 days
          </button>
        </div>
      </section>

      {projects.length === 0 ? (
        <div className="analytics-state">
          No projects found. Create a project to view its analytics.
        </div>
      ) : (
        <>
          {error && (
            <div className="analytics-error">
              {error}
              <button type="button" onClick={fetchAnalytics}>
                Retry
              </button>
            </div>
          )}

          {analyticsLoading && (
            <div className="analytics-loading">Loading analytics...</div>
          )}

          {analytics && (
            <>
              <section className="analytics-metrics">
                <div className="analytics-metric-card">
                  <span>Total Requests</span>
                  <strong>{formatNumber(overview.totalRequests)}</strong>
                </div>

                <div className="analytics-metric-card">
                  <span>Success Rate</span>
                  <strong>{formatPercentage(overview.successRate)}</strong>
                </div>

                <div className="analytics-metric-card">
                  <span>Error Rate</span>
                  <strong>{formatPercentage(overview.errorRate)}</strong>
                </div>

                <div className="analytics-metric-card">
                  <span>Average Latency</span>
                  <strong>{formatLatency(overview.averageLatencyMs)}</strong>
                </div>

                <div className="analytics-metric-card">
                  <span>Cache Hits</span>
                  <strong>{formatNumber(overview.cacheHits)}</strong>
                </div>
              </section>

              <section className="analytics-charts">
                <div className="analytics-panel">
                  <div className="analytics-panel-header">
                    <h2>Request Traffic</h2>
                    <span>Daily requests</span>
                  </div>

                  <TrafficChart data={analytics.requests} />
                </div>

                <div className="analytics-panel">
                  <div className="analytics-panel-header">
                    <h2>Status Codes</h2>
                    <span>Response distribution</span>
                  </div>

                  <StatusCodeChart data={analytics.statusCodes} />
                </div>
              </section>

              <section className="analytics-panel">
                <div className="analytics-panel-header">
                  <h2>Top Routes</h2>
                  <span>Top 10 by request volume</span>
                </div>

                {analytics.topRoutes.length === 0 ? (
                  <div className="analytics-table-empty">
                    No route activity found for this period.
                  </div>
                ) : (
                  <div className="analytics-table-wrapper">
                    <table className="analytics-table">
                      <thead>
                        <tr>
                          <th>Method</th>
                          <th>Route</th>
                          <th>Requests</th>
                          <th>Errors</th>
                          <th>Avg. Latency</th>
                          <th>Success Rate</th>
                        </tr>
                      </thead>

                      <tbody>
                        {analytics.topRoutes.map((route) => (
                          <tr key={`${route.routeId}-${route.method}`}>
                            <td>
                              <span className="analytics-method">
                                {route.method}
                              </span>
                            </td>

                            <td>{route.path}</td>
                            <td>{formatNumber(route.totalRequests)}</td>
                            <td>{formatNumber(route.errorRequests)}</td>
                            <td>{formatLatency(route.averageLatencyMs)}</td>
                            <td>{formatPercentage(route.successRate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="analytics-panel">
                <div className="analytics-panel-header">
                  <h2>Recent Requests</h2>
                  <span>Latest 20 requests</span>
                </div>

                {analytics.recentRequests.length === 0 ? (
                  <div className="analytics-table-empty">
                    No recent requests found for this period.
                  </div>
                ) : (
                  <div className="analytics-table-wrapper">
                    <table className="analytics-table">
                      <thead>
                        <tr>
                          <th>Method</th>
                          <th>Path</th>
                          <th>Status</th>
                          <th>Duration</th>
                          <th>Cache</th>
                          <th>Time</th>
                          <th>Actions</th>
                        </tr>
                      </thead>

                      <tbody>
                        {analytics.recentRequests.map((request) => (
                          <tr key={request.requestId}>
                            <td>{request.method}</td>
                            <td>{request.path}</td>

                            <td>
                              <span
                                className={`analytics-status ${getStatusClass(
                                  request.statusCode,
                                )}`}
                              >
                                {request.statusCode}
                              </span>
                            </td>

                            <td>{formatLatency(request.durationMs)}</td>

                            <td>{request.cacheStatus || "UNKNOWN"}</td>

                            <td>{formatDate(request.createdAt)}</td>

                            <td>
                              {request.statusCode >= 400 ? (
                                <button
                                  type="button"
                                  className="analytics-explain-button"
                                  onClick={() =>
                                    handleExplainError(request.requestId)
                                  }
                                  disabled={
                                    explanationModal.loading &&
                                    explanationModal.requestId ===
                                      request.requestId
                                  }
                                >
                                  {explanationModal.loading &&
                                  explanationModal.requestId ===
                                    request.requestId
                                    ? "Generating..."
                                    : "Explain Error"}
                                </button>
                              ) : (
                                <span className="analytics-no-action">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {/* AI Error Explanation Modal */}
      {explanationModal.open && (
        <div
          className="analytics-modal-overlay"
          onClick={closeExplanationModal}
        >
          <div
            className="analytics-explanation-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="analytics-explanation-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="analytics-modal-header">
              <div>
                <h2 id="analytics-explanation-title">AI Error Explanation</h2>

                <p>Understand what went wrong with this API request.</p>
              </div>

              <button
                type="button"
                className="analytics-modal-close"
                onClick={closeExplanationModal}
                aria-label="Close explanation"
              >
                &times;
              </button>
            </div>

            {explanationModal.loading && (
              <div className="analytics-explanation-loading">
                <div className="analytics-spinner" />
                <p>Analyzing the error with AI...</p>
                <span>This may take a few seconds.</span>
              </div>
            )}

            {explanationModal.error && (
              <div className="analytics-explanation-error">
                {explanationModal.error}
              </div>
            )}

            {explanationModal.data?.explanation && (
              <div className="analytics-explanation-content">
                <div className="analytics-cache-indicator">
                  <div>
                    {explanationModal.data.cached
                      ? "Retrieved from MongoDB cache"
                      : "New explanation generated"}
                  </div>

                  <div>
                    Provider: {explanationModal.data.provider} · Model:{" "}
                    {explanationModal.data.model}
                  </div>
                </div>

                <div className="analytics-explanation-section">
                  <h3>What happened?</h3>
                  <p>{explanationModal.data.explanation.summary}</p>
                </div>

                <div className="analytics-explanation-section">
                  <h3>Likely cause</h3>
                  <p>{explanationModal.data.explanation.likelyCause}</p>
                </div>

                <div className="analytics-explanation-section">
                  <h3>Impact</h3>
                  <p>{explanationModal.data.explanation.impact}</p>
                </div>

                <div className="analytics-explanation-section">
                  <h3>Recommended checks</h3>

                  <ul>
                    {explanationModal.data.explanation.recommendedChecks.map(
                      (check, index) => (
                        <li key={index}>{check}</li>
                      ),
                    )}
                  </ul>
                </div>
              </div>
            )}

            <div className="analytics-modal-footer">
              <button type="button" onClick={closeExplanationModal}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
