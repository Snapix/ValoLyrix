import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex h-full min-h-[120px] w-full flex-col items-center justify-center gap-2 p-4 text-center">
      <div className="text-text-muted">{icon}</div>
      <div className="text-xs font-semibold text-text-primary">{title}</div>
      <p className="max-w-[230px] text-[11px] text-text-secondary">{description}</p>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
