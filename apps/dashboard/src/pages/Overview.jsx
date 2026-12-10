import { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";

import { apiRequest } from "../services/api.js";

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value ?? 0);
}

function formatDate(value) {
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function Overview() {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAnalytics() {
      try {
        setLoading(true);
        setError("");

        const response = await apiRequest("analytics/overview");

        if (active) {
          setAnalytics(response.data);
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Unable to load analytics.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadAnalytics();

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="page-state">Loading your gateway analytics...</div>;
  }

  if (error) {
    return (
      <div className="page-state page-error">
        <h2>Unable to load overview</h2>
        <p>{error}</p>
        <button
          className="primary-button"
          onClick={() => window.location.reload()}
        >
          Retry
        </button>
      </div>
    );
  }

  const overview = analytics?.overview ?? {};
  const requests = analytics?.requests ?? [];
  const statusCodes = analytics?.statusCodes ?? [];
  const recentRequests = analytics?.recentRequests ?? [];

  const metrics = [
    {
      label: "Total Requests",
      value: formatNumber(overview.totalRequests),
      description: "Requests received",
    },
    {
      label: "Success Rate",
      value: `${Number(overview.successRate ?? 0).toFixed(2)}%`,
      description: `${formatNumber(overview.successfulRequests)} successful`,
    },
    {
      label: "Error Rate",
      value: `${Number(overview.errorRate ?? 0).toFixed(2)}%`,
      description: `${formatNumber(overview.errorRequests)} failed`,
    },
    {
      label: "Average Latency",
      value: `${Number(overview.averageLatencyMs ?? 0).toFixed(0)} ms`,
      description: `${formatNumber(overview.cacheHits)} cache hits`,
    },
  ];

  const chartData = requests.map((item) => ({
    ...item,
    dateLabel: formatDate(item.date),
  }));

  const COLORS = ["#4169e1", "#159b72", "#e6a23c", "#dc5262"];

  return (
    <div className="overview-page">
      <div className="page-heading">
        <div>
          <div className="breadcrumb">WORKSPACE / OVERVIEW</div>
          <h1>Overview</h1>
          <p className="page-description">
            Monitor your APIs, gateway performance and operations.
          </p>
        </div>
      </div>

      <section className="welcome-banner">
        <div>
          <span className="banner-eyebrow">AI GATEWAY OPERATIONS</span>
          <h2>Your APIs. One control center.</h2>
          <p>Monitor traffic, manage routes and understand API performance.</p>
        </div>
        <div className="banner-symbol">✳</div>
      </section>

      <div className="section-toolbar">
        <div>
          <h3>Performance Overview</h3>
          <p>
            {analytics?.dateRange?.from && analytics?.dateRange?.to
              ? `${formatDate(analytics.dateRange.from)} – ${formatDate(analytics.dateRange.to)}`
              : "Recent gateway performance"}
          </p>
        </div>
      </div>

      <section className="metrics-grid">
        {metrics.map((metric, index) => (
          <article className={`metric-card metric-${index}`} key={metric.label}>
            <div className="metric-top">
              <span>{metric.label}</span>
            </div>
            <h2>{metric.value}</h2>
            <div className="metric-bottom">
              <span>{metric.description}</span>
            </div>
          </article>
        ))}
      </section>

      <section className="dashboard-grid">
        <article className="panel traffic-panel">
          <div className="panel-heading">
            <div>
              <h3>API Traffic</h3>
              <p>Daily request volume</p>
            </div>
          </div>

          {chartData.length === 0 ? (
            <div className="chart-empty">No request data available yet.</div>
          ) : (
            <div className="overview-chart">
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient
                      id="requestGradient"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor="#4169e1" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#4169e1" stopOpacity={0} />
                    </linearGradient>
                  </defs>

                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fill: "var(--muted)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "var(--muted)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="totalRequests"
                    name="Requests"
                    stroke="#4169e1"
                    strokeWidth={2}
                    fill="url(#requestGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        <article className="panel health-panel">
          <div className="panel-heading">
            <div>
              <h3>Status Code Distribution</h3>
              <p>Gateway response codes</p>
            </div>
          </div>

          {statusCodes.length === 0 ? (
            <div className="chart-empty">No status-code data available.</div>
          ) : (
            <>
              <div className="status-chart">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={statusCodes}
                      dataKey="count"
                      nameKey="statusCode"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={3}
                    >
                      {statusCodes.map((item, index) => (
                        <Cell
                          key={item.statusCode}
                          fill={COLORS[index % COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="status-legend">
                {statusCodes.map((item, index) => (
                  <div className="status-legend-item" key={item.statusCode}>
                    <span
                      className="status-legend-dot"
                      style={{ background: COLORS[index % COLORS.length] }}
                    />
                    <span>{item.statusCode}</span>
                    <strong>{formatNumber(item.count)}</strong>
                  </div>
                ))}
              </div>
            </>
          )}
        </article>
      </section>

      <section className="panel requests-panel">
        <div className="panel-heading">
          <div>
            <h3>Recent API Requests</h3>
            <p>Latest gateway activity</p>
          </div>
        </div>

        {recentRequests.length === 0 ? (
          <div className="chart-empty">
            No API requests recorded yet. Send a request through your gateway to
            see activity here.
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>METHOD</th>
                  <th>ENDPOINT</th>
                  <th>STATUS</th>
                  <th>DURATION</th>
                  <th>TIME</th>
                </tr>
              </thead>

              <tbody>
                {recentRequests.map((request) => (
                  <tr key={request.requestId}>
                    <td>
                      <span
                        className={`method method-${request.method.toLowerCase()}`}
                      >
                        {request.method}
                      </span>
                    </td>
                    <td className="endpoint">{request.path}</td>
                    <td>
                      <span
                        className={`status-code ${
                          request.statusCode >= 500
                            ? "status-error"
                            : "status-success"
                        }`}
                      >
                        {request.statusCode}
                      </span>
                    </td>
                    <td>{request.durationMs} ms</td>
                    <td>{new Date(request.createdAt).toLocaleTimeString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default Overview;
