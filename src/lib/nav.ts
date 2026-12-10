/**
 * NavigationRegistry — PC 사이드바, 모바일 왼쪽 전체 메뉴, 하단 메뉴가 모두 이 정의를 사용한다.
 * 새 메뉴는 여기에만 추가한다(양쪽 진입점 자동 반영, MOBILE_PARITY 테스트가 대조).
 */
import { CalendarDays, House, Layers, Settings, SquareCheckBig, StickyNote, type LucideIcon } from 'lucide-react';

export interface NavItem {
  id: 'home' | 'tasks' | 'calendar' | 'businesses' | 'notes' | 'settings';
  label: string;
  href: string;
  icon: LucideIcon;
  group: 'main' | 'system';
  /** 모바일 하단 메뉴 노출 여부 (나머지는 '전체' 메뉴에서 접근) */
  bottom: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: '홈', href: '/', icon: House, group: 'main', bottom: true },
  { id: 'tasks', label: '업무', href: '/tasks', icon: SquareCheckBig, group: 'main', bottom: true },
  { id: 'calendar', label: '일정', href: '/calendar', icon: CalendarDays, group: 'main', bottom: true },
  { id: 'businesses', label: '사업체', href: '/businesses', icon: Layers, group: 'main', bottom: true },
  { id: 'notes', label: '메모', href: '/notes', icon: StickyNote, group: 'main', bottom: false },
  { id: 'settings', label: '설정', href: '/settings', icon: Settings, group: 'system', bottom: false },
];

export function activeNavId(pathname: string): NavItem['id'] | null {
  if (pathname === '/') return 'home';
  const hit = NAV_ITEMS.find((n) => n.href !== '/' && (pathname === n.href || pathname.startsWith(`${n.href}/`)));
  return hit?.id ?? null;
}

export function navLabel(id: NavItem['id'] | null): string {
  return NAV_ITEMS.find((n) => n.id === id)?.label ?? '';
}
