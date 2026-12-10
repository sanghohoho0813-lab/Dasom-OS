'use client';
import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Button } from './primitives';

/** 되돌릴 수 없는 작업: 한 번 더 눌러야 실행 (4초 안에) */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  icon,
  variant = 'danger',
  size = 'md',
  testId,
  block,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<unknown>;
  icon?: LucideIcon;
  variant?: 'danger' | 'outline' | 'ghost';
  size?: 'md' | 'sm';
  testId?: string;
  block?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <Button
      variant={armed ? 'danger' : variant}
      size={size}
      icon={icon}
      block={block}
      data-testid={testId}
      aria-live="polite"
      onClick={async () => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        await onConfirm();
      }}
      className={armed ? 'ring-2 ring-danger' : undefined}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
