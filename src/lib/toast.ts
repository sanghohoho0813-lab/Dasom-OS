'use client';
import { create } from 'zustand';

export interface ToastItem {
  id: number;
  message: string;
  tone: 'default' | 'error';
  action?: { label: string; onClick: () => void };
  duration: number;
}

interface ToastState {
  items: ToastItem[];
}

export const useToasts = create<ToastState>(() => ({ items: [] }));

let seq = 0;

export function toast(message: string, opts: Partial<Omit<ToastItem, 'id' | 'message'>> = {}) {
  const item: ToastItem = {
    id: ++seq,
    message,
    tone: opts.tone ?? 'default',
    action: opts.action,
    duration: opts.duration ?? (opts.action ? 5000 : 2600),
  };
  // 한 번에 최대 2개만 유지
  useToasts.setState((s) => ({ items: [...s.items.slice(-1), item] }));
  window.setTimeout(() => dismissToast(item.id), item.duration);
  return item.id;
}

export function dismissToast(id: number) {
  useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
}
