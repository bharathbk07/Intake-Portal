import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  PlayCircle,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { STATUS_META } from '../../data/seedData';
import { RequestPriority, RequestStatus } from '../../types/portal';

interface StatusIndicatorProps {
  status: RequestStatus;
  compact?: boolean;
}

export function StatusIndicator({ status, compact = false }: StatusIndicatorProps) {
  const meta = STATUS_META[status];

  const toneStyles: Record<typeof meta.tone, string> = {
    neutral: 'text-[#475569] dark:text-[#94A3B8]',
    info: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    warning: 'text-[#B45309] dark:text-[#FCD34D]',
    success: 'text-[#15803D] dark:text-[#86EFAC]',
    danger: 'text-[#B91C1C] dark:text-[#FCA5A5]',
  };

  const Icon =
    status === 'completed'
      ? CheckCircle2
      : status === 'rejected'
        ? XCircle
        : status === 'changes_requested'
          ? AlertTriangle
          : status === 'under_review'
            ? Eye
            : status === 'assigned'
              ? UserCheck
              : status === 'in_progress'
                ? PlayCircle
                : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${
        compact ? 'text-[11px]' : 'text-xs'
      } ${toneStyles[meta.tone]}`}
    >
      <Icon className={`${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} shrink-0`} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function PriorityText({ priority }: { priority: RequestPriority }) {
  const colorClass = priority.startsWith('P0')
    ? 'text-[#B91C1C] dark:text-[#FCA5A5] font-semibold'
    : priority.startsWith('P1')
      ? 'text-[#B45309] dark:text-[#FCD34D] font-medium'
      : 'text-[#475569] dark:text-[#94A3B8] font-normal';

  return (
    <span className={`font-mono text-xs tabular-nums whitespace-nowrap ${colorClass}`}>
      {priority}
    </span>
  );
}
