'use client';
import { create } from 'zustand';
import type { AIActionId } from './ai';
import type { CalEvent, Id, Note, Task } from './types';

interface EditorState<T> {
  open: boolean;
  id?: Id;
  preset?: Partial<T>;
}

interface UIState {
  drawer: boolean;
  settings: boolean;
  task: EditorState<Task>;
  event: EditorState<CalEvent> & { date?: string };
  note: EditorState<Note>;
  business: { open: boolean; id?: Id; preset?: { kind?: 'existing' | 'new_corp' } };
  ai: { open: boolean; actionId?: AIActionId };
}

export const useUI = create<UIState>(() => ({
  drawer: false,
  settings: false,
  task: { open: false },
  event: { open: false },
  note: { open: false },
  business: { open: false },
  ai: { open: false },
}));

export const ui = {
  openDrawer: () => useUI.setState({ drawer: true }),
  closeDrawer: () => useUI.setState({ drawer: false }),
  openSettings: () => useUI.setState({ settings: true }),
  closeSettings: () => useUI.setState({ settings: false }),
  newTask: (preset?: Partial<Task>) => useUI.setState({ task: { open: true, preset } }),
  editTask: (id: Id) => useUI.setState({ task: { open: true, id } }),
  closeTask: () => useUI.setState({ task: { open: false } }),
  newEvent: (preset?: Partial<CalEvent>) => useUI.setState({ event: { open: true, preset } }),
  editEvent: (id: Id, date?: string) => useUI.setState({ event: { open: true, id, date } }),
  closeEvent: () => useUI.setState({ event: { open: false } }),
  newNote: (preset?: Partial<Note>) => useUI.setState({ note: { open: true, preset } }),
  editNote: (id: Id) => useUI.setState({ note: { open: true, id } }),
  closeNote: () => useUI.setState({ note: { open: false } }),
  newBusiness: (kind?: 'existing' | 'new_corp') => useUI.setState({ business: { open: true, preset: { kind } } }),
  editBusiness: (id: Id) => useUI.setState({ business: { open: true, id } }),
  closeBusiness: () => useUI.setState({ business: { open: false } }),
  openAI: (actionId: AIActionId) => useUI.setState({ ai: { open: true, actionId } }),
  closeAI: () => useUI.setState({ ai: { open: false } }),
};
