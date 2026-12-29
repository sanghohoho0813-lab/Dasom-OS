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
  /**
   * 같은 id를 다시 보내도 두 번 만들지 않는다. 이미 있는 것이 '이 화면이 보낸 그대로'면 달라진 칸만 맞추고,
   * 다른 창·기기가 만들었거나 고친 것이면 덮어쓰지 않고 TakenError를 낸다(어떻게 할지는 store가 정한다).
   */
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
  /** changed: 이번에 바꾼 칸(서버에는 이것만 보낸다) */
  saveProfile(profile: Profile, changed: Partial<Profile>): Promise<Profile>;
  /** DEMO 전용: 저장된 기록을 읽지 못해 새로 시작했으면 한 번만 true(원본은 따로 보관) */
  takeUnreadable?(): boolean;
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
  /** now: 서버(저장소)에 지금 있는 내용. 어느 칸이 바뀌었는지 견주는 데 쓴다. 영구 삭제되어 없으면 null */
  constructor(readonly now: RowByTable[TableName] | null = null) {
    super('다른 기기에서 먼저 수정된 항목입니다.');
    this.name = 'ConflictError';
  }
}

/** 같은 번호의 항목이 이미 있고, 이 화면이 보낸 그대로가 아니다. mine: 이 화면도 그 번호로 보낸 적이 있음 */
export class TakenError extends Error {
  constructor(
    readonly existing: RowByTable[TableName],
    readonly mine: boolean,
  ) {
    super('이미 있는 항목입니다.');
    this.name = 'TakenError';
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

/**
 * 서버에 닿지 못했거나 응답을 받지 못함(끊김·시간 초과·서버 일시 오류).
 * 로그인 만료나 권한 문제가 아니므로 로그인 화면으로 보내지 않는다(7차, D59).
 */
export class NetworkError extends RepoError {
  constructor(message = '인터넷 연결이 불안정해요. 잠시 뒤 다시 시도해 주세요.', cause?: unknown) {
    super(message, cause);
    this.name = 'NetworkError';
  }
}

/** 서버가 관리하는 필드 — 클라이언트가 보내지 않는다 */
export const SERVER_FIELDS = ['owner_id', 'version', 'created_at', 'updated_at'] as const;
