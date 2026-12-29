'use client';
/**
 * 사업체 상세 — 이름·상태·다음 핵심 업무를 먼저, 나머지는 탭으로 단계적 노출
 */
import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarPlus,
  Check,
  ExternalLink,
  Link2,
  Mail,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  Trash2,
  UserRound,
} from 'lucide-react';
import { addContact, addMilestone, saveLink, softDelete, stepMilestone, updateContact, type ContactFields } from '@/lib/actions';
import { addDays, formatShortDate } from '@/lib/dates';
import {
  MILESTONE_STATUS_LABEL,
  alive,
  businessProgress,
  changedFields,
  expandEvents,
  firstOfEach,
  groupOpenTasks,
  isOpen,
  nextTaskOf,
  safeUrl,
  STARTBIZ_URL,
  TASK_GROUP_LABEL,
  isCorpNamePending,
} from '@/lib/domain';
import { useSubmitOnce, useToday } from '@/lib/hooks';
import { newId } from '@/lib/factory';
import { draftSpace, useData } from '@/lib/store';
import { ui } from '@/lib/ui';
import type { Business, Contact, Id, Milestone, MilestoneStatus } from '@/lib/types';
import { BizIcon, StatusPill } from '@/components/biz/visual';
import { AxLink } from '@/components/biz/AxLink';
import { showResumeToast } from '@/lib/resume';
import { createEditSession } from '@/components/editors/useEditBase';
import { EventRow, MoreLink, NoteRow, RowList, TaskRow } from '@/components/items';
import { QuickAdd } from '@/components/QuickAdd';
import { Button, Card, cx, EmptyState, IconButton, TextInput } from '@/components/ui/primitives';

type Tab = 'overview' | 'tasks' | 'events' | 'notes';

const KIND_LABEL: Record<Business['kind'], string> = { existing: '기존 사업체', new_corp: '신설법인', other: '기타' };

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex min-h-10 items-center justify-between gap-2">
      <h2 className="text-[1.0625rem] font-bold text-ink">{children}</h2>
      {action}
    </div>
  );
}

/** 빈 섹션은 카드 대신 한 줄 안내로 (빈 카드 반복 방지) */
function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="px-1 pb-1 text-[0.9375rem] leading-relaxed text-ink-3">{children}</p>;
}

function Milestones({ biz, items }: { biz: Business; items: Milestone[] }) {
  const [title, setTitle] = useState('');
  const [submit, saving] = useSubmitOnce();
  const [adding, setAdding] = useState(false);
  const prog = businessProgress(items);
  const sorted = alive(items).sort((a, b) => a.sort_order - b.sort_order);
  const isCorp = biz.kind === 'new_corp';
  return (
    <section aria-label={isCorp ? '설립 진행 단계' : '확인 항목'} data-testid="milestones">
      <SectionTitle
        action={
          !adding && (
            <button type="button" onClick={() => setAdding(true)} className="press inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-[0.9375rem] font-semibold text-soft-fg">
              <Plus size={17} aria-hidden="true" />
              항목 추가
            </button>
          )
        }
      >
        {isCorp ? '설립 진행 단계' : '확인 항목'}
        {prog.total > 0 && (
          <span className="tnum ml-2 text-[0.9375rem] font-semibold text-ink-3">
            {prog.done}/{prog.total}
          </span>
        )}
      </SectionTitle>
      {sorted.length === 0 && !adding ? (
        <EmptyLine>{isCorp ? '진행 단계를 추가해 주세요.' : '필요할 때만 추가하세요. 예: 법인 등기 확인, 세무사 선임'}</EmptyLine>
      ) : (
      <Card className="px-4 sm:px-5">
        <ol className="divide-y divide-line">
          {sorted.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5" data-testid="milestone">
              <button
                type="button"
                onClick={() => void stepMilestone(m)}
                className={cx(
                  'press inline-flex min-h-11 w-[4.75rem] shrink-0 items-center justify-center gap-1 rounded-full text-[0.8125rem] font-bold',
                  m.status === 'done' ? 'bg-success-soft text-success' : m.status === 'doing' ? 'bg-active text-soft-fg' : 'bg-surface-3 text-ink-2',
                )}
                aria-label={`${m.title}: ${MILESTONE_STATUS_LABEL[m.status]} (눌러서 다음 상태로)`}
                data-testid="milestone-status"
              >
                {m.status === 'done' && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                {MILESTONE_STATUS_LABEL[m.status]}
              </button>
              <span className="min-w-0 flex-1">
                <span className={cx('block break-any text-[1rem] font-semibold', m.status === 'done' ? 'text-ink-2' : 'text-ink')}>{m.title}</span>
                {m.done_on && <span className="tnum block text-[0.8125rem] text-ink-3">{m.done_on.replaceAll('-', '.')} 완료 표시</span>}
              </span>
              <IconButton icon={Trash2} size={18} label={`${m.title} 삭제`} onClick={() => void softDelete('milestones', m.id)} className="text-ink-3" />
            </li>
          ))}
        </ol>
        {adding && (
          <form
            className="flex flex-wrap gap-2 py-3 sm:flex-nowrap"
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim()) void submit(title, async (rowId) => !!(await addMilestone(biz.id, title, rowId)), () => setTitle(''));
            }}
          >
            <label htmlFor="ms-title" className="sr-only">
              항목 이름
            </label>
            <TextInput readOnly={saving} id="ms-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="항목 이름" maxLength={60} className="max-sm:basis-full" />
            <Button type="submit" variant="soft" disabled={!title.trim()} className="shrink-0">
              추가
            </Button>
            <Button variant="ghost" onClick={() => setAdding(false)} className="shrink-0 px-3">
              닫기
            </Button>
          </form>
        )}
      </Card>
      )}
      {/* 신설법인은 위 요약 카드에 같은 안내가 있으므로 한 번만 보여 준다 */}
      {!isCorp && sorted.length > 0 && (
        <p className="mt-2 px-1 text-[0.8125rem] text-ink-3">
          단계 표시는 기록용이에요. 여기서 바꿔도 실제 등기·사업자등록이 진행되지는 않아요.
        </p>
      )}
    </section>
  );
}

function Links({ biz }: { biz: Business }) {
  const links = useData((s) => s.links);
  const list = alive(links)
    .filter((l) => l.business_id === biz.id)
    .sort((a, b) => a.sort_order - b.sort_order);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [submit, saving] = useSubmitOnce();
  return (
    <section aria-label="링크" data-testid="links">
      <SectionTitle
        action={
          !open && (
            <button type="button" onClick={() => setOpen(true)} className="press inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-[0.9375rem] font-semibold text-soft-fg">
              <Plus size={17} aria-hidden="true" />
              링크 추가
            </button>
          )
        }
      >
        바로가기 링크
      </SectionTitle>
      {list.length === 0 && !open ? (
        <EmptyLine>자주 여는 사이트를 등록해 두세요.</EmptyLine>
      ) : (
      <Card className="px-4 sm:px-5">
        <ul className="divide-y divide-line">
          {list.map((l) => (
            <li key={l.id} className="flex items-center gap-2">
              <a
                href={safeUrl(l.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="press flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2"
                data-testid="link-item"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
                  <Link2 size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[1rem] font-semibold text-ink">{l.title}</span>
                  <span className="block truncate text-[0.8125rem] text-ink-3">{l.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
                </span>
                <ExternalLink size={17} className="shrink-0 text-ink-3" aria-label="새 창" />
              </a>
              <IconButton icon={Trash2} size={18} label={`${l.title} 링크 삭제`} onClick={() => void softDelete('links', l.id)} className="text-ink-3" />
            </li>
          ))}
        </ul>
        {open && (
          <form
            className="grid gap-2 py-3 sm:grid-cols-[1fr_1.4fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(
                `${title}\n${url}`,
                (rowId) => saveLink(biz.id, { title, url }, undefined, rowId),
                () => {
                  setTitle('');
                  setUrl('');
                  setOpen(false);
                },
              );
            }}
          >
            <TextInput readOnly={saving} aria-label="링크 이름" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="이름" maxLength={60} autoFocus />
            <TextInput readOnly={saving} aria-label="링크 주소" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" maxLength={2000} />
            <div className="flex gap-2">
              <Button type="submit" variant="soft" disabled={!title.trim() || !url.trim()} className="flex-1">
                저장
              </Button>
              <Button variant="ghost" onClick={() => setOpen(false)} className="px-3">
                닫기
              </Button>
            </div>
          </form>
        )}
      </Card>
      )}
    </section>
  );
}

type ContactForm = { [K in keyof ContactFields]: string };
const contactForm = (c?: Contact): ContactForm => ({ name: c?.name ?? '', role: c?.role ?? '', phone: c?.phone ?? '', email: c?.email ?? '', memo: c?.memo ?? '' });

/** 연락처 입력 한 벌. 고칠 때는 연 시점의 값을 기억해 바꾼 칸만 저장한다(다른 편집 시트와 같은 충돌 규칙, D52) */
interface ContactEdit {
  /** 고칠 연락처. 새 연락처면 없다 */
  id?: Id;
  /** 새 연락처의 번호. 저장에 실패해 고쳐 다시 눌러도 하나만 생기게(D59) */
  newRowId: Id;
  /** 보냈지만 저장됐는지 모르는 이름. 그 뒤 다른 사람을 적으면 새 번호를 쓴다(앞사람을 덮지 않게) */
  tried?: string;
  saving?: boolean;
  start: ContactForm;
  form: ContactForm;
  session?: ReturnType<typeof createEditSession<'contacts'>>;
}
const isDirty = (e: ContactEdit) => Object.keys(changedFields(e.start, e.form)).length > 0;
/** 쓰는 중인 연락처(사업체마다 하나). 탭이나 화면을 옮겼다가 돌아와도 저장 중인 것까지 그대로 있게 한다(이 창에서만) */
const useContactEdits = create<Record<string, ContactEdit | undefined>>(() => ({}));

function Contacts({ biz }: { biz: Business }) {
  const router = useRouter();
  const contacts = useData((s) => s.contacts);
  const list = alive(contacts).filter((c) => c.business_id === biz.id);
  const place = `${draftSpace()}:${biz.id}`;
  const edit = useContactEdits((s) => s[place]);
  const saving = !!edit?.saving;
  const now = () => useContactEdits.getState()[place];
  const put = (next?: ContactEdit) => useContactEdits.setState({ [place]: next });
  /** 바꿔 열거나 닫을 때, 쓰던 것이 있으면 `이어 쓰기`로 되돌릴 수 있게 한다 */
  const swap = (next?: ContactEdit) => {
    const cur = now();
    if (cur?.saving) return; // 저장하는 중에는 그대로 둔다(곧 닫힌다)
    put(next);
    if (cur && isDirty(cur)) offer(cur);
  };
  const offer = (kept: ContactEdit) =>
    showResumeToast('저장하지 않고 닫았어요', 8000, () => {
      if (now()?.saving) return offer(kept); // 다른 연락처를 저장하는 중: 끝난 뒤 다시 누를 수 있게
      swap(kept);
      // 그사이 다른 탭·화면으로 옮겼으면 연락처가 있는 곳으로 돌아간다
      const path = `/businesses/${biz.id}`;
      if (location.pathname !== path || !document.getElementById('contacts')) router.push(`${path}#contacts`);
    });
  const open = (c?: Contact) => {
    if (c && edit?.id === c.id) return; // 고치고 있는 것을 다시 눌러도 쓰던 글을 지우지 않는다
    swap({ id: c?.id, newRowId: newId(), start: contactForm(c), form: contactForm(c), session: c && createEditSession('contacts', c) });
  };
  const save = async (e: ContactEdit) => {
    if (e.saving) return;
    const { id, form, session } = e;
    const name = form.name.trim();
    const sent: ContactEdit = { ...e, newRowId: e.tried && e.tried !== name ? newId() : e.newRowId, tried: name, saving: true };
    put(sent);
    const ok = id && session ? await session.submit(form, (patch, editor) => updateContact(id, patch, editor)) : await addContact(biz.id, form, sent.newRowId);
    put(ok ? undefined : { ...sent, saving: false });
  };
  const set = (k: keyof ContactForm) => (e: React.ChangeEvent<HTMLInputElement>) => {
    if (edit && !saving) put({ ...edit, form: { ...edit.form, [k]: e.target.value } });
  };
  // 답을 못 받았지만 실은 저장된 새 연락처: 목록에 그대로 보이면 입력칸을 닫는다
  const landed = edit && !edit.id && !saving ? list.find((c) => c.id === edit.newRowId) : undefined;
  const done = !!landed && Object.keys(changedFields(contactForm(landed), edit!.form)).length === 0;
  useEffect(() => {
    if (done) useContactEdits.setState({ [place]: undefined });
  }, [done, place]);
  // 아무것도 적지 않은 입력칸은 화면을 떠날 때 닫는다
  useEffect(
    () => () => {
      const e = useContactEdits.getState()[place];
      if (e && !e.saving && !isDirty(e)) useContactEdits.setState({ [place]: undefined });
    },
    [place],
  );
  return (
    <section id="contacts" aria-label="연락처" className="scroll-mt-28" data-testid="contacts">
      <SectionTitle
        action={
          !edit && (
            <button type="button" onClick={() => open()} className="press inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-[0.9375rem] font-semibold text-soft-fg">
              <Plus size={17} aria-hidden="true" />
              연락처 추가
            </button>
          )
        }
      >
        연락처
      </SectionTitle>
      {list.length === 0 && !edit ? (
        <EmptyLine>세무사·담당자 등 자주 연락하는 분을 등록하세요.</EmptyLine>
      ) : (
      <Card className="px-4 sm:px-5">
        <ul className="divide-y divide-line">
          {list.map((c) => (
            <li key={c.id} className="flex items-center gap-2 py-2.5">
              <button type="button" onClick={() => open(c)} className="press flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-2">
                  <UserRound size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[1rem] font-semibold text-ink">{c.name}</span>
                  {/* 번호는 눌러 걸지 않고 보고 적거나 불러 줄 때도 있어 글자로 보인다 */}
                  {(c.role || c.phone) && (
                    <span className="flex flex-wrap gap-x-2 text-[0.875rem] text-ink-2">
                      {c.role && <span className="break-any">{c.role}</span>}
                      {c.phone && <span className="tnum whitespace-nowrap">{c.phone}</span>}
                    </span>
                  )}
                  {c.memo && <span className="block truncate text-[0.8125rem] text-ink-3">{c.memo}</span>}
                </span>
              </button>
              {c.phone && dialable(c.phone) && (
                <a href={`tel:${dialable(c.phone)}`} aria-label={`${c.name}에게 전화`} className="press grid h-11 w-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2">
                  <Phone size={19} aria-hidden="true" />
                </a>
              )}
              {c.email && (
                <a href={`mailto:${c.email}`} aria-label={`${c.name}에게 메일`} className="press grid h-11 w-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2">
                  <Mail size={19} aria-hidden="true" />
                </a>
              )}
            </li>
          ))}
        </ul>
        {edit && (
          <form
            className="grid gap-2 py-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save(edit);
            }}
          >
            <TextInput readOnly={saving} aria-label="이름" autoFocus={!isDirty(edit)} value={edit.form.name} onChange={set('name')} placeholder="이름" maxLength={60} />
            <TextInput readOnly={saving} aria-label="역할" value={edit.form.role} onChange={set('role')} placeholder="역할 (예: 담당 세무사)" maxLength={60} />
            <TextInput readOnly={saving} aria-label="전화" type="tel" inputMode="tel" value={edit.form.phone} onChange={set('phone')} placeholder="전화번호" maxLength={40} />
            <TextInput readOnly={saving} aria-label="이메일" type="email" inputMode="email" value={edit.form.email} onChange={set('email')} placeholder="이메일" maxLength={200} />
            <TextInput readOnly={saving} aria-label="메모" className="sm:col-span-2" value={edit.form.memo} onChange={set('memo')} placeholder="메모 (선택)" maxLength={2000} />
            <div className="flex gap-2 sm:col-span-2">
              {edit.id && (
                <Button
                  variant="danger"
                  icon={Trash2}
                  aria-label="연락처 삭제"
                  disabled={saving}
                  className="px-4"
                  onClick={async () => {
                    // 지우는 사이 다른 연락처를 열어 쓰고 있으면 그것은 그대로 둔다
                    if ((await softDelete('contacts', edit.id!)) && now()?.id === edit.id) put(undefined);
                  }}
                />
              )}
              <Button type="submit" variant="soft" disabled={!edit.form.name.trim()} className="flex-1">
                저장
              </Button>
              <Button variant="ghost" onClick={() => swap()} className="px-4">
                닫기
              </Button>
            </div>
          </form>
        )}
      </Card>
      )}
    </section>
  );
}

/** 걸 번호: 적힌 것 중 첫 번째 번호만. 내선·두 번째 번호까지 이어 붙이면 엉뚱한 곳으로 걸린다 */
const dialable = (phone: string) => (phone.match(/\+?\d[\d\s().-]*/)?.[0] ?? '').replace(/[^0-9+]/g, '');

const INFO_LABEL: [keyof Business['info'], string][] = [
  ['reg_no', '사업자등록번호'],
  ['corp_no', '법인등록번호'],
  ['founded_on', '설립일'],
  ['ceo', '대표자'],
  ['tax_accountant', '담당 세무사'],
  ['address', '주소'],
  ['memo', '메모'],
];

function BasicInfo({ biz }: { biz: Business }) {
  const rows = INFO_LABEL.filter(([k]) => biz.info?.[k]);
  return (
    <section aria-label="기본 정보" data-testid="basic-info">
      <SectionTitle
        action={
          <button type="button" onClick={() => ui.editBusiness(biz.id, { info: true })} className="press inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-[0.9375rem] font-semibold text-soft-fg">
            <Pencil size={16} aria-hidden="true" />
            수정
          </button>
        }
      >
        기본 정보
      </SectionTitle>
      {rows.length === 0 ? (
        <EmptyLine>입력된 정보가 없어요. 서류로 확인된 정보만 입력해 주세요.</EmptyLine>
      ) : (
      <Card className="px-4 sm:px-5">
          <dl className="divide-y divide-line">
            {rows.map(([k, label]) => (
              <div key={k} className="flex gap-3 py-3">
                <dt className="w-28 shrink-0 text-[0.9375rem] text-ink-3">{label}</dt>
                <dd className="min-w-0 flex-1 whitespace-pre-wrap break-any text-[0.9375rem] font-medium text-ink">{biz.info[k]}</dd>
              </div>
            ))}
          </dl>
      </Card>
      )}
    </section>
  );
}

/** 신설법인 요약: 4단계 중 지금 단계 + 법인설립 바로가기 (모두 사용자가 표시한 값 기준) */
function NewCorpSummary({ biz, items }: { biz: Business; items: Milestone[] }) {
  const links = useData((s) => s.links);
  const prog = businessProgress(items);
  const steps = alive(items).sort((a, b) => a.sort_order - b.sort_order);
  // 사용자가 추가한 다른 공식 링크가 아니라, 실제 법인설립시스템 주소일 때만 그 링크를 쓴다
  const isStartbiz = (url: string) => {
    const u = safeUrl(url);
    if (!u) return false;
    const host = new URL(u).hostname;
    return host === 'startbiz.go.kr' || host.endsWith('.startbiz.go.kr');
  };
  const startbiz = alive(links).find((l) => l.business_id === biz.id && isStartbiz(l.url)) ?? null;
  const href = safeUrl(startbiz?.url) ?? STARTBIZ_URL;
  return (
    <section aria-label="설립 진행 요약" className="mt-5 rounded-[20px] bg-surface p-4 shadow-1 sm:p-5" data-testid="newcorp-summary">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[0.9375rem] font-medium text-ink-3">설립 진행</p>
        <p className="tnum text-[0.9375rem] font-semibold text-ink-2" data-testid="newcorp-progress">
          {prog.done}/{prog.total} 단계
        </p>
      </div>
      <p className="mt-1 text-[1.25rem] font-bold tracking-[-0.01em] text-ink" data-testid="newcorp-current">
        {prog.total === 0 ? '진행 단계를 추가해 주세요' : prog.current ? `지금: ${prog.current.title}` : '설립 단계를 모두 마쳤어요'}
      </p>
      {steps.length > 0 && (
        <ol className="mt-3 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="단계">
          {steps.map((m) => (
            <li key={m.id} className="min-w-0">
              <span
                className={cx(
                  'block h-1.5 rounded-full',
                  m.status === 'done' ? 'bg-primary' : m.id === prog.current?.id ? 'bg-secondary' : 'bg-surface-3',
                )}
                aria-hidden="true"
              />
              <span className={cx('relative mt-1.5 block truncate text-[0.8125rem]', m.id === prog.current?.id ? 'font-bold text-ink' : 'text-ink-3')}>
                {m.title}
                <span className="sr-only"> {MILESTONE_STATUS_LABEL[m.status]}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="press mt-4 flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-surface-2 px-4 text-[0.9375rem] font-semibold text-ink hover:bg-surface-3"
        data-testid="startbiz-link"
      >
        온라인 법인설립시스템 열기
        <ArrowUpRight size={17} aria-hidden="true" />
      </a>
      <p className="mt-2 text-[0.8125rem] text-ink-3">단계 표시는 기록용이에요. 앱에서 바꿔도 실제 등기·사업자등록이 진행되지는 않아요.</p>
    </section>
  );
}

function DetailInner() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const today = useToday();
  const businesses = useData((s) => s.businesses);
  const milestones = useData((s) => s.milestones);
  const tasks = useData((s) => s.tasks);
  const events = useData((s) => s.events);
  const notes = useData((s) => s.notes);
  // 예시 데이터 체험에서는 진행 단계가 실제처럼 보이지 않게 한 줄로 알린다(4차)
  const sample = useData((s) => s.mode === 'demo' && s.experience === 'sample');
  const biz = businesses.find((b) => b.id === id && !b.deleted_at);

  const tabParam = sp.get('tab');
  const tab: Tab = tabParam === 'tasks' || tabParam === 'events' || tabParam === 'notes' ? tabParam : 'overview';
  const setTab = (t: Tab) => router.replace(t === 'overview' ? pathname : `${pathname}?tab=${t}`, { scroll: false });

  const data = useMemo(() => {
    if (!biz) return null;
    const own = alive(tasks).filter((t) => t.business_id === biz.id);
    const open = own.filter(isOpen);
    const done = own.length - open.length;
    const upcoming = firstOfEach(
      expandEvents(
        events.filter((e) => e.business_id === biz.id),
        today,
        addDays(today, 90),
      ),
    );
    const bizNotes = alive(notes)
      .filter((n) => n.business_id === biz.id)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));
    return { open, done, upcoming, bizNotes, next: nextTaskOf(tasks, biz.id, today), ms: milestones.filter((m) => m.business_id === biz.id) };
  }, [biz, tasks, events, notes, milestones, today]);

  if (!biz || !data) {
    return (
      <EmptyState
        icon={NotebookPen}
        title="사업체를 찾을 수 없어요"
        description="삭제되었거나 주소가 잘못되었어요. 휴지통에서 복구할 수 있어요."
        action={
          <Link href="/businesses" className="press inline-flex min-h-12 items-center rounded-2xl bg-primary px-5 font-semibold text-primary-fg">
            사업체 목록으로
          </Link>
        }
      />
    );
  }

  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: 'overview', label: '개요' },
    { value: 'tasks', label: '업무', count: data.open.length },
    { value: 'events', label: '일정', count: data.upcoming.length },
    { value: 'notes', label: '메모', count: data.bizNotes.length },
  ];

  return (
    <div data-testid="business-detail">
      <Link href="/businesses" className="press -ml-1 mb-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-1 text-[0.9375rem] font-medium text-ink-2 lg:hidden">
        <ArrowLeft size={18} aria-hidden="true" />
        사업체
      </Link>

      <header className="flex items-start gap-3.5">
        <BizIcon biz={biz} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="break-any text-[1.5rem] font-bold leading-tight text-ink lg:text-[1.75rem]" data-testid="biz-title">
            {biz.name}
          </h1>
          {isCorpNamePending(biz) && (
            <p className="mt-0.5 text-[0.9375rem] text-ink-3" data-testid="corp-name-pending">
              법인명 미정
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[0.875rem] text-ink-3">
            <StatusPill status={biz.status} />
            <span>{KIND_LABEL[biz.kind]}</span>
          </div>
          {sample && (
            <p className="mt-1.5 text-[0.875rem] font-semibold text-warning" data-testid="biz-sample-note">
              예시 데이터 · 실제 진행 현황이 아니에요
            </p>
          )}
        </div>
        <IconButton icon={Pencil} label="사업체 정보 수정" onClick={() => ui.editBusiness(biz.id)} data-testid="biz-edit" />
      </header>

      {biz.kind === 'new_corp' && <NewCorpSummary biz={biz} items={data.ms} />}

      <AxLink biz={biz} variant="block" testId="ax-link" className="mt-4" />

      <section aria-label="다음 할 일" className="mt-6">
        <h2 className="mb-2 px-1 text-[1.0625rem] font-bold text-ink">다음 할 일</h2>
        <Card className="overflow-hidden">
          {data.next ? (
            <RowList>
              <li>
                <TaskRow task={data.next} showBiz={false} />
              </li>
            </RowList>
          ) : (
            <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <p className="text-[1rem] text-ink-3">열린 업무가 없어요</p>
              <Button size="sm" variant="soft" icon={Plus} onClick={() => ui.newTask({ business_id: biz.id })} data-testid="biz-next-add">
                업무 추가
              </Button>
            </div>
          )}
        </Card>
      </section>

      <div role="tablist" aria-label="사업체 정보" className="no-scrollbar -mx-4 mt-6 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {tabs.map((t) => {
          const on = tab === t.value;
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t.value)}
              data-testid={`biz-tab-${t.value}`}
              className={cx(
                'press relative min-h-12 shrink-0 px-4 text-[1rem]',
                on ? 'font-bold text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-full after:bg-primary' : 'font-medium text-ink-3',
              )}
            >
              {t.label}
              {t.count !== undefined && t.count > 0 && <span className="tnum ml-1 text-[0.875rem] text-ink-3">{t.count}</span>}
            </button>
          );
        })}
      </div>

      <div className="mt-5 space-y-6" role="tabpanel">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-6">
              <Milestones biz={biz} items={data.ms} />
              <BasicInfo biz={biz} />
            </div>
            <div className="space-y-6">
              <Links biz={biz} />
              <Contacts biz={biz} />
            </div>
          </div>
        )}

        {tab === 'tasks' && (
          <>
            <QuickAdd preset={{ business_id: biz.id }} testId="biz-quick-add" />
            {data.open.length === 0 ? (
              <Card className="px-4">
                <EmptyState compact icon={NotebookPen} title="열린 업무가 없어요" />
              </Card>
            ) : (
              groupOpenTasks(data.open, today).map((g) => (
                <section key={g.key} aria-label={TASK_GROUP_LABEL[g.key]}>
                  <h3 className={cx('mb-2 px-1 text-[0.9375rem] font-bold', g.key === 'overdue' ? 'text-danger' : 'text-ink-2')}>{TASK_GROUP_LABEL[g.key]}</h3>
                  <Card className="overflow-hidden">
                    <RowList>
                      {g.tasks.map((t) => (
                        <li key={t.id}>
                          <TaskRow task={t} showBiz={false} />
                        </li>
                      ))}
                    </RowList>
                  </Card>
                </section>
              ))
            )}
            {data.done > 0 && <MoreLink onClick={() => router.push(`/tasks?biz=${biz.id}&status=done`)}>완료한 업무 {data.done}건 보기</MoreLink>}
          </>
        )}

        {tab === 'events' && (
          <>
            <div className="flex justify-end">
              <Button size="sm" variant="soft" icon={CalendarPlus} onClick={() => ui.newEvent({ business_id: biz.id })}>
                일정 추가
              </Button>
            </div>
            <Card className="overflow-hidden">
              {data.upcoming.length === 0 ? (
                <EmptyState compact icon={CalendarPlus} title="앞으로 90일 안의 일정이 없어요" />
              ) : (
                <RowList>
                  {data.upcoming.map((o) => (
                    <li key={`${o.event.id}:${o.date}`}>
                      <EventRow ev={o.event} date={o.date} showDate showBiz={false} />
                    </li>
                  ))}
                </RowList>
              )}
            </Card>
            {data.upcoming.length > 0 && <p className="px-1 text-[0.8125rem] text-ink-3">오늘부터 {formatShortDate(addDays(today, 90), today)}까지 · 반복 일정은 다음 날짜만</p>}
          </>
        )}

        {tab === 'notes' && (
          <>
            <div className="flex justify-end">
              <Button size="sm" variant="soft" icon={Plus} onClick={() => ui.newNote({ business_id: biz.id })}>
                메모 추가
              </Button>
            </div>
            {data.bizNotes.length === 0 ? (
              <Card className="px-4">
                <EmptyState compact icon={NotebookPen} title="메모가 없어요" />
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {data.bizNotes.map((n) => (
                  <NoteRow key={n.id} note={n} showBiz={false} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function BusinessDetailPage() {
  return (
    <Suspense fallback={null}>
      <DetailInner />
    </Suspense>
  );
}
