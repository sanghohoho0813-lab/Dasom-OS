import type { AppMode, DataSnapshot, Id, Profile, RowByTable, TableName } from '../types';
import type { DemoExperience } from './demoSeed';

/**
 * 데이터 저장소 계약.
 * DEMO(브라우저 격리 저장)와 LIVE(Supabase + RLS)가 같은 계약을 따른다.
 * 업무 화면·계산·AI는 저장소 종류를 알지 못한다.
 */
export interface Repository {
  mode: AppMode;
  /** DEMO 전용: 기본 체험 / 예시 데이터 체험 */
  experience?: DemoExperience;
  load(): Promise<DataSnapshot>;
  /** 같은 id 재전송 시 중복 생성하지 않는다(멱등) */
  insert<T extends TableName>(table: T, row: RowByTable[T]): Promise<RowByTable[T]>;
  /** expectedVersion이 서버 값과 다르면 ConflictError */
  update<T extends TableName>(
    table: T,
    id: Id,
    patch: Partial<RowByTable[T]>,
    expectedVersion: number,
  ): Promise<RowByTable[T]>;
  /** 영구 삭제 (휴지통 비우기 전용) */
  remove(table: TableName, id: Id): Promise<void>;
  saveProfile(profile: Profile): Promise<Profile>;
  /** DEMO 전용: 지금 체험만 처음 상태로(직전 기록은 백업). LIVE에는 없음 */
  reset?(): Promise<string | null | void>;
  /** DEMO 전용: 직전 초기화·가져오기 되돌리기 */
  restoreReset?(token?: string | null): Promise<boolean>;
  /**
   * DEMO 전용: 지금 체험의 기록을 통째로 바꾼다(백업 파일 가져오기). 직전 기록은 초기화와 같은 자리에 백업한다.
   * @returns 되돌리기에 쓸 표(token). 바꾼 것이 없는 처음 상태였으면 null(잃을 기록이 없음)
   */
  replaceAll?(next: DataSnapshot): Promise<string | null>;
}

export class ConflictError extends Error {
  constructor() {
    super('다른 기기에서 먼저 수정된 항목입니다.');
    this.name = 'ConflictError';
  }
}

export class AuthRequiredError extends Error {
  constructor() {
    super('로그인이 필요합니다.');
    this.name = 'AuthRequiredError';
  }
}

export class RepoError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'RepoError';
  }
}

/** 서버가 관리하는 필드 — 클라이언트가 보내지 않는다 */
export const SERVER_FIELDS = ['owner_id', 'version', 'created_at', 'updated_at'] as const;
