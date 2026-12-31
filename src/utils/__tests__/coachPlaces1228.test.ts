/** 코치 글의 화면 이름 → 누르면 그 화면(12/28) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { PLACES, placeBits } from '../coachPlaces';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { ZH } from '../../i18n/zh';

const ko = (s: string) => s;
const say = (d: Record<string, string>) => (s: string) => d[s] ?? s;
const links = (t: string, show = ko) => placeBits(t, show).filter((b) => b.to).map((b) => [b.t, b.to]);

test('따옴표 안의 화면 이름과 탭 이름을 잇는다', () => {
  assert.deepEqual(links("운동 탭 맨 위에서 '종목과 자세' 로 바꾸면 종목별 영상을 보실 수 있습니다."),
    [['운동 탭', '/tabs/plan'], ['종목과 자세', '/tabs/form']]);
  assert.deepEqual(links('내 몸 탭 오른쪽 위 ‘설정’ 의 알림 맨 위에 “휴식 알림이 늦게 올 수 있어요” 칸이 보이면'),
    [['내 몸 탭', '/tabs/my'], ['설정', '/profile/settings'], ['휴식 알림이 늦게 올 수 있어요', '/profile/settings']]);
  assert.deepEqual(links('오늘부터 7일, 음료 · 소스 · 간식까지 전부 식단 탭에 기록'), [['식단 탭', '/tabs/diet']]);
});

test('글자는 한 자도 바뀌지 않는다', () => {
  for (const t of ["코치 탭 오른쪽 위 ⋯ 를 누르고 '코치 말투' 에서 반말을 고르시면", "회원님's 말 '모르는 메뉴' 와 '내 정보' 를", '그냥 글', '']) {
    assert.equal(placeBits(t, ko).map((b) => b.t).join(''), t);
  }
  assert.deepEqual(links("회원님's 말 '모르는 메뉴' 와 '내 정보' 를"), [['내 정보', '/profile/edit']]);
});

test('이름만 같은 다른 말에는 잇지 않는다', () => {
  assert.deepEqual(links('코치 탭에서 물어보세요. 설정 온도는 상관없습니다. 의견이 다릅니다.'), []);
  assert.deepEqual(links('준비운동 탭댄스'), []);
  assert.deepEqual(links("'이대로 하기' 를 누르세요"), []);
});

test('영어 · 일본어 · 중국어 이름표로도', () => {
  for (const d of [EN, JA, ZH]) {
    const s = say(d);
    assert.deepEqual(links(`x '${s('종목과 자세')}' y '${s('내 몸 맞추기')}'`, s).map((x) => x[1]), ['/tabs/form', '/project/fit']);
  }
  assert.deepEqual(links('Open the Workout tab, then “Exercises & Form”.', say(EN)).map((x) => x[1]), ['/tabs/plan', '/tabs/form']);
  assert.deepEqual(links('食事タブで「食事の記録」を開く', say(JA)).map((x) => x[1]), ['/tabs/diet', '/tabs/diet']);
});

test('이름마다 화면 파일이 있고, 코치 지도에 있는 이름이다', () => {
  const map = readFileSync('functions/src/coach/prompt.ts', 'utf8') + readFileSync('functions/src/coach/en.ts', 'utf8');
  for (const [name, to] of Object.entries(PLACES)) {
    const path = to.split('?')[0];
    assert.ok(existsSync(`app${path}.tsx`) || existsSync(`app${path}/index.tsx`), `${name} → ${to}`);
    assert.ok(map.includes(name), `코치가 쓰지 않는 이름: ${name}`);
  }
});
