import React, { useEffect, useState } from 'react';
import {
  Edit3,
  Loader2,
  Lock,
  Plug,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  McpConnection,
  McpConnectionInput,
  McpDemoScenario,
  McpMode,
  McpSettings,
  McpStatus,
} from '../../types/portal';
import { portalApi } from '../../utils/api';
import { SourceSystemIcon } from '../ui/VisualHelpers';

const EMPTY_CONN_DRAFT: McpConnectionInput = {
  name: '',
  connector: 'jira',
  endpointUrl: '',
  secretEnvVar: 'JIRA_MCP_API_TOKEN',
  allowedScopes: ['PAY'],
  enabledTools: ['jira_search_issues', 'jira_get_issue', 'jira_get_acceptance_criteria'],
  timeoutMs: 10000,
  enabled: true,
};

export function AdminMcpSettingsCard({
  onStatusChange,
}: {
  onStatusChange?: (info: {
    status: McpStatus | null;
    settings: McpSettings;
    connections: McpConnection[];
  }) => void;
}) {
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [connections, setConnections] = useState<McpConnection[]>([]);
  const [draft, setDraft] = useState<McpSettings>({
    enabled: true,
    mode: 'synthetic_demo',
    autoRunOnAssign: true,
    jiraEnabled: true,
    confluenceEnabled: true,
    timeoutMs: 10000,
    allowedJiraProjects: ['PAY', 'PLAT', 'IDN', 'RES'],
    allowedConfluenceSpaces: ['ARCH', 'QA', 'SRE', 'SEC'],
    enabledTools: [
      'jira_search_issues',
      'jira_get_issue',
      'jira_get_acceptance_criteria',
      'confluence_search_pages',
      'confluence_get_page',
    ],
    demoScenario: 'normal',
  });
  const [jiraProjectsInput, setJiraProjectsInput] = useState('PAY, PLAT, IDN, RES');
  const [confSpacesInput, setConfSpacesInput] = useState('ARCH, QA, SRE, SEC');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [saveError, setSaveError] = useState('');

  // Connection CRUD form state
  const [editingConnId, setEditingConnId] = useState<string | null>(null);
  const [showConnForm, setShowConnForm] = useState(false);
  const [connDraft, setConnDraft] = useState<McpConnectionInput>(EMPTY_CONN_DRAFT);
  const [connScopesInput, setConnScopesInput] = useState('PAY');
  const [connSaving, setConnSaving] = useState(false);
  const [connError, setConnError] = useState('');
  const [connMsg, setConnMsg] = useState('');

  useEffect(() => {
    let active = true;
    portalApi
      .getMcpSettings()
      .then((res) => {
        if (!active) return;
        setStatus(res.status);
        setConnections(res.connections || []);
        setDraft({
          enabled: Boolean(res.settings.enabled),
          mode: res.settings.mode,
          autoRunOnAssign: Boolean(res.settings.autoRunOnAssign),
          jiraEnabled: Boolean(res.settings.jiraEnabled),
          confluenceEnabled: Boolean(res.settings.confluenceEnabled),
          timeoutMs: Number(res.settings.timeoutMs),
          allowedJiraProjects: res.settings.allowedJiraProjects || [],
          allowedConfluenceSpaces: res.settings.allowedConfluenceSpaces || [],
          enabledTools: res.settings.enabledTools || [],
          demoScenario: res.settings.demoScenario || 'normal',
          updatedAt: res.settings.updatedAt,
          updatedBy: res.settings.updatedBy,
        });
        setJiraProjectsInput((res.settings.allowedJiraProjects || []).join(', '));
        setConfSpacesInput((res.settings.allowedConfluenceSpaces || []).join(', '));
        onStatusChange?.({
          status: res.status,
          settings: res.settings,
          connections: res.connections || [],
        });
      })
      .catch(() => {
        if (active) setStatus(null);
      });
    return () => {
      active = false;
    };
  }, [onStatusChange]);

  const toggleTool = (toolId: string) => {
    setDraft((prev) => ({
      ...prev,
      enabledTools: prev.enabledTools.includes(toolId)
        ? prev.enabledTools.filter((t) => t !== toolId)
        : [...prev.enabledTools, toolId],
    }));
  };

  const toggleConnTool = (toolId: string) => {
    setConnDraft((prev) => ({
      ...prev,
      enabledTools: prev.enabledTools.includes(toolId)
        ? prev.enabledTools.filter((t) => t !== toolId)
        : [...prev.enabledTools, toolId],
    }));
  };

  const parseKeys = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

  const openNewConnection = (connector: 'jira' | 'confluence') => {
    const defaultTools = (status?.readOnlyToolsCatalog || [])
      .filter((t) => t.connector === connector)
      .map((t) => t.id);
    setEditingConnId(null);
    setConnDraft({
      name: '',
      connector,
      endpointUrl: '',
      secretEnvVar: connector === 'jira' ? 'JIRA_MCP_API_TOKEN' : 'CONFLUENCE_MCP_API_TOKEN',
      allowedScopes: connector === 'jira' ? ['PAY'] : ['ARCH'],
      enabledTools: defaultTools,
      timeoutMs: 10000,
      enabled: true,
    });
    setConnScopesInput(connector === 'jira' ? 'PAY' : 'ARCH');
    setConnError('');
    setConnMsg('');
    setShowConnForm(true);
  };

  const openEditConnection = (conn: McpConnection) => {
    setEditingConnId(conn.id);
    setConnDraft({
      id: conn.id,
      name: conn.name,
      connector: conn.connector,
      endpointUrl: conn.endpointUrl,
      secretEnvVar: conn.secretEnvVar,
      allowedScopes: conn.allowedScopes,
      enabledTools: conn.enabledTools,
      timeoutMs: conn.timeoutMs,
      enabled: conn.enabled,
    });
    setConnScopesInput((conn.allowedScopes || []).join(', '));
    setConnError('');
    setConnMsg('');
    setShowConnForm(true);
  };

  const handleSaveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnError('');
    setConnMsg('');
    const scopes = parseKeys(connScopesInput);
    const payload: McpConnectionInput = {
      ...connDraft,
      name: connDraft.name.trim(),
      endpointUrl: connDraft.endpointUrl.trim(),
      secretEnvVar: connDraft.secretEnvVar.trim().toUpperCase(),
      allowedScopes: scopes,
      timeoutMs: Number(connDraft.timeoutMs),
    };
    setConnSaving(true);
    try {
      const res = editingConnId
        ? await portalApi.updateMcpConnection(editingConnId, payload)
        : await portalApi.createMcpConnection(payload);
      setConnections(res.connections || []);
      setStatus(res.status);
      onStatusChange?.({
        status: res.status,
        settings: draft,
        connections: res.connections || [],
      });
      setShowConnForm(false);
      setEditingConnId(null);
      setConnMsg(editingConnId ? 'MCP connection updated.' : 'MCP connection added.');
      window.setTimeout(() => setConnMsg(''), 3500);
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Unable to save MCP connection.');
    } finally {
      setConnSaving(false);
    }
  };

  const handleToggleConnectionEnabled = async (conn: McpConnection) => {
    setConnError('');
    try {
      const res = await portalApi.updateMcpConnection(conn.id, {
        ...conn,
        enabled: !conn.enabled,
      });
      setConnections(res.connections || []);
      setStatus(res.status);
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Unable to toggle connection.');
    }
  };

  const handleDeleteConnection = async (connId: string) => {
    setConnError('');
    try {
      const res = await portalApi.deleteMcpConnection(connId);
      setConnections(res.connections || []);
      setStatus(res.status);
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Unable to delete connection.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    setSaveMsg('');

    const timeoutVal = Number(draft.timeoutMs);
    if (!Number.isInteger(timeoutVal) || timeoutVal < 2000 || timeoutVal > 30000) {
      setSaveError('Timeout must be a whole number between 2000 and 30000 ms.');
      return;
    }

    setSaving(true);
    try {
      const res = await portalApi.updateMcpSettings({
        enabled: Boolean(draft.enabled),
        mode: draft.mode,
        autoRunOnAssign: Boolean(draft.autoRunOnAssign),
        jiraEnabled: Boolean(draft.jiraEnabled),
        confluenceEnabled: Boolean(draft.confluenceEnabled),
        timeoutMs: timeoutVal,
        allowedJiraProjects: parseKeys(jiraProjectsInput),
        allowedConfluenceSpaces: parseKeys(confSpacesInput),
        enabledTools: draft.enabledTools,
        demoScenario: draft.demoScenario,
      });
      setStatus(res.status);
      setConnections(res.connections || connections);
      onStatusChange?.({
        status: res.status,
        settings: res.settings,
        connections: res.connections || connections,
      });
      setDraft({
        ...res.settings,
        enabled: Boolean(res.settings.enabled),
        autoRunOnAssign: Boolean(res.settings.autoRunOnAssign),
        jiraEnabled: Boolean(res.settings.jiraEnabled),
        confluenceEnabled: Boolean(res.settings.confluenceEnabled),
        timeoutMs: Number(res.settings.timeoutMs),
      });
      setJiraProjectsInput((res.settings.allowedJiraProjects || []).join(', '));
      setConfSpacesInput((res.settings.allowedConfluenceSpaces || []).join(', '));
      setSaveMsg('MCP agent settings saved — applied immediately with no restart.');
      window.setTimeout(() => setSaveMsg(''), 3500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save MCP settings.');
    } finally {
      setSaving(false);
    }
  };

  const stateLabel =
    status?.effectiveState === 'connected_live'
      ? 'Live Connected'
      : status?.effectiveState === 'blocked_auth_required'
        ? 'Fail-Closed (Source Auth Required)'
        : status?.effectiveState === 'disabled'
          ? 'Disabled'
          : status?.effectiveState === 'synthetic_demo'
            ? 'Synthetic Demo'
            : 'Not Configured';

  const stateTone =
    status?.effectiveState === 'connected_live'
      ? 'text-[#15803D] dark:text-[#86EFAC]'
      : status?.effectiveState === 'blocked_auth_required'
        ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
        : status?.effectiveState === 'disabled' || status?.effectiveState === 'not_configured'
          ? 'text-[#64748B] dark:text-[#94A3B8]'
          : 'text-[#B45309] dark:text-[#FCD34D]';

  const connectorTools = (status?.readOnlyToolsCatalog || []).filter(
    (t) => t.connector === connDraft.connector,
  );

  return (
    <div className="space-y-4 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
        <div className="flex items-center gap-2">
          <Plug className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              MCP Connections & Agent Tools (Jira / Confluence)
            </h2>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Manage read-only Jira & Confluence MCP endpoints. Tokens stay strictly in server environment variables.
            </p>
          </div>
        </div>
        <span className={`text-xs font-semibold whitespace-nowrap ${stateTone}`}>
          {stateLabel}
        </span>
      </div>

      {/* Auth Gate Notice */}
      <div className="flex items-start gap-2 rounded-md border border-[#FDE68A] dark:border-[#92400E]/70 bg-[#FFFBEB] dark:bg-[#451A03]/55 px-3 py-2.5 text-[11px] text-[#92400E] dark:text-[#FDE68A]">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309] dark:text-[#FCD34D]" />
        <span>
          <strong>Session Auth:</strong> {status?.env.serverAuthConfigured ? 'Active (server-verified)' : 'Not configured'}
          {' · '}
          <strong>Per-User Source Auth:</strong>{' '}
          {status?.env.sourceAuthorizationConfigured
            ? 'Configured'
            : 'Pending — live outbound MCP calls remain fail-closed until user-scoped Jira/Confluence authorization is configured.'}
        </span>
      </div>

      {/* Configured Jira & Confluence MCP Connections CRUD */}
      <div className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Configured MCP Connections ({connections.length})
            </h3>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Reference secret environment variable names only — never paste API tokens or credentials here.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openNewConnection('jira')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#1E293B] px-2.5 py-1.5 text-[11px] font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F1F5F9] dark:hover:bg-[#334155]"
            >
              <SourceSystemIcon system="jira" size={14} />
              <span>Add Jira</span>
            </button>
            <button
              type="button"
              onClick={() => openNewConnection('confluence')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#1E293B] px-2.5 py-1.5 text-[11px] font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F1F5F9] dark:hover:bg-[#334155]"
            >
              <SourceSystemIcon system="confluence" size={14} />
              <span>Add Confluence</span>
            </button>
          </div>
        </div>

        {connMsg && (
          <p className="mt-2 text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">{connMsg}</p>
        )}
        {connError && (
          <p className="mt-2 rounded border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-2.5 py-1.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
            {connError}
          </p>
        )}

        {showConnForm && (
          <form
            onSubmit={handleSaveConnection}
            className="mt-3 space-y-3 rounded-md border border-[#BFDBFE] dark:border-[#1E40AF]/60 bg-white dark:bg-[#0F172A] p-3.5"
          >
            <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {editingConnId ? 'Edit MCP Connection' : `New ${connDraft.connector === 'jira' ? 'Jira' : 'Confluence'} MCP Connection`}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                  Connection Name
                </label>
                <input
                  type="text"
                  required
                  value={connDraft.name}
                  onChange={(e) => setConnDraft((p) => ({ ...p, name: e.target.value }))}
                  placeholder={connDraft.connector === 'jira' ? 'Core Jira MCP' : 'Engineering Confluence MCP'}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                  Connector Type
                </label>
                <select
                  value={connDraft.connector}
                  onChange={(e) => {
                    const nextType = e.target.value as 'jira' | 'confluence';
                    const tools = (status?.readOnlyToolsCatalog || [])
                      .filter((t) => t.connector === nextType)
                      .map((t) => t.id);
                    setConnDraft((p) => ({
                      ...p,
                      connector: nextType,
                      secretEnvVar:
                        nextType === 'jira' ? 'JIRA_MCP_API_TOKEN' : 'CONFLUENCE_MCP_API_TOKEN',
                      enabledTools: tools,
                    }));
                  }}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                >
                  <option value="jira">Jira (Read-Only)</option>
                  <option value="confluence">Confluence (Read-Only)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                  MCP HTTPS Endpoint URL
                </label>
                <input
                  type="url"
                  required
                  value={connDraft.endpointUrl}
                  onChange={(e) => setConnDraft((p) => ({ ...p, endpointUrl: e.target.value }))}
                  placeholder="https://mcp.example.com/jira"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                />
                <p className="mt-0.5 text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                  Private, loopback, and metadata addresses are blocked server-side.
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                  Server Secret Env Var Name
                </label>
                <input
                  type="text"
                  required
                  value={connDraft.secretEnvVar}
                  onChange={(e) =>
                    setConnDraft((p) => ({ ...p, secretEnvVar: e.target.value.toUpperCase() }))
                  }
                  placeholder="JIRA_MCP_API_TOKEN"
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                  {connDraft.connector === 'jira' ? 'Allowed Project Keys' : 'Allowed Space Keys'}
                </label>
                <input
                  type="text"
                  value={connScopesInput}
                  onChange={(e) => setConnScopesInput(e.target.value)}
                  placeholder={connDraft.connector === 'jira' ? 'PAY, PLAT' : 'ARCH, QA'}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                  Timeout (ms)
                </label>
                <input
                  type="number"
                  min={2000}
                  max={30000}
                  step={500}
                  value={connDraft.timeoutMs}
                  onChange={(e) => setConnDraft((p) => ({ ...p, timeoutMs: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 self-end pb-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]">
                <input
                  type="checkbox"
                  checked={connDraft.enabled}
                  onChange={(e) => setConnDraft((p) => ({ ...p, enabled: e.target.checked }))}
                  className="h-4 w-4 accent-[#1D4ED8] dark:accent-[#3B82F6]"
                />
                Enabled
              </label>
            </div>

            <div>
              <div className="text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1]">
                Read-Only Tools Allowed on This Connection
              </div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {connectorTools.map((tool) => (
                  <label
                    key={tool.id}
                    className="flex cursor-pointer items-center gap-1.5 rounded border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] px-2 py-1 text-[11px] text-[#0F172A] dark:text-[#F1F5F9]"
                  >
                    <input
                      type="checkbox"
                      checked={connDraft.enabledTools.includes(tool.id)}
                      onChange={() => toggleConnTool(tool.id)}
                      className="h-3.5 w-3.5 accent-[#1D4ED8] dark:accent-[#3B82F6]"
                    />
                    <span className="font-mono">{tool.id}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowConnForm(false);
                  setEditingConnId(null);
                  setConnError('');
                }}
                className="rounded-md border border-[#CBD5E1] dark:border-[#334155] px-3 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={connSaving}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
              >
                {connSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {editingConnId ? 'Save Connection' : 'Add Connection'}
              </button>
            </div>
          </form>
        )}

        {connections.length === 0 ? (
          <div className="mt-3 rounded border border-dashed border-[#CBD5E1] dark:border-[#334155] px-3 py-4 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No Jira or Confluence MCP connections configured yet. Click <strong>Add Jira</strong> or <strong>Add Confluence</strong> above to register a connection.
          </div>
        ) : (
          <div className="mt-3 divide-y divide-[#E2E8F0] dark:divide-[#1E293B] rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]">
            {connections.map((conn) => {
              const tokenPresent = Boolean(status?.env.secretVarStatus?.[conn.secretEnvVar]);
              return (
                <div
                  key={conn.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                    !conn.enabled ? 'opacity-60' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      <SourceSystemIcon system={conn.connector} size={16} />
                      <span>{conn.name}</span>
                      <span className="font-mono text-[10px] uppercase text-[#1D4ED8] dark:text-[#60A5FA]">
                        {conn.connector}
                      </span>
                      <span
                        className={`text-[10px] font-medium ${
                          tokenPresent
                            ? 'text-[#15803D] dark:text-[#86EFAC]'
                            : 'text-[#B45309] dark:text-[#FCD34D]'
                        }`}
                      >
                        {conn.secretEnvVar}: {tokenPresent ? 'Set (hidden)' : 'Missing in env'}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      {conn.endpointUrl}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                      Scopes: {conn.allowedScopes.join(', ') || 'None'} · Tools: {conn.enabledTools.length} · Timeout: {conn.timeoutMs}ms
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleConnectionEnabled(conn)}
                      className="rounded border border-[#CBD5E1] dark:border-[#334155] px-2 py-1 text-[11px] font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]"
                    >
                      {conn.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditConnection(conn)}
                      aria-label={`Edit ${conn.name}`}
                      className="rounded border border-[#CBD5E1] dark:border-[#334155] p-1 text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteConnection(conn.id)}
                      aria-label={`Delete ${conn.name}`}
                      className="rounded border border-[#FECACA] dark:border-[#991B1B]/70 p-1 text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/55"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Server Environment Variable Read-Only Summary */}
      <div className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-3 text-[11px] text-[#334155] dark:text-[#CBD5E1]">
        <div className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          <Lock className="h-3.5 w-3.5 text-[#475569] dark:text-[#94A3B8]" />
          Server Environment Secrets Status (read-only)
        </div>
        <div className="mt-2 grid grid-cols-1 gap-1.5 font-mono sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-2.5 py-1.5">
            <span className="text-[#475569] dark:text-[#94A3B8]">JIRA_MCP_API_TOKEN</span>
            <span className={status?.env.jira.tokenConfigured ? 'text-[#15803D] dark:text-[#86EFAC]' : 'text-[#64748B] dark:text-[#94A3B8]'}>
              {status?.env.jira.tokenConfigured ? 'Set (hidden)' : 'Not set'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] px-2.5 py-1.5">
            <span className="text-[#475569] dark:text-[#94A3B8]">CONFLUENCE_MCP_API_TOKEN</span>
            <span className={status?.env.confluence.tokenConfigured ? 'text-[#15803D] dark:text-[#86EFAC]' : 'text-[#64748B] dark:text-[#94A3B8]'}>
              {status?.env.confluence.tokenConfigured ? 'Set (hidden)' : 'Not set'}
            </span>
          </div>
        </div>
      </div>

      {/* Global Agent Policy Form */}
      <form onSubmit={handleSave} className="space-y-3 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8]">
            Global Agent Policy (SQLite)
          </span>
          {draft.updatedBy && draft.updatedAt && (
            <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Saved by {draft.updatedBy}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] px-3 py-2">
            <div>
              <div className="text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Enable MCP Agent</div>
              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Master toggle for retrieval</div>
            </div>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}
              className="h-4 w-4 accent-[#1D4ED8] dark:accent-[#3B82F6]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] px-3 py-2">
            <div>
              <div className="text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Auto-Run on Assign</div>
              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Run workflow when assigned</div>
            </div>
            <input
              type="checkbox"
              checked={draft.autoRunOnAssign}
              onChange={(e) => setDraft((p) => ({ ...p, autoRunOnAssign: e.target.checked }))}
              className="h-4 w-4 accent-[#1D4ED8] dark:accent-[#3B82F6]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] px-3 py-2">
            <span className="text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Jira Connector Enabled</span>
            <input
              type="checkbox"
              checked={draft.jiraEnabled}
              onChange={(e) => setDraft((p) => ({ ...p, jiraEnabled: e.target.checked }))}
              className="h-4 w-4 accent-[#1D4ED8] dark:accent-[#3B82F6]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] px-3 py-2">
            <span className="text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">Confluence Connector Enabled</span>
            <input
              type="checkbox"
              checked={draft.confluenceEnabled}
              onChange={(e) => setDraft((p) => ({ ...p, confluenceEnabled: e.target.checked }))}
              className="h-4 w-4 accent-[#1D4ED8] dark:accent-[#3B82F6]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Execution Mode
            </label>
            <select
              value={draft.mode}
              onChange={(e) => setDraft((p) => ({ ...p, mode: e.target.value as McpMode }))}
              className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
            >
              <option value="synthetic_demo">Standard (Demo Off)</option>
              <option value="live_mcp">Live MCP (Fail-Closed)</option>
            </select>
          </div>
          {status?.demoMode && (
            <div>
              <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Demo Scenario
              </label>
              <select
                value={draft.demoScenario}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, demoScenario: e.target.value as McpDemoScenario }))
                }
                className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
              >
                <option value="normal">Matched Synthetic Records</option>
                <option value="missing_data">Missing Data State</option>
                <option value="connection_error">Connection Error State</option>
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Global Timeout Cap (ms)
            </label>
            <input
              type="number"
              min={2000}
              max={30000}
              step={500}
              value={draft.timeoutMs}
              onChange={(e) => setDraft((p) => ({ ...p, timeoutMs: Number(e.target.value) }))}
              className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] dark:text-[#F1F5F9] tabular-nums"
            />
          </div>
        </div>

        <div className="rounded-md border border-[#E2E8F0] dark:border-[#1E293B] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Global Read-Only Tool Allowlist
            </span>
            <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Write/delete tools blocked server-side
            </span>
          </div>
          <div className="mt-2.5 space-y-1.5">
            {(status?.readOnlyToolsCatalog || []).map((tool) => {
              const checked = draft.enabledTools.includes(tool.id);
              return (
                <label
                  key={tool.id}
                  className="flex cursor-pointer items-start justify-between gap-3 rounded border border-[#E2E8F0]/80 dark:border-[#1E293B]/80 bg-[#F8FAFC] dark:bg-[#0B1120] px-2.5 py-1.5 text-[11px]"
                >
                  <div>
                    <div className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                      {tool.label}{' '}
                      <span className="font-mono text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                        ({tool.id})
                      </span>
                    </div>
                    <div className="text-[#64748B] dark:text-[#94A3B8]">{tool.description}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleTool(tool.id)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#1D4ED8] dark:accent-[#3B82F6]"
                  />
                </label>
              );
            })}
          </div>
        </div>

        {saveError && (
          <p className="rounded-md border border-[#FECACA] dark:border-[#991B1B]/70 bg-[#FEF2F2] dark:bg-[#450A0A]/55 px-3 py-2 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
            {saveError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] dark:border-[#1E293B] pt-3">
          <div className="text-xs font-medium text-[#15803D] dark:text-[#86EFAC]">{saveMsg}</div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] dark:hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save MCP Policy
          </button>
        </div>
      </form>
    </div>
  );
}
