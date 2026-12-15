import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";

export default function TrafficChart({ data = [] }) {
  const chartData = data.map((item) => ({
    date: item.date,
    requests: item.totalRequests,
  }));

  if (!chartData.length) {
    return (
      <div className="analytics-chart-empty">
        No traffic data available for this period.
      </div>
    );
  }

  return (
    <div className="analytics-chart">
      <ResponsiveContainer width="100%" height={280}>
        <LineChart
          data={chartData}
          margin={{ top: 10, right: 12, left: 0, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 12 }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
          <Tooltip />
          <Line
            type="monotone"
            dataKey="requests"
            name="Requests"
            stroke="#6366f1"
            strokeWidth={2.5}
            dot={{ r: 3 }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
