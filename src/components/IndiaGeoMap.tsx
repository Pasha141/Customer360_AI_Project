import React, { useMemo, useState } from 'react';
import { geoArea, geoMercator, geoPath } from 'd3-geo';
import type { Feature, Polygon } from 'geojson';
import { MapPin, RotateCcw } from 'lucide-react';
import {
  INDIA_STATES_GEOJSON,
  IndiaRegion,
  IndiaStateFeature,
} from '../data/indiaStatesGeoJson';
import { PageId } from '../data/sampleData';
import {
  ComputedDatasetAnalytics,
  DatasetRecord,
  formatMoney,
  resolveIndianStateFromRow,
} from '../data/universalEngine';
import { ChartStoryBox } from './BusinessStory';
import { HorizontalBarList } from './OliveCharts';
import { PreviewCard } from './PreviewCard';

interface IndiaGeoMapProps {
  dataset: DatasetRecord;
  analytics: ComputedDatasetAnalytics;
  onNavigate: (page: PageId) => void;
  selectedState?: string | null;
  onSelectState?: (state: string | null) => void;
}

interface ProjectedStateGeometry {
  name: string;
  abbr: string;
  region: IndiaRegion;
  pathD: string;
  cx: number;
  cy: number;
  feature: IndiaStateFeature;
}

const MAP_WIDTH = 520;
const MAP_HEIGHT = 580;

function canonicalGeoStateName(raw: string): string {
  const resolved = resolveIndianStateFromRow(raw, '');
  if (resolved) return resolved;
  return raw.trim();
}

function getLargestPolygonCentroid(
  feature: IndiaStateFeature,
  pathGenerator: ReturnType<typeof geoPath>
): [number, number] {
  if (feature.geometry.type === 'Polygon') {
    return pathGenerator.centroid(feature);
  }
  let bestPoly = feature.geometry.coordinates[0];
  let bestArea = -1;
  for (const polyCoords of feature.geometry.coordinates) {
    const polyFeature: Feature<Polygon> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: polyCoords },
    };
    const area = geoArea(polyFeature);
    if (area > bestArea) {
      bestArea = area;
      bestPoly = polyCoords;
    }
  }
  const centroid = pathGenerator.centroid({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: bestPoly },
  });
  return Number.isFinite(centroid[0]) && Number.isFinite(centroid[1])
    ? centroid
    : pathGenerator.centroid(feature);
}

export const IndiaGeoMap: React.FC<IndiaGeoMapProps> = ({
  dataset,
  analytics,
  onNavigate,
  selectedState: controlledSelectedState,
  onSelectState,
}) => {
  const sym = dataset.currencySymbol;
  const code = dataset.currencyCode;

  const [internalSelectedState, setInternalSelectedState] = useState<string | null>(null);
  const [hoveredStateName, setHoveredStateName] = useState<string | null>(null);

  const isControlled = onSelectState !== undefined;
  const activeSelectedState = isControlled ? controlledSelectedState ?? null : internalSelectedState;

  const handleToggleState = (stateName: string | null) => {
    const next = stateName && stateName === activeSelectedState ? null : stateName;
    if (isControlled && onSelectState) {
      onSelectState(next);
    } else {
      setInternalSelectedState(next);
    }
  };

  const stateLookup = useMemo(() => {
    const map = new Map<string, (typeof analytics.indianStates)[number]>();
    for (const s of analytics.indianStates) {
      map.set(s.state, s);
      map.set(canonicalGeoStateName(s.state), s);
    }
    return map;
  }, [analytics.indianStates]);

  const projectedStates = useMemo<ProjectedStateGeometry[]>(() => {
    const projection = geoMercator().fitExtent(
      [
        [16, 16],
        [MAP_WIDTH - 16, MAP_HEIGHT - 16],
      ],
      INDIA_STATES_GEOJSON
    );
    const pathGenerator = geoPath(projection);

    return INDIA_STATES_GEOJSON.features.map((feature) => {
      const pathD = pathGenerator(feature) ?? '';
      const [cx, cy] = getLargestPolygonCentroid(feature, pathGenerator);
      return {
        name: feature.properties.name,
        abbr: feature.properties.abbr,
        region: feature.properties.region,
        pathD,
        cx: Number.isFinite(cx) ? cx : MAP_WIDTH / 2,
        cy: Number.isFinite(cy) ? cy : MAP_HEIGHT / 2,
        feature,
      };
    });
  }, []);

  const stateRegionLookup = useMemo(
    () => new Map(projectedStates.map((s) => [s.name, s.region])),
    [projectedStates]
  );

  const spotlightStat =
    (activeSelectedState ? stateLookup.get(activeSelectedState) : null) ??
    analytics.indianStates[0] ??
    null;

  const filteredCities = useMemo(() => {
    if (!spotlightStat) return analytics.indianCities;
    const matched = analytics.indianCities.filter((c) => c.state === spotlightStat.state);
    return matched.length > 0 ? matched : analytics.indianCities;
  }, [analytics.indianCities, spotlightStat]);

  const regionalComparison = useMemo(() => {
    const regionMap = new Map<string, { revenue: number; customers: number; states: number }>();
    for (const s of analytics.indianStates) {
      const canonical = canonicalGeoStateName(s.state);
      const reg = stateRegionLookup.get(canonical) ?? 'Other';
      const cur = regionMap.get(reg) ?? { revenue: 0, customers: 0, states: 0 };
      cur.revenue += s.netRevenue;
      cur.customers += s.customers;
      cur.states += 1;
      regionMap.set(reg, cur);
    }
    return Array.from(regionMap.entries())
      .map(([region, v]) => ({ region, ...v }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [analytics.indianStates, stateRegionLookup]);

  if (!analytics.indiaMapAvailable) {
    return (
      <PreviewCard
        title="Interactive India Geographic Map"
        subtitle="Displays state-wise revenue, city customer distribution, and regional comparisons when Indian locations are mapped."
        helpText="This map automatically activates whenever the active dataset contains valid Indian state or city names (such as Maharashtra, Karnataka, Mumbai, Bengaluru, Delhi, etc.)."
      >
        <div className="bg-[#E9DFC9]/55 border border-[#D5C8AF] rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#76543B]">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>Interactive India Map Unavailable for Active Dataset</span>
            </div>
            <p className="text-[#343126] leading-relaxed max-w-2xl">
              {analytics.indiaMapReason}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('data-management')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
          >
            Check Data / Mapping
          </button>
        </div>
      </PreviewCard>
    );
  }

  const maxStateRev = Math.max(...analytics.indianStates.map((s) => s.netRevenue), 1);
  const topState = analytics.indianStates[0];
  const topCity = analytics.indianCities[0];
  const topTwoShare = analytics.indianStates
    .slice(0, 2)
    .reduce((acc, s) => acc + s.sharePct, 0);

  const hoveredStateObj = hoveredStateName
    ? projectedStates.find((p) => p.name === hoveredStateName) ?? null
    : null;
  const hoveredStat = hoveredStateObj ? stateLookup.get(hoveredStateObj.name) ?? null : null;

  // Render active states sorted largest-first so smaller bubbles (e.g. Delhi, Goa) sit clearly on top
  const activeBubbles = projectedStates
    .map((geo) => {
      const stat = stateLookup.get(geo.name);
      if (!stat) return null;
      const ratio = Math.max(0, stat.netRevenue / maxStateRev);
      const radius = Math.round((10 + Math.sqrt(ratio) * 13) * 10) / 10;
      return { geo, stat, ratio, radius };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.radius - a.radius);

  return (
    <PreviewCard
      title="Interactive India Market Map — States, Cities & Regional Comparison"
      subtitle="Hover any state to inspect metrics or click any state boundary, revenue bubble, or leaderboard row to filter dashboard metrics."
      helpText="All 36 Indian states and union territories are projected from verified GeoJSON boundaries using Mercator projection. Bubble size and shading reflect actual net revenue from your active dataset."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: GeoJSON D3-Projected Interactive India Map */}
        <div className="lg:col-span-5 bg-[#E9DFC9]/45 border border-[#D5C8AF] rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#827968] mb-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#343126]">India State Footprint</span>
              <span className="text-[11px] text-[#827968]">
                ({analytics.indianStates.length} active states)
              </span>
            </div>
            {activeSelectedState && (
              <button
                type="button"
                onClick={() => handleToggleState(null)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#76543B] hover:bg-[#5E422E] text-[#F8F4E9] text-[11px] font-medium transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Selection
              </button>
            )}
          </div>

          <div
            className="relative w-full max-w-[440px] mx-auto"
            onMouseLeave={() => setHoveredStateName(null)}
          >
            <svg
              viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
              role="img"
              aria-label="Interactive geographical map of Indian states showing net revenue distribution"
              className="w-full h-auto select-none"
            >
              {/* Layer 1: All 36 accurate Indian State & UT polygons */}
              <g>
                {projectedStates.map((geo) => {
                  const stat = stateLookup.get(geo.name);
                  const isSelected = activeSelectedState === (stat?.state ?? geo.name);
                  const isHovered = hoveredStateName === geo.name;
                  const ratio = stat ? Math.max(0, stat.netRevenue / maxStateRev) : 0;

                  const baseFill = !stat
                    ? '#F8F4E9'
                    : isSelected
                    ? '#D7BF9E'
                    : ratio >= 0.65
                    ? '#CFC3A1'
                    : ratio >= 0.35
                    ? '#DDD3B5'
                    : '#EAE1CA';

                  const polygonFill = isHovered
                    ? isSelected
                      ? '#CCA97C'
                      : stat
                      ? '#C9BA94'
                      : '#EFE7D3'
                    : baseFill;

                  const strokeColor = isSelected
                    ? '#76543B'
                    : isHovered
                    ? '#343126'
                    : stat
                    ? '#8B7957'
                    : '#D5C8AF';

                  return (
                    <path
                      key={geo.name}
                      d={geo.pathD}
                      fill={polygonFill}
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 1.9 : isHovered ? 1.35 : stat ? 0.95 : 0.75}
                      strokeLinejoin="round"
                      className={
                        stat
                          ? 'cursor-pointer transition-colors duration-150 focus:outline-none'
                          : 'transition-colors duration-150'
                      }
                      tabIndex={stat ? 0 : undefined}
                      role={stat ? 'button' : undefined}
                      aria-pressed={stat ? isSelected : undefined}
                      aria-label={
                        stat
                          ? `${stat.state}: ${formatMoney(stat.netRevenue, sym, 0, code)} (${stat.sharePct.toFixed(1)}% share)`
                          : `${geo.name}: No recorded transactions`
                      }
                      onMouseEnter={() => setHoveredStateName(geo.name)}
                      onFocus={() => setHoveredStateName(geo.name)}
                      onBlur={() => setHoveredStateName((cur) => (cur === geo.name ? null : cur))}
                      onClick={() => {
                        if (stat) handleToggleState(stat.state);
                      }}
                      onKeyDown={(e) => {
                        if (stat && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          handleToggleState(stat.state);
                        }
                      }}
                    >
                      <title>
                        {stat
                          ? `${stat.state}: ${formatMoney(stat.netRevenue, sym, 0, code)} · ${stat.sharePct.toFixed(1)}% · ${stat.customers} customers · ${stat.orders} orders`
                          : `${geo.name}: No recorded transactions in active dataset`}
                      </title>
                    </path>
                  );
                })}
              </g>

              {/* Layer 2: Scaled Revenue Bubbles placed at true geographic centroids */}
              <g>
                {activeBubbles.map(({ geo, stat, ratio, radius }) => {
                  const isSelected = activeSelectedState === stat.state;
                  const isHovered = hoveredStateName === geo.name;
                  const bubbleFill = isSelected
                    ? '#76543B'
                    : ratio >= 0.65
                    ? '#343B27'
                    : ratio >= 0.35
                    ? '#5C684D'
                    : '#8B7144';

                  return (
                    <g
                      key={`bubble-${geo.name}`}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredStateName(geo.name)}
                      onClick={() => handleToggleState(stat.state)}
                    >
                      <title>
                        {`${stat.state} (${geo.abbr}): ${formatMoney(stat.netRevenue, sym, 0, code)} · ${stat.sharePct.toFixed(1)}% share · ${stat.customers} customers · ${stat.orders} orders`}
                      </title>
                      <circle
                        cx={geo.cx}
                        cy={geo.cy}
                        r={isHovered || isSelected ? radius + 1.5 : radius}
                        fill={bubbleFill}
                        fillOpacity={0.94}
                        stroke="#F8F4E9"
                        strokeWidth={isSelected ? 2.4 : 1.5}
                        className="transition-all duration-150"
                      />
                      <text
                        x={geo.cx}
                        y={geo.cy + 3.2}
                        textAnchor="middle"
                        fontSize={radius >= 16 ? '9.5' : '8'}
                        fontWeight="700"
                        fill="#F8F4E9"
                        style={{ pointerEvents: 'none' }}
                      >
                        {geo.abbr}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Floating Interactive Hover Tooltip */}
            {hoveredStateObj && (
              <div
                className="pointer-events-none absolute z-20 w-56 rounded-lg border border-[#A58A5A] bg-[#F8F4E9]/98 px-3 py-2.5 text-xs shadow-md"
                style={{
                  left: `${Math.min(72, Math.max(28, (hoveredStateObj.cx / MAP_WIDTH) * 100))}%`,
                  top: `${
                    hoveredStateObj.cy < MAP_HEIGHT * 0.35
                      ? Math.min(78, (hoveredStateObj.cy / MAP_HEIGHT) * 100 + 6)
                      : Math.max(6, (hoveredStateObj.cy / MAP_HEIGHT) * 100 - 20)
                  }%`,
                  transform: 'translateX(-50%)',
                }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#D5C8AF] pb-1 mb-1.5">
                  <span className="font-bold text-[#343126] truncate">
                    {hoveredStat?.state ?? hoveredStateObj.name}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#E9DFC9] text-[10px] font-bold text-[#76543B]">
                    {hoveredStateObj.abbr}
                  </span>
                </div>
                {hoveredStat ? (
                  <div className="space-y-0.5 text-[11px] tabular-nums">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#827968]">Net Revenue</span>
                      <span className="font-semibold text-[#343126]">
                        {formatMoney(hoveredStat.netRevenue, sym, 0, code)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#827968]">Revenue Share</span>
                      <span className="font-semibold text-[#76543B]">
                        {hoveredStat.sharePct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#827968]">Customers</span>
                      <span className="font-medium text-[#343126]">
                        {hoveredStat.customers.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#827968]">Completed Orders</span>
                      <span className="font-medium text-[#343126]">
                        {hoveredStat.orders.toLocaleString()}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#827968]">
                    No recorded transactions in active dataset.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Olive Vintage Map Legend */}
          <div className="mt-3 pt-2.5 border-t border-[#D5C8AF] space-y-1.5 text-[11px] text-[#827968]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#343B27]" /> High Revenue
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#5C684D]" /> Mid Tier
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#8B7144]" /> Developing
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#76543B]" /> Selected
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F8F4E9] border border-[#D5C8AF]" /> No Data
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span>Bubble area reflects state net revenue</span>
              <span>36 States/UTs · Mercator GeoJSON</span>
            </div>
          </div>
        </div>

        {/* Right: Selected State Spotlight + State/City/Regional Comparison */}
        <div className="lg:col-span-7 space-y-5">
          {spotlightStat && (
            <div className="bg-[#E9DFC9]/55 border border-[#D5C8AF] rounded-xl p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs text-[#827968]">
                    {activeSelectedState
                      ? 'Selected State Spotlight (Dashboard Filtered)'
                      : 'Leading State Spotlight · Click any state to filter'}
                  </div>
                  <div className="font-heading text-xl font-bold text-[#343126]">
                    {spotlightStat.state}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-[#76543B] tabular-nums">
                    {spotlightStat.sharePct.toFixed(1)}% of total revenue
                  </span>
                  {activeSelectedState && (
                    <button
                      type="button"
                      onClick={() => handleToggleState(null)}
                      className="text-xs font-medium text-[#76543B] hover:text-[#343126] underline"
                    >
                      Show All States
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 text-xs">
                <div>
                  <div className="text-[#827968]">State Revenue</div>
                  <div className="font-bold text-[#343126] tabular-nums">
                    {formatMoney(spotlightStat.netRevenue, sym, 0, code)}
                  </div>
                </div>
                <div>
                  <div className="text-[#827968]">Customers</div>
                  <div className="font-bold text-[#343126] tabular-nums">
                    {spotlightStat.customers.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[#827968]">Completed Orders</div>
                  <div className="font-bold text-[#343126] tabular-nums">
                    {spotlightStat.orders.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[#827968]">Top City</div>
                  <div className="font-bold text-[#343126] truncate">
                    {spotlightStat.topCity ?? '—'}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <h3 className="text-xs font-semibold text-[#343B27] mb-2.5">
                State-Wise Revenue Leaderboard (Click to Filter)
              </h3>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {analytics.indianStates.map((st) => {
                  const active = activeSelectedState === st.state;
                  return (
                    <button
                      key={st.state}
                      type="button"
                      onClick={() => handleToggleState(st.state)}
                      className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#76543B] text-[#F8F4E9] border-[#76543B]'
                          : 'bg-[#F8F4E9] text-[#343126] border-[#D5C8AF] hover:bg-[#E9DFC9]/60'
                      }`}
                    >
                      <span className="font-medium truncate">
                        {st.state} · {st.customers.toLocaleString()} buyers
                      </span>
                      <span className="tabular-nums shrink-0 font-semibold">
                        {formatMoney(st.netRevenue, sym, 0, code)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#343B27] mb-2.5">
                City Customer Distribution{' '}
                {spotlightStat ? `(${spotlightStat.state})` : ''}
              </h3>
              {filteredCities.length > 0 ? (
                <HorizontalBarList
                  items={filteredCities.slice(0, 6).map((c) => ({
                    label: `${c.city} (${c.customers.toLocaleString()} buyers · ${c.orders.toLocaleString()} orders)`,
                    value: c.netRevenue,
                    formatted: `${formatMoney(c.netRevenue, sym, 0, code)} · ${c.sharePct}%`,
                    color: '#78836A',
                  }))}
                />
              ) : (
                <p className="text-xs text-[#827968]">
                  State totals detected; no city-level column mapped.
                </p>
              )}
            </div>
          </div>

          {regionalComparison.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-[#343B27] mb-2">
                Regional Zone Comparison (North / West / South / East / Central)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                {regionalComparison.map((reg) => (
                  <div
                    key={reg.region}
                    className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2"
                  >
                    <div className="text-[#827968]">{reg.region} India</div>
                    <div className="font-bold text-[#343126] tabular-nums mt-0.5">
                      {formatMoney(reg.revenue, sym, 0, code)}
                    </div>
                    <div className="text-[11px] text-[#827968] tabular-nums">
                      {reg.customers.toLocaleString()} buyers · {reg.states}{' '}
                      {reg.states === 1 ? 'state' : 'states'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {topState && (
        <ChartStoryBox
          story={{
            whatItShows:
              'Geographically projected breakdown of net revenue, completed orders, and unique customers across Indian states, cities, and macro-regions.',
            observation: `${topState.state} leads all states with ${formatMoney(
              topState.netRevenue,
              sym,
              0,
              code
            )} (${topState.sharePct.toFixed(1)}% share)${
              topCity
                ? `, led by ${topCity.city} (${topCity.customers.toLocaleString()} customers)`
                : ''
            }. Top 2 states generate ${topTwoShare.toFixed(1)}% of total revenue.`,
            whyItMatters:
              'Heavy concentration in one or two metro clusters creates regional dependency while leaving emerging tier-2 cities under-monetized.',
            action: `Double down on fulfillment speed in ${topState.state} and test localized regional campaigns in runner-up markets like ${
              analytics.indianStates[1]?.state ?? 'emerging hubs'
            }.`,
          }}
        />
      )}
    </PreviewCard>
  );
};
