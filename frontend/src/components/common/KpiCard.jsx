export function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  accent = 'navy',
  onClick,
}) {
  const accentMap = {
    navy: 'bg-[#232F3E]/10 text-[#232F3E] border-[#232F3E]/15',
    orange: 'bg-[#FF9900]/15 text-[#B45309] border-[#FF9900]/30',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <div
      onClick={onClick}
      className={`rounded-lg border border-slate-200 bg-white p-4 transition-colors ${
        onClick ? 'cursor-pointer hover:border-[#FF9900] hover:bg-slate-50/40' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            {title}
          </p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-[#131921] tabular-nums">
            {value}
          </p>
        </div>
        {Icon && (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
              accentMap[accent] || accentMap.navy
            }`}
          >
            <Icon className="h-4.5 w-4.5" />
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
        <span className="truncate text-slate-500">{subtitle}</span>
        {trend && (
          <span
            className={`shrink-0 font-semibold ${
              trend.positive ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {trend.label}
          </span>
        )}
      </div>
    </div>
  );
}
