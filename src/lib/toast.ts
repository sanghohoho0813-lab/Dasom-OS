'use client';
import { create } from 'zustand';

export interface ToastItem {
  id: number;
  message: string;
  /** default: 됐다 / info: 알려 드림(된 것도 실패한 것도 아님) / error: 안 됐다 */
  tone: 'default' | 'info' | 'error';
  action?: { label: string; onClick: () => void };
  duration: number;
}

interface ToastState {
  items: ToastItem[];
}

export const useToasts = create<ToastState>(() => ({ items: [] }));

let seq = 0;

/**
 * 안내를 읽을 시간(ms). 글이 길면 더 오래 보여 준다.
 * 오류 안내는 '다음에 무엇을 해야 하는지'를 담고 있어 최소 5초(7차: 40자 넘는 안내가 2.6초 만에 사라졌음).
 */
export function readingTime(message: string, tone: ToastItem['tone'], hasAction: boolean): number {
  const least = tone === 'error' || hasAction ? 5000 : 2600;
  return Math.min(9000, Math.max(least, 1500 + message.length * 75));
}

export function toast(message: string, opts: Partial<Omit<ToastItem, 'id' | 'message'>> = {}) {
  const item: ToastItem = {
    id: ++seq,
    message,
    tone: opts.tone ?? 'default',
    action: opts.action,
    duration: opts.duration ?? readingTime(message, opts.tone ?? 'default', !!opts.action),
  };
  // 한 번에 최대 2개만 유지
  useToasts.setState((s) => ({ items: [...s.items.slice(-1), item] }));
  startTimer(item.id, item.duration);
  return item.id;
}

const timers = new Map<number, ReturnType<typeof setTimeout>>();
const endsAt = new Map<number, number>();
const RELEASE_MS = 2500;

function startTimer(id: number, ms: number) {
  clearTimeout(timers.get(id));
  endsAt.set(id, Date.now() + ms);
  timers.set(
    id,
    setTimeout(() => dismissToast(id), ms),
  );
}

/** 머무는 중인 안내와, 머물기 시작했을 때 남아 있던 시간 */
const held = new Map<number, number>();
/** 손가락·마우스를 올려 두거나 키보드로 머무는 동안에는 사라지지 않게 한다(읽거나 누르려는 순간에 없어지지 않게) */
export function holdToast(id: number) {
  if (held.has(id) || !timers.has(id)) return;
  held.set(id, (endsAt.get(id) ?? 0) - Date.now());
  clearTimeout(timers.get(id));
}
export function releaseToast(id: number) {
  const left = held.get(id);
  if (left !== undefined && held.delete(id)) startTimer(id, Math.max(RELEASE_MS, left));
}

export function dismissToast(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  endsAt.delete(id);
  held.delete(id);
  useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
}
