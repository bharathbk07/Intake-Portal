import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  FileText,
  Layers,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { ApplicationRecord } from '../../types/intelligence';
import { PortalUser } from '../../types/portal';
import { intelligenceApi } from '../../utils/intelligenceApi';
import { VERITAS_ASSETS } from '../ui/veritasAssets';
import { SectionVisualBanner, SourceSystemIcon } from '../ui/VisualHelpers';
import { ApplicationDetailPage } from './ApplicationDetailPage';

interface ApplicationRegistryPageProps {
  currentUser: PortalUser;
}

export function ApplicationRegistryPage({ currentUser }: ApplicationRegistryPageProps) {
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [critFilter, setCritFilter] = useState<string>('all');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [newName, setNewName] = useState('');
  const [newApmId, setNewApmId] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [newTeam, setNewTeam] = useState('');
  const [newCriticality, setNewCriticality] = useState<'critical' | 'high' | 'medium' | 'low'>('high');
  const [newAliases, setNewAliases] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const canEdit = currentUser.role === 'admin' || currentUser.role === 'reviewer';

  const loadApps = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await intelligenceApi.listApplications(search.trim());
      setApplications(res.applications || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load application registry.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadApps();
  }, [loadApps]);

  const filtered = useMemo(() => {
    return applications.filter((a) => critFilter === 'all' || a.businessCriticality === critFilter);
  }, [applications, critFilter]);

  const kpis = useMemo(() => {
    const withProfile = applications.filter((a) => a.profileVersion > 0).length;
    const totalDocs = applications.reduce((acc, a) => acc + a.jiraDocCount + a.confluenceDocCount, 0);
    const totalGaps = applications.reduce((acc, a) => acc + a.gapCount, 0);
    const totalRisks = applications.reduce((acc, a) => acc + a.riskCount, 0);
    return { total: applications.length, withProfile, totalDocs, totalGaps, totalRisks };
  }, [applications]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await intelligenceApi.createApplication({
        name: newName.trim(),
        apmId: newApmId.trim() || null,
        businessDomain: newDomain.trim(),
        engineeringTeam: newTeam.trim(),
        businessCriticality: newCriticality,
        description: newDescription.trim(),
        aliases: newAliases.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setShowCreate(false);
      setNewName('');
      setNewApmId('');
      setNewDomain('');
      setNewTeam('');
      setNewAliases('');
      setNewDescription('');
      await loadApps();
      setSelectedAppId(created.application.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create application.');
    } finally {
      setSaving(false);
    }
  };

  if (selectedAppId) {
    return (
      <ApplicationDetailPage
        applicationId={selectedAppId}
        currentUser={currentUser}
        onBack={() => {
          setSelectedAppId(null);
          void loadApps();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionVisualBanner
        imageSrc={VERITAS_ASSETS.intelHub}
        imageAlt="Canonical application intelligence registry connecting Jira, Confluence, and architecture maps"
        kicker="Application Intelligence"
        icon={BrainCircuit}
        title="Canonical Application Registry"
        description="Track verified Jira and Confluence evidence coverage, architecture topology, non-functional requirements, risks, and versioned snapshots."
        meta={
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void loadApps()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowCreate((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Register Application
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Registered Applications', value: kpis.total, sub: `${kpis.withProfile} with profiles`, icon: Layers },
          { label: 'Indexed Evidence Docs', value: kpis.totalDocs, sub: 'Active Jira & Confluence', icon: FileText },
          { label: 'Open Knowledge Gaps', value: kpis.totalGaps, sub: 'Missing NFR / baseline items', icon: AlertTriangle },
          { label: 'Identified Risks', value: kpis.totalRisks, sub: 'From incidents & conflicts', icon: ShieldAlert },
        ].map(({ label, value, sub, icon: Icon }) => (
          <div
            key={label}
            className="rounded-lg border border-[#E2E8F0] bg-white p-4 dark:border-[#1E293B] dark:bg-[#0F172A]"
          >
            <div className="flex items-center justify-between text-xs text-[#64748B] dark:text-[#94A3B8]">
              <span>{label}</span>
              <Icon className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {value}
            </div>
            <div className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{sub}</div>
          </div>
        ))}
      </div>

      {showCreate && canEdit && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border border-[#BFDBFE] bg-white p-5 space-y-4 dark:border-[#1E40AF]/60 dark:bg-[#0F172A]"
        >
          <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Register Canonical Application
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">Application Name *</label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Payments Core"
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">APM / External ID</label>
              <input
                value={newApmId}
                onChange={(e) => setNewApmId(e.target.value)}
                placeholder="e.g. APM-0042"
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">Criticality</label>
              <select
                value={newCriticality}
                onChange={(e) => setNewCriticality(e.target.value as any)}
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9]"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">Business Domain</label>
              <input
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="e.g. Checkout & Payments"
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">Engineering Team</label>
              <input
                value={newTeam}
                onChange={(e) => setNewTeam(e.target.value)}
                placeholder="e.g. Core Ledger Platform"
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">Aliases (comma-separated)</label>
              <input
                value={newAliases}
                onChange={(e) => setNewAliases(e.target.value)}
                placeholder="e.g. PayCore, PaymentService"
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9]"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">Description</label>
              <textarea
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-md border border-[#CBD5E1] px-3 py-1.5 text-xs font-medium text-[#334155] dark:border-[#334155] dark:text-[#CBD5E1]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-[#1D4ED8] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Create Application'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#94A3B8]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by application name, APM ID, domain, or team…"
            className="w-full rounded-md border border-[#CBD5E1] bg-white py-2 pl-8 pr-3 text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9]"
          />
        </div>
        <select
          value={critFilter}
          onChange={(e) => setCritFilter(e.target.value)}
          className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9]"
        >
          <option value="all">All Criticality Levels</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-lg border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#0F172A]" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center dark:border-[#334155] dark:bg-[#0F172A]">
          <img
            src={VERITAS_ASSETS.svg.registryEmpty}
            alt="No canonical applications registered yet"
            className="mx-auto h-36 w-auto"
          />
          <h3 className="mt-4 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            No applications registered yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#64748B] dark:text-[#94A3B8]">
            Register a canonical application to map approved Jira projects and Confluence spaces. No placeholder or fabricated intelligence records are seeded automatically.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#0F172A]">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3">Application</th>
                <th className="px-4 py-3">Criticality</th>
                <th className="px-4 py-3">Sources (J/C)</th>
                <th className="px-4 py-3">Coverage</th>
                <th className="px-4 py-3">Requests</th>
                <th className="px-4 py-3">Risks / Gaps</th>
                <th className="px-4 py-3">Profile / Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {filtered.map((app) => (
                <tr
                  key={app.id}
                  onClick={() => setSelectedAppId(app.id)}
                  className="cursor-pointer transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60"
                >
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{app.name}</div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      {app.apmId ? `${app.apmId} · ` : ''}{app.businessDomain || app.engineeringTeam || 'Unassigned domain'}
                    </div>
                  </td>
                  <td className="px-4 py-3 uppercase text-[11px] font-semibold text-[#334155] dark:text-[#CBD5E1]">
                    {app.businessCriticality}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1" title="Jira documents">
                        <SourceSystemIcon system="jira" size={14} />
                        {app.jiraDocCount}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Confluence documents">
                        <SourceSystemIcon system="confluence" size={14} />
                        {app.confluenceDocCount}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                      {app.jiraSourceCount} proj · {app.confluenceSourceCount} spaces
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#1E293B]">
                        <div
                          className="h-full rounded-full bg-[#1D4ED8] dark:bg-[#60A5FA]"
                          style={{ width: `${app.coverage?.overallPercent || 0}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px]">{app.coverage?.overallPercent || 0}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">{app.requestCount}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">
                    {app.riskCount} risks · {app.gapCount} gaps
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    <div>{app.profileVersion > 0 ? `v${app.profileVersion}` : 'No profile'}</div>
                    <div className="font-mono text-[10px]">{app.latestJob?.status || 'idle'}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
