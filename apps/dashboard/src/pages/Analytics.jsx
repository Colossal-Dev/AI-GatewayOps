import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../services/api.js";
import { getProjectAnalytics } from "../services/analytics.js";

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
    </div>
  );
}
