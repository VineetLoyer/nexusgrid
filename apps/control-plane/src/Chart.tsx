import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useId } from 'react';
import type { Point } from './types';
import { time } from './api';
export function Chart({
  points,
  height = 210,
  color = '#8b80ff',
  forecast = false,
}: {
  points: Point[];
  height?: number;
  color?: string;
  forecast?: boolean;
}) {
  const id = useId().replaceAll(':', '');
  if (!points.length)
    return <div className="empty chart-empty">Waiting for a complete observation window.</div>;
  return (
    <div
      className="chart"
      style={{ height }}
      role="img"
      aria-label={`${forecast ? 'Forecast' : 'CPU utilization'} chart with ${points.length} points`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 12, right: 8, bottom: 0, left: -24 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.23} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#242938" strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey="time"
            tickFormatter={time}
            minTickGap={55}
            tick={{ fill: '#858ba1', fontSize: 10, fontFamily: 'Geist Mono Variable' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fill: '#858ba1', fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            labelFormatter={(v) => time(String(v))}
            formatter={(v) => [`${Number(v).toFixed(1)}%`, 'CPU']}
            contentStyle={{
              background: '#191d2c',
              border: '1px solid #353b50',
              borderRadius: 8,
              color: '#f6f7fb',
              fontSize: 12,
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${id})`}
            strokeDasharray={forecast ? '5 4' : undefined}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export function Spark({ points, color = '#8b80ff' }: { points: number[]; color?: string }) {
  const max = Math.max(...points, 1),
    min = Math.min(...points, 0),
    range = Math.max(1, max - min);
  return (
    <svg className="spark" width="80" height="24" viewBox="0 0 80 24" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.4"
        points={points
          .map(
            (n, i) =>
              `${(i * 80) / Math.max(1, points.length - 1)},${22 - ((n - min) * 19) / range}`,
          )
          .join(' ')}
      />
    </svg>
  );
}
