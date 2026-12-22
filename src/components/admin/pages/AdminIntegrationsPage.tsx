import React, { useCallback, useState } from 'react';
import { AiConnectionStatus, McpConnection, McpSettings, McpStatus } from '../../../types/portal';
import { IntegrationTopologyDiagram } from '../../ui/VisualHelpers';
import { AdminLiteLlmCard } from '../AdminLiteLlmCard';
import { AdminMcpSettingsCard } from '../AdminMcpSettingsCard';

export function AdminIntegrationsPage() {
  const [aiStatus, setAiStatus] = useState<AiConnectionStatus | null>(null);
  const [mcpInfo, setMcpInfo] = useState<{
    status: McpStatus | null;
    settings: McpSettings | null;
    connections: McpConnection[];
  }>({ status: null, settings: null, connections: [] });

  const handleAiStatusChange = useCallback((status: AiConnectionStatus | null) => {
    setAiStatus(status);
  }, []);

  const handleMcpStatusChange = useCallback(
    (info: { status: McpStatus | null; settings: McpSettings; connections: McpConnection[] }) => {
      setMcpInfo(info);
    },
    [],
  );

  const liteLlmState: 'connected' | 'disabled' | 'fallback' =
    aiStatus?.mode === 'litellm'
      ? 'connected'
      : aiStatus?.mode === 'disabled'
        ? 'disabled'
        : 'fallback';

  const jiraCount = mcpInfo.connections.filter((c) => c.connector === 'jira' && c.enabled).length;
  const confluenceCount = mcpInfo.connections.filter(
    (c) => c.connector === 'confluence' && c.enabled,
  ).length;

  return (
    <div className="space-y-6">
      <IntegrationTopologyDiagram
        liteLlmState={liteLlmState}
        jiraEnabled={Boolean(mcpInfo.settings?.jiraEnabled)}
        jiraCount={jiraCount}
        confluenceEnabled={Boolean(mcpInfo.settings?.confluenceEnabled)}
        confluenceCount={confluenceCount}
        mcpMode={mcpInfo.settings?.mode || 'unconfigured'}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2 items-start">
        <AdminLiteLlmCard onStatusChange={handleAiStatusChange} />
        <AdminMcpSettingsCard onStatusChange={handleMcpStatusChange} />
      </div>
    </div>
  );
}
