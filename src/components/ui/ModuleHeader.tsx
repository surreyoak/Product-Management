import React from 'react';

interface ModuleHeaderProps {
  title: string;
  description: string;
  actions?: React.ReactNode;
}

export function ModuleHeader({ title, description, actions }: ModuleHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#E5E8EE] mb-6">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-semibold text-[#14263D] tracking-tight">{title}</h1>
        <p className="text-sm text-slate-600 mt-1">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}
