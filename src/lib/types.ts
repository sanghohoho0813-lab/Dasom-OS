/**
 * DASOM OS 도메인 타입 (DB 컬럼과 1:1, snake_case 유지)
 * 날짜(date)는 'YYYY-MM-DD' (한국 시간 기준 달력 날짜), 시각(timestamp)은 ISO 문자열.
 */

export type ISODate = string; // 'YYYY-MM-DD'
export type ISODateTime = string; // ISO 8601
export type Id = string;

export interface BaseRow {
  id: Id;
  owner_id?: Id | null;
  version: number;
  created_at: ISODateTime;
  updated_at: ISODateTime;
  deleted_at: ISODateTime | null;
}

/** 개인·공통 분류 (사업체가 없는 업무/일정/메모) */
export type PersonalScope = 'personal' | 'common';

export type BusinessStatus = 'operating' | 'preparing' | 'inactive';
export type BusinessKind = 'existing' | 'new_corp' | 'other';

export interface BusinessInfo {
  reg_no?: string; // 사업자등록번호 (사용자 입력)
  corp_no?: string; // 법인등록번호 (사용자 입력)
  founded_on?: string; // 설립일 (사용자 입력)
  ceo?: string; // 대표자 (사용자 입력)
  address?: string;
  tax_accountant?: string; // 세무사 (사용자 입력)
  memo?: string;
}

export interface Business extends BaseRow {
  name: string;
  short_name: string | null;
  icon: BusinessIconKey;
  color: BusinessColor;
  status: BusinessStatus;
  kind: BusinessKind;
  sort_order: number;
  external_ax_url: string | null;
  info: BusinessInfo;
  /** 향후 직원 공개 업무 분리를 위한 필드. 초기엔 항상 private */
  visibility: 'private' | 'shared';
}

export type MilestoneStatus = 'todo' | 'doing' | 'done';

export interface Milestone extends BaseRow {
  business_id: Id;
  title: string;
  status: MilestoneStatus;
  sort_order: number;
  note: string | null;
  done_on: ISODate | null;
}

export interface Contact extends BaseRow {
  business_id: Id;
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
  memo: string | null;
}

export interface BizLink extends BaseRow {
  business_id: Id;
  title: string;
  url: string;
  kind: 'ax' | 'official' | 'other';
  sort_order: number;
}

export type TaskStatus = 'todo' | 'doing' | 'waiting' | 'done';
export type Priority = 'high' | 'normal' | 'low';

export interface Recurrence {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number; // 1 이상
  /** weekly일 때 요일(0=일 ~ 6=토). 비어 있으면 기준일의 요일 */
  weekdays?: number[];
  /** monthly/yearly 기준 일자(1~31). 31일 → 2월 28일 → 3월 31일처럼 짧은 달 뒤에도 원래 일자로 돌아가기 위함 */
  day?: number;
}

export interface Task extends BaseRow {
  business_id: Id | null;
  scope: PersonalScope | null; // business_id가 null일 때만 의미
  title: string;
  memo: string | null;
  status: TaskStatus;
  priority: Priority;
  due_on: ISODate | null;
  due_time: string | null; // 'HH:mm'
  recurrence: Recurrence | null;
  // 회신 대기 (모두 선택)
  waiting_on: string | null; // 회신 대상
  requested_on: ISODate | null; // 요청일
  expected_reply_on: ISODate | null; // 회신 예정일
  next_check_on: ISODate | null; // 다음 확인 예정일
  waiting_since: ISODateTime | null; // 회신 대기로 바뀐 시각 (자동)
  completed_at: ISODateTime | null;
  /** 반복 업무 완료 시 자동 생성된 다음 회차 */
  spawned_task_id: Id | null;
  source_note_id: Id | null;
  visibility: 'private' | 'shared';
}

export interface CalEvent extends BaseRow {
  business_id: Id | null;
  scope: PersonalScope | null;
  title: string;
  date: ISODate;
  all_day: boolean;
  start_time: string | null; // 'HH:mm'
  end_time: string | null;
  location: string | null;
  memo: string | null;
  recurrence: Recurrence | null;
  /** 시작 n분 전 앱 내 알림. null = 알림 없음 */
  reminder_minutes: number | null;
  visibility: 'private' | 'shared';
}

export interface Note extends BaseRow {
  business_id: Id | null;
  scope: PersonalScope | null;
  body: string;
  pinned: boolean;
  converted_task_id: Id | null;
  visibility: 'private' | 'shared';
}

export interface Profile {
  user_id: Id | null;
  display_name: string;
  preferences: Partial<SyncedPrefs>;
  version: number;
  updated_at: ISODateTime | null;
}

/** 서버(LIVE)와 동기화되는 화면 설정. 기기 보기(deviceView)는 기기별로 로컬에만 저장 */
export interface SyncedPrefs {
  theme: string;
  font: FontScale;
  density: ViewDensity;
  motion: MotionPref;
}

export type FontScale = 'sm' | 'md' | 'lg';
export type ViewDensity = 'standard' | 'simple';
export type MotionPref = 'system' | 'on' | 'reduce';
export type DeviceView = 'auto' | 'pc' | 'mobile' | 'dual';

export type TableName = 'businesses' | 'milestones' | 'contacts' | 'links' | 'tasks' | 'events' | 'notes';

export interface RowByTable {
  businesses: Business;
  milestones: Milestone;
  contacts: Contact;
  links: BizLink;
  tasks: Task;
  events: CalEvent;
  notes: Note;
}

export interface DataSnapshot {
  profile: Profile;
  businesses: Business[];
  milestones: Milestone[];
  contacts: Contact[];
  links: BizLink[];
  tasks: Task[];
  events: CalEvent[];
  notes: Note[];
}

export type AppMode = 'demo' | 'live';

export const BUSINESS_ICON_KEYS = [
  'building',
  'hardhat',
  'place',
  'cpu',
  'droplet',
  'layers',
  'grid',
  'box',
  'flask',
  'leaf',
  'store',
  'briefcase',
  'factory',
  'home',
  'hotel',
  'package',
  'palette',
  'shirt',
  'truck',
  'wrench',
  'coffee',
  'heart',
] as const;
export type BusinessIconKey = (typeof BUSINESS_ICON_KEYS)[number];

export const BUSINESS_COLORS = ['violet', 'indigo', 'blue', 'teal', 'green', 'amber', 'orange', 'rose', 'slate'] as const;
export type BusinessColor = (typeof BUSINESS_COLORS)[number];
