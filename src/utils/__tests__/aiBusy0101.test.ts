/**
 * AI 가 붐빌 때(2027-01-01, 대기자 1,800명이 한꺼번에) — 다시 부르기 · 시간 나누기 · 관리자 알림.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AI_ALERT, AI_MIN_MS, AI_TRIES, PLAN_AGAIN_MS, PLAN_BUDGET_MS, aiTrouble, retryWait } from '../../../functions/src/aiRetryPure';
import { fcmData, noteMsg } from '../../../functions/src/feedbackPushPure';

const read = (p: string) => readFileSync(p, 'utf8');

test('실패한 답을 셋으로 가른다: 붐빔은 다시, 돈 · 키 문제는 알림, 나머지는 그 요청만', () => {
  for (const s of [0, 408, 429, 500, 502, 503, 504, 529]) assert.equal(aiTrouble(s, 'overloaded'), 'busy', String(s));
  for (const s of [401, 403, 404]) assert.equal(aiTrouble(s, 'x'), 'stopped', String(s));
  assert.equal(aiTrouble(400, 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing'), 'stopped');
  assert.equal(aiTrouble(429, 'You have reached your specified API usage limits'), 'stopped', '이번 달 돈을 다 쓴 429 는 기다려도 안 풀린다');
  assert.equal(aiTrouble(429, 'This request would exceed your usage limits', true), 'busy', '기다릴 시간을 알려 줬으면 붐빔이다');
  assert.equal(aiTrouble(400, 'messages: first message must use the user role'), 'request');
});

test('다시 부르기: 알려 준 시간만큼, 없으면 0.7초 · 1.4초. 남은 시간이 모자라면 멈춘다', () => {
  assert.equal(retryWait({ tried: 1, leftMs: 20_000, rand: 0 }), 700);
  assert.equal(retryWait({ tried: 2, leftMs: 20_000, rand: 0 }), 1400);
  assert.equal(retryWait({ tried: 1, leftMs: 20_000, retryAfter: '3', rand: 0 }), 3000);
  assert.equal(retryWait({ tried: 1, leftMs: 20_000, retryAfter: '60', rand: 0 }), null, '1분 기다리라면 다른 모델로 넘긴다');
  assert.equal(retryWait({ tried: AI_TRIES, leftMs: 50_000, rand: 0 }), null);
  assert.equal(retryWait({ tried: 1, leftMs: AI_MIN_MS + 600, rand: 0 }), null);
  const many = new Set(Array.from({ length: 50 }, () => retryWait({ tried: 1, leftMs: 20_000 })));
  assert.ok(many.size > 20, '모두가 같은 순간에 다시 부르지 않는다');
});

test('플랜 · 식단은 앱이 기다리는 시간 안에 끝난다', () => {
  const wait = Number(/CALL_TIMEOUT_MS = ([\d_]+)/.exec(read('src/services/aiService.ts'))![1].replace(/_/g, ''));
  assert.ok(PLAN_BUDGET_MS <= wait - 2_000, '앱이 끊은 뒤에 만든 답은 횟수만 깎는다');
  assert.ok(PLAN_BUDGET_MS - PLAN_AGAIN_MS >= 25_000);
});

test('코치는 모델 하나가 막혀도 예비 모델로 답한다', () => {
  const s = read('functions/src/index.ts');
  assert.match(s, /const next = model === MODEL_COACH \? MODEL_COACH_BACKUP : MODEL_COACH;/);
  assert.match(s, /const MODEL_COACH_BACKUP = MODEL_CHAT;/);
  assert.match(s, /if \(trouble === 'stopped'\) await aiAlert\(/);
});

test('관리자 알림: 회원 이야기 없이 정해진 글만, 누르면 여는 화면은 앱이 아는 곳', () => {
  const m = noteMsg('t', { ...AI_ALERT.money, url: '/tabs/home', id: 'ai-money' });
  assert.equal(fcmData(m).title, AI_ALERT.money.title);
  assert.ok(read('src/services/reminders.ts').includes("'/tabs/home'"));
  for (const a of Object.values(AI_ALERT)) assert.ok(a.title.length <= 24 && !/[—–]/.test(a.title + a.body));
});
