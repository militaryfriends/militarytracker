/**
 * 앱 잠금이 떠 있는 동안 다른 창(RN Modal)이 그 위에 남지 않는다(12/27).
 * 가림막은 일반 View 라 Modal 이 늘 그 위에 뜬다. 창을 열어 둔 채 5분 넘게 나갔다 오면 그 창만 잠금 위로 보이고 눌렸다.
 * 새 Modal 은 visible 에 `!locked`(useAppLocked)를 섞는다. 안 섞어도 되는 것은 아래에 까닭과 함께 적는다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const FREE: Record<string, string> = {
  'src/components/auth/SocialButtons.tsx': '로그인하기 전 화면',
  'src/components/onboard/StepBody.tsx': '가입 중 미리보기 그림',
  'src/components/onboard/StepGoal.tsx': '가입 중 미리보기 그림',
  'src/components/feedback/PhotoPicker.native.tsx': '숨기면 갤러리에서 고르던 사진이 사라진다. 우리 기록은 안 보인다',
  'src/components/import/ImportPicker.native.tsx': '사진 고르기와 같다. 숨기면 고르던 영상과 골라낸 화면이 사라진다',
  'src/components/OtaUpdater.native.tsx': '업데이트를 넣는 중이라는 안내뿐',
  'src/components/StoreUpdate.native.tsx': '새 버전 안내뿐',
};
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (
  f.isDirectory() ? (f.name === '__tests__' ? [] : files(join(dir, f.name))) : f.name.endsWith('.tsx') ? [join(dir, f.name)] : []));
const tags = [...files('app'), ...files('src')].map((f) => f.replace(/\\/g, '/')).flatMap((f) => (
  [...readFileSync(f, 'utf8').matchAll(/<Modal\s([^>]*)/g)].map((m) => ({ f, tag: m[1] }))));

test('앱이 잠기면 다른 창은 다 숨는다', () => {
  assert.ok(tags.length >= 14, `창을 ${tags.length}개밖에 못 찾았다`);
  const bad = tags.filter(({ f, tag }) => !FREE[f] && !/visible=\{[^}]*!locked\}/.test(tag)).map(({ f }) => f);
  assert.deepEqual(bad, [], '잠금 위로 남는 창: ' + bad.join(' · '));
});

test('안 숨겨도 되는 창 목록에 없는 파일이 끼어 있지 않다', () => {
  assert.deepEqual(Object.keys(FREE).filter((f) => !tags.some((t) => t.f === f)), []);
});

test('잠기는 순간 음식 칸에 적다 만 글자를 담아 둔다', () => {
  const src = readFileSync('src/components/meal/MealEditor.tsx', 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /useEffect\(\(\) => \(\) => \{\n    const v = live\.current;\n    if \(useLockStore\.getState\(\)\.locked/);
});
