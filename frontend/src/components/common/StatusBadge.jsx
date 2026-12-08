import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CopyX,
  ShieldAlert,
} from 'lucide-react';

const STATUS_STYLES = {
  approved: {
    label: 'Approved',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  pending_review: {
    label: 'Pending Review',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Clock,
  },
  discrepancy: {
    label: 'Discrepancy',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: AlertTriangle,
  },
  duplicate: {
    label: 'Duplicate',
    classes: 'bg-orange-50 text-orange-800 border-orange-200',
    icon: CopyX,
  },
  rejected: {
    label: 'Flagged / Hold',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
    icon: ShieldAlert,
  },
};

export function StatusBadge({ status }) {
  const config = STATUS_STYLES[status] || STATUS_STYLES.pending_review;
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${config.classes}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {config.label}
    </span>
  );
}
