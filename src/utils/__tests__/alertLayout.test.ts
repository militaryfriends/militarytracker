/**
 * 앱 안 대화상자의 버튼 배치(12/24 — 안드로이드 알림창을 앱 디자인으로). 실제 창 모양은 화면에서 본다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { labelWidth, mainIndex, stackButtons } from '../alertLayout';

test('알림창 — 되돌릴 수 없는 버튼은 채워 그리지 않는다', () => {
  // 취소 + 실행: 실행이 주 버튼
  assert.equal(mainIndex([{ text: '계속하기', style: 'cancel' }, { text: '저장하고 끝내기' }]), 1);
  // 취소 + 되돌릴 수 없는 일: 주 버튼 없음(빨간 글자만)
  assert.equal(mainIndex([{ text: '취소', style: 'cancel' }, { text: '저장하지 않고 나가기', style: 'destructive' }]), -1);
  // 셋: 끝의 저장이 주 버튼, 가운데 destructive 는 글자만
  assert.equal(mainIndex([{ text: '계속하기', style: 'cancel' }, { text: '저장하지 않고 나가기', style: 'destructive' }, { text: '저장하고 끝내기' }]), 2);
  // 버튼 하나(확인)
  assert.equal(mainIndex([{ text: '확인' }]), 0);
  assert.equal(mainIndex([]), -1);
});

test('알림창 — 글자가 길면 버튼을 세로로 쌓는다', () => {
  assert.equal(stackButtons([{ text: '취소', style: 'cancel' }, { text: '삭제', style: 'destructive' }]), false);
  assert.equal(stackButtons([{ text: '계속하기', style: 'cancel' }, { text: '저장하고 끝내기' }]), false);
  // 360 폭 폰에서 반 칸(134px)에 안 들어간다
  assert.equal(stackButtons([{ text: '취소', style: 'cancel' }, { text: '저장하지 않고 나가기', style: 'destructive' }]), true);
  assert.equal(stackButtons([{ text: 'Cancel', style: 'cancel' }, { text: 'Leave without saving', style: 'destructive' }]), true);
  assert.equal(stackButtons([{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive' }]), false);
  assert.equal(stackButtons([{ text: 'a' }, { text: 'b' }, { text: 'c' }]), true);
  assert.ok(labelWidth('저장하지 않고 나가기') > labelWidth('저장하고 끝내기'));
});

test('알림창 — 안드로이드 · 웹은 앱 안 창, iOS 는 시스템 창', () => {
  const host = readFileSync('src/components/AlertHost.tsx', 'utf8');
  assert.match(host, /export const HOSTED = Platform\.OS === 'web' \|\| Platform\.OS === 'android';/);
  // 안드로이드에서 상태바 아래까지 덮고, 뒤로 가기는 취소와 같다
  assert.match(host, /statusBarTranslucent navigationBarTranslucent/);
  assert.match(host, /onRequestClose=\{\(\) => close\(cancel\)\}/);
  const al = readFileSync('src/utils/alert.ts', 'utf8');
  // 호스트가 없으면(막 켜지는 중) 시스템 창으로 떨어진다 — 알림이 사라지지 않는다
  assert.match(al, /if \(HOSTED && hostAlert\(\{ title, message, buttons: list \}\)\) return;\s*if \(Platform\.OS !== 'web'\) \{[^}]*const own: AlertButton\[\] = buttons\?\.length \? buttons : [^;]+;\s*Alert\.alert\(title, message, own\.map\(/);
});
