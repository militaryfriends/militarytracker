/**
 * 소리 없이 되풀이하는 짧은 영상 한 칸 — 종목 자세(ExerciseMedia)와 유산소 기구(CardioMedia)가 같이 쓴다.
 *
 * 안드로이드는 빈 플레이어로 시작해, 영상 칸이 실제로 화면에 붙은 다음에 영상을 넣는다.
 * 기기에 있는 파일은 디코딩이 아주 빨라, 칸의 표면이 붙기 전에 첫 장면을 그려 버리고 검은 채로 남았다(인터넷 재생은 느려서 괜찮았다).
 * 표면이 아직 없는 때가 둘 있다 — 둘 다 가상 폰에서 본 것:
 *  · 칸이 자리잡기 전: 운동 중에 앱을 다시 켜면 매번(12/24) → onLayout 을 기다린다.
 *  · 위에 다른 화면이 열려 있을 때 새로 생긴 칸: 시작 화면이 가입 화면 뒤에서 혼자 넘어가 영상 장이 생겼다가, 돌아오면 검정(12/25)
 *    → 이 화면이 앞으로 온 뒤를 기다린다. 한 번 튼 영상은 가려졌다 돌아와도 그대로 이어진다(가상 폰 6번 모두 정상).
 */
import { useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { NavigationContext } from 'expo-router/react-navigation';
import { useVideoPlayer, type VideoPlayer, type VideoSource } from 'expo-video';

/** 돌아오는 전환이 시작되고 칸이 화면에 다시 붙을 때까지 */
const ATTACH_MS = 300;

/** 생긴 뒤로 한 번이라도 맨 앞 화면이었나 — 한 번 참이 되면 그대로 참 */
function useShownOnce(): boolean {
  const nav = useContext(NavigationContext);
  const [shown, setShown] = useState(() => !nav || nav.isFocused());
  useEffect(() => {
    if (shown || !nav) return;
    if (nav.isFocused()) {
      setShown(true);
      return;
    }
    let tm: ReturnType<typeof setTimeout> | undefined;
    const off = nav.addListener('focus', () => { tm = setTimeout(() => setShown(true), ATTACH_MS); });
    return () => {
      off();
      clearTimeout(tm);
    };
  }, [nav, shown]);
  return shown;
}

/**
 * VideoView 에 player 와 onLayout 을 그대로 넘긴다. setup: 재생 전에 플레이어에 더 정할 것
 * drawn: 지금 칸에 영상 장면이 그려져 있나 — 첫 장면이 그려졌을 때(onFirstFrameRender) onDrawn 을 불러 주면 참이 된다. 거짓인 동안은 칸이 비어 있다.
 */
export function useLoopVideo(src: VideoSource, setup?: (p: VideoPlayer) => void): {
  player: VideoPlayer; onLayout: () => void; drawn: boolean; onDrawn: () => void;
} {
  const lazy = Platform.OS === 'android';
  const nav = useContext(NavigationContext);
  const [placed, setPlaced] = useState(false);
  const shown = useShownOnce();
  const on = useRef(!lazy);
  const away = useRef(false);
  const [turn, setTurn] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const player = useVideoPlayer(lazy ? null : src, (p) => {
    p.loop = true;
    p.muted = true;
    setup?.(p);
    if (!lazy) p.play();
  });

  useEffect(() => {
    if (lazy) return;
    try {
      player.play();
    } catch {
      // 아직 준비되지 않았으면 다음 렌더에서 재시도
    }
  }, [lazy, player]);

  useEffect(() => {
    if (!lazy || !placed || !shown) return;
    let live = true;
    // 자리잡은 다음 프레임에 — 그 프레임에 표면이 만들어진다
    const id = requestAnimationFrame(async () => {
      if (!live || away.current) return;
      try {
        await player.replaceAsync(src);
        if (live) { on.current = true; player.play(); }
      } catch {
        // 못 받았거나 그 사이 화면이 닫혔다 — 썸네일이 그대로 남는다
      }
    });
    return () => { live = false; cancelAnimationFrame(id); };
  }, [lazy, placed, shown, turn, player, src]);

  // 화면을 껐다 켜거나 다른 앱에 갔다 오면 영상이 멈춘 그림으로 남는다 — expo-video 는 나갈 때 멈추기만 하고 돌아왔을 때 다시 틀지 않는다
  // (두 폰 모두). 세트 사이에 화면을 끄는 사람은 매번 겪는다. 돌아오면 이어서 튼다(12/25 가상 폰에서 보고 고침)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' || !on.current) return;
      try {
        player.play();
      } catch {
        // 그 사이 화면이 닫혀 플레이어가 없어졌다
      }
    });
    return () => sub.remove();
  }, [player]);

  // 안드로이드는 앱을 나갈 때 영상을 비우고(away), 돌아오면 다시 넣는다(turn 이 바뀌면 위의 '넣기'가 다시 돈다)(12/28).
  // 멈춰만 두면 영상 해독기가 다음 장면을 그릴 자리를 앱에 계속 묻는다. 폰은 뒤에 있는 앱을 얼려 두는데, 언 동안 답을 기다리는 부름이 와 있으면
  // 깨우는 대신 앱을 꺼 버린다 — 화면을 끄고 한참 뒤에 누른 운동 알림의 버튼이 먹지 않던 까닭이다.
  // 다시 넣으면 expo-video 가 첫 장면이 그려질 때까지 칸을 비워 둔다 → 그동안 drawn 이 거짓이라 썸네일이 덮는다.
  // 다른 화면에 가려져 있으면 앞으로 온 뒤에 넣는다(파일 머리의 검은 칸과 같은 까닭)
  useEffect(() => {
    if (!lazy) return;
    let tm: ReturnType<typeof setTimeout> | undefined;
    const empty = async () => {
      try {
        await player.replaceAsync(null);
      } catch {
        // 그 사이 화면이 닫혀 플레이어가 없어졌다
      }
    };
    const back = () => {
      // 0.3초를 기다리는 사이 또 다른 화면이 덮었으면 넣지 않는다 — 가려진 채 넣으면 검은 칸으로 남는다. 다시 앞으로 올 때 넣는다
      if (!away.current || AppState.currentState !== 'active' || (nav && !nav.isFocused())) return;
      away.current = false;
      setTurn((n) => n + 1);
    };
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') {
        away.current = true;
        setDrawn(false);
        void empty();
      } else if (!nav || nav.isFocused()) back();
    });
    const off = nav?.addListener('focus', () => { tm = setTimeout(back, ATTACH_MS); });
    return () => {
      sub.remove();
      off?.();
      clearTimeout(tm);
    };
  }, [lazy, nav, player]);

  return { player, onLayout: () => setPlaced(true), drawn, onDrawn: () => { if (!away.current) setDrawn(true); } };
}
