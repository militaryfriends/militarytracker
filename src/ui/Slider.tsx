/**
 * 막대(슬라이더) — 칸 몇 개 대신 손가락으로 끌어 세밀하게 고른다(2026-12-04 내 몸 맞추기).
 *
 *  · 눈금(marks)은 이름 붙은 자리(납작 · 보통 · 살짝 …) — 가까이 가면 달라붙고(진동), 아래에 이름이 보인다.
 *  · 채움은 기준값(base, 보통 = 0)에서 손잡이까지 — 어느 쪽으로 얼마나 벗어났는지가 보인다.
 *  · 세로 스크롤 안에 둔다: 가로로 움직일 때만 막대가 잡고, 세로로 움직이면 스크롤에 넘긴다(웹은 touchAction pan-y).
 *    짧게 누르면 그 자리로 간다. 손잡이를 잡고 끌면 손가락을 따라오고, 다른 곳에서 끌기 시작하면 그 자리에서 시작한다.
 *  · 접근성: adjustable(늘리기 · 줄이기) · 웹은 ← → 키.
 * 색은 모노(ink) — 빨강은 '지금 할 한 가지'에만 쓴다(CLAUDE.md UI 규칙).
 */
import { useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent, type ViewInstance } from 'react-native';
import { Text } from '../components/Text';
import { colors, themed, useThemeMode } from '../theme/tokens';
import { haptic } from './haptics';

export interface SliderMark { v: number; label: string }

const THUMB = 26;
const HIT = 44;
/** 끌기 시작으로 보는 가로 이동(px) */
const SLOP = 4;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 값 다듬기 — 범위 안으로, 눈금 가까이면 눈금에 붙이고, 아니면 step 에 맞춘다 */
export function snapValue(v: number, o: { min: number; max: number; step: number; marks?: readonly SliderMark[]; snap?: number }): number {
  const x = clamp(v, o.min, o.max);
  const near = o.marks?.find((m) => Math.abs(m.v - x) <= (o.snap ?? o.step * 0.75));
  if (near) return near.v;
  const stepped = o.min + Math.round((x - o.min) / o.step) * o.step;
  return clamp(Math.round(stepped * 1000) / 1000, o.min, o.max);
}

export function Slider({
  value, min, max, step = 0.05, base = 0, marks, onChange, onSlideStart, onSlideEnd, label, valueText, disabled,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  /** 채움이 시작되는 기준값 */
  base?: number;
  marks?: readonly SliderMark[];
  onChange: (v: number) => void;
  onSlideStart?: () => void;
  onSlideEnd?: () => void;
  /** 접근성 이름 */
  label: string;
  /** 접근성 값 글(예: '살짝') */
  valueText?: string;
  disabled?: boolean;
}) {
  useThemeMode();
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(false);
  const track = useRef<ViewInstance>(null);
  // 끄는 동안 바뀌는 값들 — PanResponder 는 한 번만 만든다
  const live = useRef({ value, min, max, step, marks, width, onChange, onSlideStart, onSlideEnd, disabled });
  live.current = { value, min, max, step, marks, width, onChange, onSlideStart, onSlideEnd, disabled };
  const drag = useRef({ left: 0, pressX: 0, from: 0, moving: false, last: value });

  const pan = useMemo(() => {
    const usable = () => Math.max(1, live.current.width - THUMB);
    const toValue = (pageX: number) => {
      const c = live.current;
      return c.min + clamp((pageX - drag.current.left - THUMB / 2) / usable(), 0, 1) * (c.max - c.min);
    };
    const put = (raw: number) => {
      const c = live.current;
      const next = snapValue(raw, c);
      if (next === drag.current.last) return;
      // 눈금을 지나거나 닿을 때만 진동 — 끄는 내내 떨리지 않게
      if (c.marks?.some((m) => m.v === next)) haptic.select();
      drag.current.last = next;
      c.onChange(next);
    };
    const end = () => {
      if (drag.current.moving) live.current.onSlideEnd?.();
      drag.current.moving = false;
      setActive(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !live.current.disabled,
      onMoveShouldSetPanResponder: (_e, g) => !live.current.disabled && Math.abs(g.dx) > SLOP && Math.abs(g.dx) > Math.abs(g.dy),
      // 가로로 끌기 시작한 뒤에는 스크롤에 뺏기지 않는다
      onPanResponderTerminationRequest: () => !drag.current.moving,
      onPanResponderGrant: (e) => {
        const d = drag.current;
        d.pressX = e.nativeEvent.pageX;
        d.moving = false;
        d.last = live.current.value;
        d.from = live.current.value;
        // 화면에서의 막대 위치 — 스크롤 뒤에도 맞게 누를 때마다 잰다
        track.current?.measureInWindow((x: number) => {
          d.left = x;
          const c = live.current;
          const thumbX = x + THUMB / 2 + ((c.value - c.min) / (c.max - c.min)) * usable();
          // 손잡이 밖에서 시작했으면 누른 자리에서 시작한다
          if (Math.abs(d.pressX - thumbX) > THUMB) d.from = toValue(d.pressX);
        });
      },
      onPanResponderMove: (_e, g) => {
        const d = drag.current;
        const c = live.current;
        if (!d.moving) {
          if (Math.abs(g.dx) < SLOP || Math.abs(g.dy) > Math.abs(g.dx)) return;
          d.moving = true;
          setActive(true);
          c.onSlideStart?.();
        }
        put(d.from + (g.dx / usable()) * (c.max - c.min));
      },
      onPanResponderRelease: (_e, g) => {
        const d = drag.current;
        // 짧게 누름 = 그 자리로
        if (!d.moving && Math.abs(g.dx) < SLOP && Math.abs(g.dy) < SLOP) {
          live.current.onSlideStart?.();
          d.moving = true;
          // 누를 때 잰 위치가 아직 안 왔을 수 있다(재는 건 비동기) — 다시 재서 그 자리로
          const node = track.current;
          if (node) {
            node.measureInWindow((x: number) => { d.left = x; put(toValue(d.pressX)); end(); });
            return;
          }
          put(toValue(d.pressX));
        }
        end();
      },
      onPanResponderTerminate: end,
    });
  }, []);

  const span = max - min;
  const usable = Math.max(0, width - THUMB);
  const xOf = (v: number) => THUMB / 2 + ((clamp(v, min, max) - min) / span) * usable;
  const x = xOf(value);
  const x0 = xOf(base);
  const nudge = (dir: 1 | -1) => {
    if (disabled) return;
    const next = clamp(Math.round((value + dir * step) * 1000) / 1000, min, max);
    if (next !== value) { haptic.select(); onChange(next); }
  };
  // 웹: 키보드로도 — RN 타입에는 없는 속성이라 따로 넘긴다
  const webKeys = Platform.OS === 'web' ? {
    tabIndex: disabled ? -1 : 0,
    // RN 웹은 accessibilityValue 를 aria 로 옮겨 주지 않는다
    'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(((value - min) / (max - min)) * 100), 'aria-valuetext': valueText,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); nudge(1); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); nudge(-1); }
    },
  } : null;

  return (
    <View style={disabled ? s.off : undefined}>
      <View
        ref={track}
        style={s.hit}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(((value - min) / span) * 100), text: valueText }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        {...pan.panHandlers}
        {...(webKeys as object)}
      >
        <View style={s.rail} />
        {width > 0 ? (
          <>
            <View style={[s.fill, { left: Math.min(x, x0), width: Math.abs(x - x0) }]} />
            {marks?.map((m) => (
              <View key={m.v} style={[s.tick, { left: xOf(m.v) - 1 }, m.v === base && s.tickBase]} />
            ))}
            <View style={[s.thumb, { left: x - THUMB / 2 }, active && s.thumbOn]} />
          </>
        ) : null}
      </View>
      {marks?.length && width > 0 ? (
        <View style={s.labels} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {marks.map((m, i) => {
            // 양 끝 이름은 막대 끝에 맞춰 붙이고, 가운데 이름은 눈금 아래 가운데에
            const edge = i === 0 ? 'left' : i === marks.length - 1 ? 'right' : 'mid';
            const on = Math.abs(m.v - value) < step / 2;
            return (
              <Text key={m.v} numberOfLines={1} maxFontSizeMultiplier={1.2}
                style={[s.label, on && s.labelOn,
                  edge === 'left' ? { left: 0 } : edge === 'right' ? { right: 0 } : { left: xOf(m.v) - 36, width: 72, textAlign: 'center' }]}>
                {m.label}
              </Text>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  off: { opacity: 0.4 },
  hit: {
    height: HIT, justifyContent: 'center',
    // 웹: 세로 스크롤은 브라우저가, 가로 끌기는 막대가
    ...(Platform.OS === 'web' ? ({ touchAction: 'pan-y', cursor: 'pointer', userSelect: 'none' } as object) : null),
  },
  rail: { position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, backgroundColor: colors.panel3, borderWidth: 1, borderColor: colors.line },
  fill: { position: 'absolute', height: 6, borderRadius: 3, backgroundColor: colors.ink },
  tick: { position: 'absolute', width: 2, height: 10, borderRadius: 1, backgroundColor: colors.line2 },
  tickBase: { height: 16, backgroundColor: colors.muted },
  thumb: {
    position: 'absolute', width: THUMB, height: THUMB, borderRadius: THUMB / 2,
    backgroundColor: colors.ink, borderWidth: 3, borderColor: colors.bg,
  },
  thumbOn: { transform: [{ scale: 1.15 }] },
  labels: { height: 18, marginTop: 2 },
  label: { position: 'absolute', top: 0, fontSize: 11.5, fontWeight: '600', color: colors.muted },
  labelOn: { color: colors.ink, fontWeight: '800' },
}));
