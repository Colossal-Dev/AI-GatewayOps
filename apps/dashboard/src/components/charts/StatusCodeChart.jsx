import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from "recharts";

const STATUS_COLORS = {
  2: "#16a34a",
  3: "#eab308",
  4: "#f97316",
  5: "#dc2626",
};

function getStatusColor(statusCode) {
  return STATUS_COLORS[Math.floor(statusCode / 100)] || "#64748b";
}

export default function StatusCodeChart({ data = [] }) {
  const chartData = data.map((item) => ({
    name: String(item.statusCode),
    value: item.count,
    color: getStatusColor(item.statusCode),
  }));

  if (!chartData.length) {
    return (
      <div className="analytics-chart-empty">
        No status-code data available for this period.
      </div>
    );
  }

  return (
    <div className="analytics-chart">
      <ResponsiveContainer width="100%" height={280}>
        <PieChart>
          <Pie
            data={chartData}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="45%"
            outerRadius={90}
            innerRadius={48}
            paddingAngle={3}
          >
            {chartData.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>

          <Tooltip />
          <Legend formatter={(value) => `HTTP ${value}`} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
