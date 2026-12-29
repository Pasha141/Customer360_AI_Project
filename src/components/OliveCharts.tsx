import React, { useState } from 'react';
import { MonthlyRevenuePoint, SegmentDefinition } from '../data/sampleData';
import { formatMoney } from '../data/universalEngine';

interface RevenueTrendProps {
  data: MonthlyRevenuePoint[];
  selectedCountry: string;
  currencySymbol: string;
  currencyCode?: string | null;
}

export const RevenueTrendChart: React.FC<RevenueTrendProps> = ({
  data,
  selectedCountry,
  currencySymbol,
  currencyCode,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const values = data.map((d) =>
    selectedCountry === 'All Locations' || selectedCountry === 'All Countries'
      ? d.netRevenue
      : (d.countrySplit[selectedCountry] ?? 0)
  );
  const maxVal = Math.max(...values, 1);
  const width = 640;
  const height = 240;
  const padL = 74;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = values.map((val, idx) => {
    const x = padL + (data.length <= 1 ? plotW / 2 : (idx / (data.length - 1)) * plotW);
    const y = padT + plotH - (val / maxVal) * plotH;
    return { x, y, val, month: data[idx].month, orders: data[idx].orders };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    points.length > 0
      ? `M ${points[0].x},${padT + plotH} L ${points.map((p) => `${p.x},${p.y}`).join(' L ')} L ${
          points[points.length - 1].x
        },${padT + plotH} Z`
      : '';

  const formatAxisTick = (raw: number) => {
    return formatMoney(Math.round(raw), currencySymbol, 0, currencyCode, true);
  };

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = padT + plotH - tick * plotH;
          return (
            <g key={tick}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#D5C8AF" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#827968">
                {formatAxisTick(maxVal * tick)}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="#78836A" fillOpacity={0.14} />}
        {polyline && (
          <polyline fill="none" stroke="#76543B" strokeWidth={2.5} strokeLinejoin="round" points={polyline} />
        )}

        {points.map((p, idx) => (
          <g key={p.month}>
            <text x={p.x} y={height - 10} textAnchor="middle" fontSize="10" fill="#827968">
              {p.month.length >= 7 ? p.month.slice(2) : p.month}
            </text>
            <circle
              cx={p.x}
              cy={p.y}
              r={hoveredIdx === idx ? 5.5 : 3.5}
              fill={hoveredIdx === idx ? '#A58A5A' : '#343B27'}
              stroke="#F8F4E9"
              strokeWidth={1.5}
              className="cursor-pointer transition-all"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
          </g>
        ))}
      </svg>

      {hoveredIdx !== null && points[hoveredIdx] && (
        <div className="mt-1 flex items-center justify-between text-xs text-[#343126] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-1.5 tabular-nums">
          <span className="font-medium">{points[hoveredIdx].month}</span>
          <span>Net Revenue: {formatMoney(points[hoveredIdx].val, currencySymbol, 2, currencyCode)}</span>
          <span className="text-[#827968]">{points[hoveredIdx].orders.toLocaleString()} orders</span>
        </div>
      )}
    </div>
  );
};

export const SegmentDonutChart: React.FC<{
  segments: SegmentDefinition[];
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}> = ({ segments, selectedKey, onSelect }) => {
  const total = segments.reduce((sum, s) => sum + s.customers, 0);
  const cx = 100;
  const cy = 100;
  const r = 72;
  const circumference = 2 * Math.PI * r;

  let offset = 0;
  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <svg viewBox="0 0 200 200" className="w-44 h-44 shrink-0">
        {segments.map((seg) => {
          const sliceLen = total > 0 ? (seg.customers / total) * circumference : 0;
          const dashArray = `${sliceLen} ${circumference - sliceLen}`;
          const dashOffset = -offset;
          offset += sliceLen;
          const isSelected = selectedKey === seg.key;
          return (
            <circle
              key={seg.key}
              cx={cx}
              cy={cy}
              r={r}
              fill="transparent"
              stroke={seg.color}
              strokeWidth={isSelected ? 30 : 24}
              strokeDasharray={dashArray}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${cx} ${cy})`}
              className="cursor-pointer transition-all"
              opacity={selectedKey && !isSelected ? 0.45 : 1}
              onClick={() => onSelect(isSelected ? null : seg.key)}
            />
          );
        })}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize="18" fontWeight="700" fill="#343126" className="font-heading tabular-nums">
          {total.toLocaleString()}
        </text>
        <text x={cx} y={cy + 14} textAnchor="middle" fontSize="10" fill="#827968">
          RFM Customers
        </text>
      </svg>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs w-full">
        {segments.filter((s) => s.customers > 0 || segments.length <= 11).slice(0, 11).map((seg) => {
          const isSelected = selectedKey === seg.key;
          return (
            <button
              key={seg.key}
              type="button"
              onClick={() => onSelect(isSelected ? null : seg.key)}
              className={`flex items-center justify-between text-left px-2 py-1 rounded transition-colors ${
                isSelected ? 'bg-[#E9DFC9] font-semibold' : 'hover:bg-[#E9DFC9]/50'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate text-[#343126]">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} />
                <span className="truncate">{seg.name}</span>
              </span>
              <span className="tabular-nums text-[#827968] ml-2">{seg.sharePct}%</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const HorizontalBarList: React.FC<{
  items: { label: string; value: number; formatted: string; color?: string }[];
}> = ({ items }) => {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div key={item.label}>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-[#343126] font-medium truncate pr-2">{item.label}</span>
            <span className="text-[#827968] tabular-nums shrink-0">{item.formatted}</span>
          </div>
          <div className="h-2.5 w-full rounded-sm bg-[#E9DFC9] overflow-hidden">
            <div
              className="h-full rounded-sm transition-all"
              style={{
                width: `${Math.max(2, (item.value / max) * 100)}%`,
                backgroundColor: item.color ?? '#A58A5A',
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};
