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
}

export function StatusIndicator({ status }: StatusIndicatorProps) {
  const meta = STATUS_META[status];

  const toneStyles: Record<typeof meta.tone, string> = {
    neutral: 'text-[#475569] dark:text-[#94A3B8] bg-[#F1F5F9] dark:bg-[#1E293B] border-[#E2E8F0] dark:border-[#1E293B]',
    info: 'text-[#1D4ED8] dark:text-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 border-[#BFDBFE] dark:border-[#1E40AF]/60',
    warning: 'text-[#B45309] dark:text-[#FCD34D] bg-[#FFFBEB] dark:bg-[#451A03]/55 border-[#FDE68A] dark:border-[#92400E]/70',
    success: 'text-[#15803D] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#052E16]/55 border-[#BBF7D0] dark:border-[#166534]/70',
    danger: 'text-[#B91C1C] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#450A0A]/55 border-[#FECACA] dark:border-[#991B1B]/70',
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
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${toneStyles[meta.tone]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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

  return <span className={`text-xs font-mono tabular-nums whitespace-nowrap ${colorClass}`}>{priority}</span>;
}
