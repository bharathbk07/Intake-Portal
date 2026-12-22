import React, { useMemo, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Network,
  RotateCcw,
  Search,
  Table2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ArchitectureRelationship } from '../../types/intelligence';
import { VERITAS_ASSETS } from '../ui/veritasAssets';
import { EmptyState } from '../ui/VeritasPrimitives';

interface ArchitectureDiagramProps {
  applicationName: string;
  relationships: ArchitectureRelationship[];
}

interface DiagramNode {
  id: string;
  label: string;
  type: string;
  x: number;
  y: number;
  isCenter?: boolean;
}

const TYPE_STYLE: Record<string, { fill: string; stroke: string; badge: string }> = {
  application: { fill: '#EFF6FF', stroke: '#2563EB', badge: 'APP' },
  database: { fill: '#ECFDF5', stroke: '#059669', badge: 'DB' },
  cache: { fill: '#FFFBEB', stroke: '#D97706', badge: 'CACHE' },
  queue: { fill: '#F5F3FF', stroke: '#7C3AED', badge: 'QUEUE' },
  gateway: { fill: '#F0F9FF', stroke: '#0284C7', badge: 'GW' },
  external: { fill: '#FEF2F2', stroke: '#DC2626', badge: 'EXT' },
  container: { fill: '#ECFEFF', stroke: '#0891B2', badge: 'K8S' },
  kubernetes: { fill: '#ECFEFF', stroke: '#0891B2', badge: 'K8S' },
  mainframe: { fill: '#F1F5F9', stroke: '#334155', badge: 'MF' },
  service: { fill: '#F8FAFC', stroke: '#475569', badge: 'SVC' },
};

function renderNodeGlyph(type: string, stroke: string) {
  const t = type.toLowerCase();
  if (t === 'database') {
    return (
      <g transform="translate(128, 10)" stroke={stroke} fill="none" strokeWidth="1.3">
        <ellipse cx="6" cy="3" rx="5.5" ry="2.2" />
        <path d="M0.5,3 V10 C0.5,11.2 11.5,11.2 11.5,10 V3" />
      </g>
    );
  }
  if (t === 'cache') {
    return (
      <g transform="translate(128, 9)" fill={stroke}>
        <path d="M7,0 L2,7 H6 L5,13 L10,6 H6 Z" />
      </g>
    );
  }
  if (t === 'queue') {
    return (
      <g transform="translate(126, 10)" stroke={stroke} fill="none" strokeWidth="1.4" strokeLinecap="round">
        <path d="M0,2 H13 M0,6 H13 M0,10 H9" />
      </g>
    );
  }
  if (t === 'gateway') {
    return (
      <g transform="translate(128, 9)" stroke={stroke} fill="none" strokeWidth="1.3">
        <path d="M6,0 L12,3.5 V8.5 L6,12 L0,8.5 V3.5 Z" />
      </g>
    );
  }
  if (t === 'external') {
    return (
      <g transform="translate(127, 9)" stroke={stroke} fill="none" strokeWidth="1.3">
        <circle cx="6" cy="6" r="5.2" />
        <ellipse cx="6" cy="6" rx="2.3" ry="5.2" />
        <line x1="0.8" y1="6" x2="11.2" y2="6" />
      </g>
    );
  }
  if (t === 'container' || t === 'kubernetes') {
    return (
      <g transform="translate(127, 9)" stroke={stroke} fill="none" strokeWidth="1.3">
        <path d="M6,0.5 L11.5,3.5 V9.5 L6,12.5 L0.5,9.5 V3.5 Z" />
        <circle cx="6" cy="6.5" r="1.5" fill={stroke} />
      </g>
    );
  }
  if (t === 'mainframe') {
    return (
      <g transform="translate(127, 9)" stroke={stroke} fill="none" strokeWidth="1.3">
        <rect x="0.5" y="1" width="11" height="4" rx="1" />
        <rect x="0.5" y="7" width="11" height="4" rx="1" />
      </g>
    );
  }
  if (t === 'application') {
    return (
      <g transform="translate(127, 9)" stroke={stroke} fill="none" strokeWidth="1.3">
        <rect x="0.5" y="1" width="11" height="10" rx="2" />
        <line x1="0.5" y1="4.5" x2="11.5" y2="4.5" />
      </g>
    );
  }
  return (
    <g transform="translate(127, 9)" stroke={stroke} fill="none" strokeWidth="1.3">
      <rect x="1" y="1" width="10" height="10" rx="2" />
      <circle cx="6" cy="6" r="1.8" />
    </g>
  );
}

export function ArchitectureDiagram({ applicationName, relationships }: ArchitectureDiagramProps) {
  const [selectedEdge, setSelectedEdge] = useState<ArchitectureRelationship | null>(null);
  const [viewMode, setViewMode] = useState<'diagram' | 'table'>('diagram');
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    for (const rel of relationships) {
      if (rel.direction === 'inbound') set.add(rel.fromType);
      else set.add(rel.toType);
    }
    return Array.from(set).sort();
  }, [relationships]);

  const filteredRelationships = useMemo(() => {
    const q = search.trim().toLowerCase();
    return relationships.filter((rel) => {
      const peerType = rel.direction === 'inbound' ? rel.fromType : rel.toType;
      if (typeFilter !== 'all' && peerType !== typeFilter) return false;
      if (!q) return true;
      const hay = `${rel.fromLabel} ${rel.toLabel} ${rel.protocol || ''} ${peerType} ${rel.relationshipStatus}`.toLowerCase();
      return hay.includes(q);
    });
  }, [relationships, search, typeFilter]);

  const { nodes, edges } = useMemo(() => {
    const centerId = '__center__';
    const center: DiagramNode = {
      id: centerId,
      label: applicationName,
      type: 'application',
      x: 380,
      y: 170,
      isCenter: true,
    };

    const inboundMap = new Map<string, { label: string; type: string }>();
    const outboundMap = new Map<string, { label: string; type: string }>();

    for (const rel of filteredRelationships) {
      if (rel.direction === 'inbound') {
        inboundMap.set(rel.fromNodeId, { label: rel.fromLabel, type: rel.fromType });
      } else {
        outboundMap.set(rel.toNodeId, { label: rel.toLabel, type: rel.toType });
      }
    }

    const inboundNodes: DiagramNode[] = Array.from(inboundMap.entries()).map(([id, info], idx, arr) => ({
      id,
      label: info.label,
      type: info.type,
      x: 115,
      y: arr.length === 1 ? 170 : 60 + (idx * 220) / Math.max(1, arr.length - 1),
    }));

    const outboundNodes: DiagramNode[] = Array.from(outboundMap.entries()).map(([id, info], idx, arr) => ({
      id,
      label: info.label,
      type: info.type,
      x: 645,
      y: arr.length === 1 ? 170 : 60 + (idx * 220) / Math.max(1, arr.length - 1),
    }));

    const nodeLookup = new Map<string, DiagramNode>();
    nodeLookup.set(centerId, center);
    for (const n of [...inboundNodes, ...outboundNodes]) nodeLookup.set(n.id, n);

    const mappedEdges = filteredRelationships.map((rel) => {
      const from = rel.direction === 'inbound' ? nodeLookup.get(rel.fromNodeId) : center;
      const to = rel.direction === 'inbound' ? center : nodeLookup.get(rel.toNodeId);
      return { rel, from: from || center, to: to || center };
    });

    return { nodes: [center, ...inboundNodes, ...outboundNodes], edges: mappedEdges };
  }, [applicationName, filteredRelationships]);

  if (relationships.length === 0) {
    return (
      <EmptyState
        imageSrc={VERITAS_ASSETS.emptyArchitecture}
        imageAlt="No architecture dependencies extracted yet"
        title="No architecture dependencies discovered yet"
        description="Once authorized Jira or Confluence evidence is ingested, upstream and downstream dependencies will appear here automatically."
      />
    );
  }

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 flex flex-col gap-4 overflow-y-auto bg-[var(--v-canvas)] p-6'
          : 'space-y-4'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--v-text-muted)]" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter components…"
              className="w-44 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--v-text)] placeholder:text-[var(--v-text-muted)] focus:border-[#2563EB] focus:outline-none dark:bg-[var(--v-canvas)]"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter dependencies by component type"
            className="rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text)] dark:bg-[var(--v-canvas)]"
          >
            <option value="all">All types</option>
            {availableTypes.map((t) => (
              <option key={t} value={t}>
                {t.toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] p-1">
            <button
              type="button"
              onClick={() => setViewMode('diagram')}
              aria-pressed={viewMode === 'diagram'}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                viewMode === 'diagram'
                  ? 'bg-[var(--v-primary-soft)] text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[var(--v-text-secondary)]'
              }`}
            >
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              Diagram
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                viewMode === 'table'
                  ? 'bg-[var(--v-primary-soft)] text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[var(--v-text-secondary)]'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              Table
            </button>
          </div>

          {viewMode === 'diagram' && (
            <div className="flex items-center gap-1 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] p-1">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                className="rounded p-1 text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="min-w-[42px] text-center font-mono text-[11px] text-[var(--v-text-secondary)] tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(1.9, Number((z + 0.15).toFixed(2))))}
                className="rounded p-1 text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Reset zoom"
                onClick={() => setZoom(1)}
                className="rounded p-1 text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            aria-label={fullscreen ? 'Exit full screen diagram' : 'Open full screen diagram'}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
          >
            {fullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--v-text-muted)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-6 bg-[#2563EB]" /> Documented dependency
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-[#94A3B8]" /> Inferred from stack/infra
          </span>
          <span className="hidden items-center gap-2 border-l border-[var(--v-border)] pl-3 sm:inline-flex">
            {availableTypes.slice(0, 5).map((t) => {
              const st = TYPE_STYLE[t] || TYPE_STYLE.service;
              return (
                <span key={t} className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-xs"
                    style={{ backgroundColor: st.stroke }}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[10px]">{st.badge}</span>
                </span>
              );
            })}
          </span>
        </div>
        <span className="font-mono tabular-nums">
          {filteredRelationships.length} of {relationships.length} dependencies
        </span>
      </div>

      {viewMode === 'table' ? (
        <div className="v-card overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-[var(--v-border)] bg-[var(--v-surface-muted)]/60 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-muted)]">
              <tr>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5">Target</th>
                <th className="px-4 py-2.5">Direction</th>
                <th className="px-4 py-2.5">Protocol</th>
                <th className="px-4 py-2.5">Confidence</th>
                <th className="px-4 py-2.5">Evidence Docs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--v-border)]">
              {filteredRelationships.map((rel) => (
                <tr key={rel.id} className="hover:bg-[var(--v-surface-muted)]/40">
                  <td className="px-4 py-2.5 font-medium text-[var(--v-text)]">{rel.fromLabel}</td>
                  <td className="px-4 py-2.5 font-medium text-[var(--v-text)]">{rel.toLabel}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] uppercase text-[var(--v-text-secondary)]">
                    {rel.direction}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--v-text-secondary)]">
                    {rel.protocol || 'unspecified'}
                  </td>
                  <td className="px-4 py-2.5 text-[11px] font-semibold uppercase text-[#2563EB] dark:text-[#60A5FA]">
                    {rel.relationshipStatus}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[10px] text-[var(--v-text-muted)]">
                    {rel.evidenceDocIds.join(', ') || 'none'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-auto rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)] p-4">
          <div style={{ width: `${Math.max(100, zoom * 100)}%` }}>
            <svg
              viewBox="0 0 760 340"
              className="h-[320px] w-full min-w-[640px]"
              style={{ height: `${Math.round(320 * zoom)}px` }}
              role="img"
              aria-label={`Architecture diagram for ${applicationName} with ${filteredRelationships.length} dependencies`}
            >
              <defs>
                <marker id="arrow-doc" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8 Z" fill="#2563EB" />
                </marker>
                <marker id="arrow-inf" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8 Z" fill="#94A3B8" />
                </marker>
              </defs>

              {edges.map(({ rel, from, to }) => {
                const isDoc = rel.relationshipStatus === 'documented';
                const isSelected = selectedEdge?.id === rel.id;
                const startX = from.x + (from.x < to.x ? 78 : -78);
                const endX = to.x + (from.x < to.x ? -82 : 82);
                const midX = (startX + endX) / 2;
                const midY = (from.y + to.y) / 2 - 7;
                return (
                  <g
                    key={rel.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect dependency ${rel.fromLabel} to ${rel.toLabel}`}
                    onClick={() => setSelectedEdge(rel)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedEdge(rel);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    <line
                      x1={startX}
                      y1={from.y}
                      x2={endX}
                      y2={to.y}
                      stroke={isSelected ? '#7C3AED' : isDoc ? '#2563EB' : '#94A3B8'}
                      strokeWidth={isSelected ? 2.6 : 1.75}
                      strokeDasharray={isDoc ? undefined : '5,4'}
                      markerEnd={isDoc ? 'url(#arrow-doc)' : 'url(#arrow-inf)'}
                    />
                    {rel.protocol && rel.protocol !== 'unspecified' && (
                      <text
                        x={midX}
                        y={midY}
                        textAnchor="middle"
                        className="fill-[#475569] text-[10px] font-medium dark:fill-[#CBD5E1]"
                      >
                        {rel.protocol}
                      </text>
                    )}
                  </g>
                );
              })}

              {nodes.map((node) => {
                const st = TYPE_STYLE[node.type] || TYPE_STYLE.service;
                return (
                  <g key={node.id} transform={`translate(${node.x - 76}, ${node.y - 26})`}>
                    <rect
                      width={152}
                      height={52}
                      rx={10}
                      fill={st.fill}
                      stroke={st.stroke}
                      strokeWidth={node.isCenter ? 2.2 : 1.4}
                    />
                    <text
                      x={10}
                      y={16}
                      className="font-mono text-[9px] font-semibold"
                      fill={st.stroke}
                    >
                      {st.badge}
                    </text>
                    {renderNodeGlyph(node.type, st.stroke)}
                    <text
                      x={10}
                      y={36}
                      className="text-[11px] font-semibold"
                      fill="#0F172A"
                    >
                      {node.label.length > 20 ? `${node.label.slice(0, 19)}…` : node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {selectedEdge && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[var(--v-primary-soft)] p-3.5 text-xs text-[#1E3A8A] dark:border-[#1E40AF]/60 dark:text-[#BFDBFE]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">
              {selectedEdge.fromLabel} → {selectedEdge.toLabel} ({selectedEdge.protocol || 'unspecified'})
            </span>
            <button
              type="button"
              onClick={() => setSelectedEdge(null)}
              className="text-[11px] font-medium underline"
            >
              Close
            </button>
          </div>
          <div className="mt-1 text-[11px]">
            Status: <strong className="uppercase">{selectedEdge.relationshipStatus}</strong> · Evidence docs:{' '}
            <span className="font-mono">{selectedEdge.evidenceDocIds.join(', ') || 'none'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
