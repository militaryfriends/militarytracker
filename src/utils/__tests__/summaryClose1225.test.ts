import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('src/components/SessionSummary.tsx', 'utf8');
const foot = src.slice(src.indexOf('<View style={[s.foot'), src.indexOf('function useWorkoutHeart'));

test('운동 끝 화면: 채운 버튼은 확인 하나, 누르면 닫힌다', () => {
  assert.equal(foot.match(/style=\{s\.primary\}/g)?.length, 1);
  assert.ok(/style=\{s\.primary\}[\s\S]*onPress=\{\(\) => \{ if \(Date\.now\(\) - shownAt\.current > 700\) setSummary\(null\); \}\}[\s\S]*>확인</.test(foot));
});

test('운동 끝 화면: 안드로이드 뒤로 버튼으로도 닫힌다(탭 레이아웃은 이 화면에 넘기기만 한다)', () => {
  assert.ok(src.includes("BackHandler.addEventListener('hardwareBackPress', () => { setSummary(null); return true; })"));
  assert.ok(readFileSync('app/tabs/_layout.tsx', 'utf8').includes('if ((st.session && !sessionDocked()) || st.summary || useGuideStore.getState().tour) return false;'));
});
