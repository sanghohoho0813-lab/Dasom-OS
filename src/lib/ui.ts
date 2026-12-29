'use client';
import { create } from 'zustand';
import type { AIActionId } from './ai';
import type { BusinessKind, CalEvent, Id, Note, Task } from './types';

interface EditorState<T> {
  open: boolean;
  id?: Id;
  preset?: Partial<T>;
  /** 저장하지 않고 닫은 내용(보관본의 번호)을 되살리며 열기(7차, D60) */
  resume?: Id;
}
type OpenOpts = { resume?: Id };

interface UIState {
  drawer: boolean;
  settings: boolean;
  task: EditorState<Task>;
  event: EditorState<CalEvent> & { date?: string };
  note: EditorState<Note>;
  /** info: '기본 정보' 칸부터 보이게 연다 */
  business: { open: boolean; id?: Id; preset?: { kind?: BusinessKind }; resume?: Id; info?: boolean };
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
  newTask: (preset?: Partial<Task>, o: OpenOpts = {}) => useUI.setState({ task: { open: true, preset, ...o } }),
  editTask: (id: Id, o: OpenOpts = {}) => useUI.setState({ task: { open: true, id, ...o } }),
  closeTask: () => useUI.setState({ task: { open: false } }),
  newEvent: (preset?: Partial<CalEvent>, o: OpenOpts = {}) => useUI.setState({ event: { open: true, preset, ...o } }),
  editEvent: (id: Id, date?: string, o: OpenOpts = {}) => useUI.setState({ event: { open: true, id, date, ...o } }),
  closeEvent: () => useUI.setState({ event: { open: false } }),
  newNote: (preset?: Partial<Note>, o: OpenOpts = {}) => useUI.setState({ note: { open: true, preset, ...o } }),
  editNote: (id: Id, o: OpenOpts = {}) => useUI.setState({ note: { open: true, id, ...o } }),
  closeNote: () => useUI.setState({ note: { open: false } }),
  newBusiness: (kind?: BusinessKind, o: OpenOpts = {}) => useUI.setState({ business: { open: true, preset: { kind }, ...o } }),
  editBusiness: (id: Id, o: OpenOpts & { info?: boolean } = {}) => useUI.setState({ business: { open: true, id, ...o } }),
  closeBusiness: () => useUI.setState({ business: { open: false } }),
  openAI: (actionId: AIActionId) => useUI.setState({ ai: { open: true, actionId } }),
  closeAI: () => useUI.setState({ ai: { open: false } }),
};
