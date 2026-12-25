/**
 * 둘러보기 말풍선 위에 서는 2D 코치 — 그리기만. 어디에 · 언제 · 어떻게는 src/utils/tourCoach.ts.
 *
 *  · 몸 한 장에 손과 눈만 갈아 끼운다(assets/tour, PNG 여섯 장 42KB). 흰 테두리는 그림에 들어 있다.
 *    든 손은 흰 바탕을 몸 뒤에, 손을 몸 앞에 둔다 — 손이 움직여도 테두리가 한 덩어리로 보인다.
 *  · 그림이 전부 온 다음에 올라온다(눈 없는 얼굴이 먼저 보이지 않게). 하나라도 못 받으면 나오지 않는다 — 안내는 말풍선만으로 된다.
 *  · 장식이다. 손가락을 막지 않고, 화면 읽어 주기에는 숨긴다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { COACH_ART, COACH_END, COACH_PAD, COACH_WAIT, coachAt, coachBox, coachPivot, type CoachEye, type CoachStand } from '../utils/tourCoach';

const PIC = {
  body: require('../../assets/tour/coach_body.png'),
  hand: require('../../assets/tour/coach_hand.png'),
  handBack: require('../../assets/tour/coach_hand_back.png'),
  open: require('../../assets/tour/coach_eye_open.png'),
  blink: require('../../assets/tour/coach_eye_blink.png'),
  happy: require('../../assets/tour/coach_eye_happy.png'),
};
const EYES: readonly CoachEye[] = ['open', 'blink', 'happy'];

/** 조각의 자리 — 몸 조각의 왼쪽 위 기준 */
const at = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) =>
  ({ position: 'absolute', left: x - COACH_ART.body.x, top: y - COACH_ART.body.y, width: w, height: h }) as const;

/** right · bottom = 말풍선의 오른쪽 끝 · 윗변 */
export default function TourCoach({ stand, right, bottom, reduce }: { stand: CoachStand; right: number; bottom: number; reduce: boolean }) {
  const { pose, h } = stand;
  const finger = pose === 'finger';
  const t = useSharedValue(0);

  const came = useRef(new Set<string>());
  const [ready, setReady] = useState(false);
  const need = EYES.length + (finger ? 3 : 1);
  const got = useCallback((name: string) => {
    came.current.add(name);
    if (came.current.size === need) setReady(true);
  }, [need]);
  useEffect(() => {
    if (!ready) return;
    t.value = reduce ? COACH_END : withDelay(COACH_WAIT, withTiming(COACH_END, { duration: COACH_END, easing: Easing.linear }));
  }, [ready, reduce, t]);

  const sBody = useAnimatedStyle(() => {
    const c = coachAt(pose, h, t.value);
    return { transform: [{ translateY: h - c.vis }, { rotate: `${c.tilt}deg` }] };
  });
  const sHand = useAnimatedStyle(() => ({ transform: [{ translateY: coachAt(pose, h, t.value).hand }] }));

  const box = coachBox(h, right, bottom);
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden
      style={[s.box, { left: box.x, top: box.y, width: box.w, height: box.h }]}>
      <Animated.View style={[s.coach, { transformOrigin: coachPivot(h) }, sBody]}>
        {finger ? <Animated.Image source={PIC.handBack} style={[at(COACH_ART.hand), sHand]} fadeDuration={0} onLoad={() => got('handBack')} /> : null}
        <Image source={PIC.body} style={at(COACH_ART.body)} fadeDuration={0} onLoad={() => got('body')} />
        {finger ? <Animated.Image source={PIC.hand} style={[at(COACH_ART.hand), sHand]} fadeDuration={0} onLoad={() => got('hand')} /> : null}
        {EYES.map((k) => <Eye key={k} eye={k} stand={stand} t={t} onLoad={() => got(k)} />)}
      </Animated.View>
    </View>
  );
}

function Eye({ eye, stand: { pose, h }, t, onLoad }: { eye: CoachEye; stand: CoachStand; t: SharedValue<number>; onLoad: () => void }) {
  const on = useAnimatedStyle(() => ({ opacity: coachAt(pose, h, t.value).eye === eye ? 1 : 0 }));
  return <Animated.Image source={PIC[eye]} style={[at(COACH_ART.eyes), on]} fadeDuration={0} onLoad={onLoad} />;
}

const s = StyleSheet.create({
  box: { position: 'absolute', overflow: 'hidden' },
  coach: { position: 'absolute', left: COACH_PAD, top: COACH_PAD, width: COACH_ART.body.w, height: COACH_ART.body.h },
});
