'use client';
import { Plus } from 'lucide-react';

/** 모바일 빠른 추가 버튼 (하단 메뉴 위). PC에서는 상단 '업무 추가' 버튼을 사용 */
export function Fab({ label, onClick, testId = 'fab' }: { label: string; onClick: () => void; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      data-testid={testId}
      data-fab
      className="press fixed bottom-[calc(var(--bottom-nav-h)+16px+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-20 grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-fg shadow-2 lg:hidden"
    >
      <Plus size={28} strokeWidth={2.4} aria-hidden="true" />
    </button>
  );
}
