'use client';
/**
 * 공통 화면 설정 — 설정 화면과 상단 톱니(빠른 설정)에서 같은 컴포넌트를 사용 (PC·모바일 동일)
 */
import { Check, Monitor, MonitorSmartphone, Smartphone, SquareSplitHorizontal } from 'lucide-react';
import { THEMES } from '@/lib/themes';
import { setPref, usePrefs } from '@/lib/prefs';
import type { DeviceView, FontScale, MotionPref, ViewDensity } from '@/lib/types';
import { cx, Segmented } from '../ui/primitives';
import { useDeviceControl } from './device';

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div>
        <h3 className="text-[1rem] font-bold text-ink">{title}</h3>
        {hint && <p className="text-[0.875rem] text-ink-3">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function ThemePicker() {
  const theme = usePrefs((s) => s.theme);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="테마" data-testid="theme-picker">
      {THEMES.map((t) => {
        const on = t.id === theme;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setPref('theme', t.id)}
            data-testid={`theme-${t.id}`}
            className={cx(
              'press flex min-h-[72px] flex-col items-start justify-between gap-2 rounded-2xl p-3 text-left',
              on ? 'bg-surface ring-2 ring-primary' : 'bg-surface ring-1 ring-line hover:ring-line-strong',
            )}
          >
            <span className="flex w-full items-center gap-1" aria-hidden="true">
              <span className="h-6 w-6 rounded-lg ring-1 ring-black/10" style={{ background: t.tokens.shell }} />
              <span className="h-6 w-6 rounded-lg" style={{ background: t.tokens.primary }} />
              <span className="h-6 w-6 rounded-lg" style={{ background: t.tokens.accent }} />
              <span className="h-6 w-6 rounded-lg ring-1 ring-black/5" style={{ background: t.tokens.soft }} />
              {on && <Check size={18} className="ml-auto text-primary" />}
            </span>
            <span className="text-[0.875rem] font-semibold leading-tight text-ink">{t.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 기본 보기(파랑 계열) / 간편하게 보기(민트 계열) — MD 공통 규칙의 고정 색 */
export function DensityToggle({ testId = 'density-toggle' }: { testId?: string }) {
  const density = usePrefs((s) => s.density);
  const opts: { v: ViewDensity; label: string; sub: string; bg: string; fg: string }[] = [
    { v: 'standard', label: '기본 보기', sub: '모든 정보', bg: '#EAF1FF', fg: '#315B9D' },
    { v: 'simple', label: '간편하게 보기', sub: '핵심만 크게', bg: '#E5F5EF', fg: '#17654F' },
  ];
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="보기 방식" data-testid={testId}>
      {opts.map((o) => {
        const on = density === o.v;
        return (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={on}
            data-testid={`density-${o.v}`}
            onClick={() => setPref('density', o.v)}
            className={cx(
              'press flex min-h-14 flex-col items-start justify-center rounded-2xl px-3.5 py-2 text-left',
              on ? 'ring-2' : 'bg-surface ring-1 ring-line hover:ring-line-strong',
            )}
            style={on ? { background: o.bg, color: o.fg, ['--tw-ring-color' as string]: o.fg } : undefined}
          >
            <span className={cx('flex items-center gap-1 text-[0.9375rem] font-bold', !on && 'text-ink')}>
              {on && <Check size={16} aria-hidden="true" />}
              {o.label}
            </span>
            <span className={cx('text-[0.8125rem]', on ? 'opacity-90' : 'text-ink-3')}>{o.sub}</span>
          </button>
        );
      })}
    </div>
  );
}

export const DEVICE_OPTIONS: { value: DeviceView; label: string; icon: typeof Monitor }[] = [
  { value: 'auto', label: '실제 기기에 맞게', icon: MonitorSmartphone },
  { value: 'pc', label: 'PC 보기', icon: Monitor },
  { value: 'mobile', label: '모바일 보기', icon: Smartphone },
  { value: 'dual', label: 'PC+모바일', icon: SquareSplitHorizontal },
];

export function DevicePicker({ onPicked }: { onPicked?: () => void }) {
  const { view, setView } = useDeviceControl();
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="기기 보기" data-testid="device-picker">
      {DEVICE_OPTIONS.map((o) => {
        const on = view === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            data-testid={`device-${o.value}`}
            onClick={() => {
              setView(o.value);
              onPicked?.();
            }}
            className={cx(
              'press flex min-h-12 items-center gap-2 rounded-2xl px-3.5 text-[0.9375rem] font-semibold',
              on ? 'bg-active text-soft-fg ring-2 ring-primary' : 'bg-surface text-ink ring-1 ring-line hover:ring-line-strong',
            )}
          >
            <o.icon size={19} aria-hidden="true" />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function ScreenSettings({ onDevicePicked }: { onDevicePicked?: () => void }) {
  const font = usePrefs((s) => s.font);
  const motion = usePrefs((s) => s.motion);
  return (
    <div className="space-y-6" data-testid="screen-settings">
      <Row title="테마" hint="메뉴·버튼·선택 색이 함께 바뀌어요. 성공·경고·AI 색은 그대로예요.">
        <ThemePicker />
      </Row>
      <Row title="보기 방식">
        <DensityToggle />
      </Row>
      <Row title="글자 크기">
        <Segmented<FontScale>
          label="글자 크기"
          testId="font-picker"
          full
          value={font}
          onChange={(v) => setPref('font', v)}
          options={[
            { value: 'sm', label: '작게', testId: 'font-sm' },
            { value: 'md', label: '보통', testId: 'font-md' },
            { value: 'lg', label: '크게', testId: 'font-lg' },
          ]}
        />
      </Row>
      <Row title="기기 보기" hint="PC에서 모바일 화면을, 모바일에서 PC 화면을 미리 볼 수 있어요.">
        <DevicePicker onPicked={onDevicePicked} />
      </Row>
      <Row title="화면 움직임">
        <Segmented<MotionPref>
          label="화면 움직임"
          testId="motion-picker"
          full
          value={motion}
          onChange={(v) => setPref('motion', v)}
          options={[
            { value: 'system', label: '기기 설정', testId: 'motion-system' },
            { value: 'on', label: '켜기', testId: 'motion-on' },
            { value: 'reduce', label: '줄이기', testId: 'motion-reduce' },
          ]}
        />
      </Row>
    </div>
  );
}
