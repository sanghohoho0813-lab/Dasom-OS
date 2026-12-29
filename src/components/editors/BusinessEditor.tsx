'use client';
/**
 * 사업체 등록·수정
 * - 이름·아이콘·색·상태·순서·기존 AX 링크는 사용자가 직접 정한다 (하드코딩 없음)
 * - 등록번호·설립일·대표자·세무사 등은 '확인된 정보만' 사용자가 입력 (앱이 만들지 않음)
 * - 비밀번호·인증서 정보 등 민감한 인증정보는 저장하지 않는다
 */
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ChevronDown, ShieldAlert, Trash2 } from 'lucide-react';
import { addBusiness, softDelete, updateBusiness } from '@/lib/actions';
import { STARTBIZ_URL } from '@/lib/domain';
import { useSlow } from '@/lib/hooks';
import { useData } from '@/lib/store';
import { ui, useUI } from '@/lib/ui';
import { BUSINESS_COLORS, BUSINESS_ICON_KEYS, type Business, type BusinessInfo, type BusinessKind, type BusinessStatus } from '@/lib/types';
import { BIZ_COLORS, BIZ_ICONS, BIZ_ICON_LABEL } from '../biz/visual';
import { Overlay } from '../ui/Overlay';
import { Button, cx, TextArea, TextInput } from '../ui/primitives';
import { ChoiceRow, Label, MAX_DATE, SaveLock, SHEET_FOOTER } from './controls';
import { DraftNotice, useDraft } from './useDraft';
import { useEditBase } from './useEditBase';

const KIND_OPTIONS: { value: BusinessKind; label: string }[] = [
  { value: 'existing', label: '기존 사업체' },
  { value: 'new_corp', label: '신설법인' },
  { value: 'other', label: '기타' },
];
const STATUS_OPTIONS: { value: BusinessStatus; label: string }[] = [
  { value: 'operating', label: '운영 중' },
  { value: 'preparing', label: '설립 준비' },
  { value: 'inactive', label: '보관' },
];

const INFO_FIELDS: { key: keyof BusinessInfo; label: string; placeholder?: string; type?: string }[] = [
  { key: 'reg_no', label: '사업자등록번호', placeholder: '확인된 번호만 입력' },
  { key: 'corp_no', label: '법인등록번호', placeholder: '확인된 번호만 입력' },
  { key: 'founded_on', label: '설립일(개업일)', type: 'date' },
  { key: 'ceo', label: '대표자' },
  { key: 'tax_accountant', label: '담당 세무사' },
  { key: 'address', label: '주소' },
];

function BusinessForm({
  biz,
  kindPreset,
  resume,
  onDone,
  onDeleted,
}: {
  biz?: Business;
  kindPreset?: BusinessKind;
  resume?: string;
  onDone: (id?: string) => void;
  onDeleted: () => void;
}) {
  const editing = !!biz;
  const [name, setName] = useState(biz?.name ?? '');
  const [shortName, setShortName] = useState(biz?.short_name ?? '');
  const [kind, setKind] = useState<BusinessKind>(biz?.kind ?? kindPreset ?? 'existing');
  const [status, setStatus] = useState<BusinessStatus>(biz?.status ?? (kindPreset === 'new_corp' ? 'preparing' : 'operating'));
  const [icon, setIcon] = useState(biz?.icon ?? 'building');
  const [color, setColor] = useState(biz?.color ?? 'violet');
  const [axUrl, setAxUrl] = useState(biz?.external_ax_url ?? '');
  const [info, setInfo] = useState<BusinessInfo>(biz?.info ?? {});
  const [showInfo, setShowInfo] = useState(() => !!biz && Object.values(biz.info ?? {}).some(Boolean));
  const [saving, setSaving] = useState(false);
  const statusTouched = useRef(editing);
  const slow = useSlow(saving);
  const edit = useEditBase('businesses', biz);
  const form = useMemo(
    () => ({ name, short_name: shortName, kind, status, icon, color, external_ax_url: axUrl, info: info as Record<string, unknown> }),
    [name, shortName, kind, status, icon, color, axUrl, info],
  );
  const draft = useDraft({
    kind: 'businesses',
    id: biz?.id,
    form,
    textKeys: ['name', 'short_name', 'external_ax_url', 'info'],
    apply: (p) => {
      if (p.name !== undefined) setName(p.name);
      if (p.short_name !== undefined) setShortName(p.short_name);
      if (p.kind) setKind(p.kind);
      if (p.status) {
        statusTouched.current = true;
        setStatus(p.status);
      }
      if (p.icon) setIcon(p.icon);
      if (p.color) setColor(p.color);
      if (p.external_ax_url !== undefined) setAxUrl(p.external_ax_url);
      if (p.info) {
        setInfo(p.info as BusinessInfo);
        if (Object.values(p.info).some(Boolean)) setShowInfo(true);
      }
    },
    startFrom: edit.startFrom,
    resume,
    reopen: (uid) => (biz ? ui.editBusiness(biz.id, { resume: uid }) : ui.newBusiness(kindPreset, { resume: uid })),
  });

  const save = async () => {
    if (saving || !name.trim()) return;
    setSaving(true);
    const cleanInfo: BusinessInfo = {};
    for (const [k, v] of Object.entries(info)) {
      const s = String(v ?? '').trim().slice(0, k === 'memo' ? 2000 : 120);
      if (s) cleanInfo[k as keyof BusinessInfo] = s;
    }
    let id = biz?.id;
    const payload = { name, short_name: shortName.trim() || null, kind, status, icon, color, external_ax_url: axUrl.trim() || null, info: cleanInfo };
    const ok = await draft.save(async () =>
      editing
        ? edit.submit(payload, (patch, editor) => updateBusiness(biz!.id, patch, editor))
        : !!(id = (await addBusiness({ ...payload, id: draft.rowId() }))?.id),
    );
    setSaving(false);
    if (ok && draft.isOpen()) onDone(editing ? undefined : id);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-5"
      data-testid="business-form"
    >
      <SaveLock saving={saving} className="space-y-5">
      <DraftNotice draft={draft} editing={editing} />
      <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
        <div>
          <Label htmlFor="biz-name">사업체 이름</Label>
          <TextInput
            id="biz-name"
            data-autofocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: OO 신설법인(가칭)"
            maxLength={60}
            autoComplete="off"
            data-testid="biz-name"
          />
        </div>
        <div>
          <Label htmlFor="biz-short">짧은 이름 (선택)</Label>
          <TextInput id="biz-short" value={shortName} onChange={(e) => setShortName(e.target.value)} placeholder="목록 표시용" maxLength={20} />
        </div>
      </div>

      <ChoiceRow
        label="유형"
        value={kind}
        options={KIND_OPTIONS}
        testId="biz-kind"
        onChange={(v) => {
          setKind(v);
          if (!statusTouched.current) setStatus(v === 'new_corp' ? 'preparing' : 'operating');
        }}
      />
      {!editing && kind === 'new_corp' && (
        <p className="-mt-3 text-[0.875rem] text-ink-3">
          설립 준비 · 법인 등기 · 사업자등록 · 운영 준비 4단계와 온라인 법인설립시스템 링크가 함께 만들어져요. 상세 업무는 직접 추가해 주세요.
        </p>
      )}
      <ChoiceRow
        label="상태"
        value={status}
        options={STATUS_OPTIONS}
        testId="biz-status"
        onChange={(v) => {
          statusTouched.current = true;
          setStatus(v);
        }}
      />

      <div>
        <Label>아이콘</Label>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-9" role="radiogroup" aria-label="아이콘">
          {BUSINESS_ICON_KEYS.map((k) => {
            const I = BIZ_ICONS[k];
            const on = icon === k;
            const c = BIZ_COLORS[color] ?? BIZ_COLORS.violet;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`아이콘: ${BIZ_ICON_LABEL[k]}`}
                title={BIZ_ICON_LABEL[k]}
                onClick={() => setIcon(k)}
                className={cx('press grid h-12 place-items-center rounded-2xl', on ? 'ring-2 ring-primary' : 'ring-1 ring-line hover:bg-surface-2')}
                style={on ? { background: c.bg, color: c.fg } : undefined}
              >
                <I size={21} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <Label>색</Label>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="색">
          {BUSINESS_COLORS.map((k) => {
            const c = BIZ_COLORS[k];
            const on = color === k;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={c.name}
                title={c.name}
                onClick={() => setColor(k)}
                className={cx('press grid h-11 w-11 place-items-center rounded-full', on && 'ring-2 ring-offset-2 ring-[var(--t-primary)]')}
                style={{ background: c.bg }}
              >
                <span className="h-5 w-5 rounded-full" style={{ background: c.fg }} />
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <Label htmlFor="biz-ax">기존 AX 시스템 주소 (선택)</Label>
        <TextInput
          id="biz-ax"
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={axUrl}
          onChange={(e) => setAxUrl(e.target.value)}
          placeholder="https://"
          maxLength={2000}
          data-testid="biz-ax"
        />
        <p className="mt-1.5 text-[0.875rem] text-ink-3">바로가기 링크만 저장해요. 그 시스템의 데이터는 가져오거나 연결하지 않아요.</p>
      </div>

      {!showInfo ? (
        <button
          type="button"
          onClick={() => setShowInfo(true)}
          className="press inline-flex min-h-11 items-center gap-1 rounded-xl px-1 text-[0.9375rem] font-semibold text-soft-fg"
        >
          기본 정보 입력 (선택)
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      ) : (
        <fieldset className="space-y-4 rounded-2xl border border-line p-4">
          <legend className="sr-only">기본 정보</legend>
          <p className="flex items-start gap-2 text-[0.875rem] text-ink-2">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
            서류로 확인된 정보만 입력하세요. 계좌·인증서 비밀번호 같은 인증정보는 저장하지 마세요.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {INFO_FIELDS.map((f) => (
              <div key={f.key}>
                <Label htmlFor={`biz-info-${f.key}`}>{f.label}</Label>
                <TextInput
                  id={`biz-info-${f.key}`}
                  type={f.type ?? 'text'}
                  max={f.type === 'date' ? MAX_DATE : undefined}
                  value={info[f.key] ?? ''}
                  placeholder={f.placeholder}
                  maxLength={120}
                  autoComplete="off"
                  onChange={(e) => setInfo((p) => ({ ...p, [f.key]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <div>
            <Label htmlFor="biz-info-memo">메모</Label>
            <TextArea id="biz-info-memo" value={info.memo ?? ''} rows={2} maxLength={2000} onChange={(e) => setInfo((p) => ({ ...p, memo: e.target.value }))} />
          </div>
        </fieldset>
      )}

      {editing && biz?.kind === 'new_corp' && (
        <p className="text-[0.875rem] text-ink-3">
          법인 설립 신청은{' '}
          <a href={STARTBIZ_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-soft-fg underline underline-offset-2">
            온라인 법인설립시스템
          </a>
          에서 진행해요. 앱의 단계 표시는 기록용이에요.
        </p>
      )}

      </SaveLock>
      <div className={SHEET_FOOTER}>
        {editing && (
          <>
            {biz!.status !== 'inactive' && (
              <Button
                variant="outline"
                icon={Archive}
                aria-label="보관하기"
                className="px-4"
                onClick={async () => {
                  if (await updateBusiness(biz!.id, { status: 'inactive' })) onDone();
                }}
              >
                <span className="hidden sm:inline">보관</span>
              </Button>
            )}
            <Button
              variant="danger"
              icon={Trash2}
              aria-label="사업체 삭제"
              data-testid="biz-delete"
              className="px-4"
              onClick={async () => {
                if (await softDelete('businesses', biz!.id)) {
                  draft.settle();
                  onDeleted();
                }
              }}
            >
              <span className="hidden sm:inline">삭제</span>
            </Button>
          </>
        )}
        <Button type="submit" className="flex-1" disabled={saving || !name.trim()} data-testid="biz-save">
          {slow ? '저장 중…' : editing ? '저장' : '사업체 등록'}
        </Button>
      </div>
    </form>
  );
}

export function BusinessEditor() {
  const st = useUI((s) => s.business);
  const businesses = useData((s) => s.businesses);
  const biz = useMemo(() => (st.id ? businesses.find((b) => b.id === st.id && !b.deleted_at) : undefined), [st.id, businesses]);
  const router = useRouter();
  const after = useRef<(() => void) | null>(null);
  const [key, setKey] = useState(0);
  const [lastOpen, setLastOpen] = useState(false);
  if (st.open !== lastOpen) {
    setLastOpen(st.open);
    if (st.open) setKey((k) => k + 1);
  }
  return (
    <Overlay
      open={st.open}
      onClose={ui.closeBusiness}
      title={st.id ? '사업체 정보 수정' : '사업체 추가'}
      testId="business-editor"
      size="lg"
      afterCloseRef={after}
    >
      {st.id && !biz ? (
        <p className="py-8 text-center text-ink-3">삭제되었거나 찾을 수 없는 사업체예요.</p>
      ) : (
        <BusinessForm
          key={`${key}:${st.id ?? 'new'}:${st.resume ?? ''}`}
          biz={biz}
          kindPreset={st.preset?.kind}
          resume={st.resume}
          onDone={(newId) => {
            if (newId) after.current = () => router.push(`/businesses/${newId}`);
            ui.closeBusiness();
          }}
          onDeleted={() => {
            // 삭제한 상세 화면으로 뒤로가기 되지 않도록 기록을 바꾼다
            after.current = () => router.replace('/businesses');
            ui.closeBusiness();
          }}
        />
      )}
    </Overlay>
  );
}
