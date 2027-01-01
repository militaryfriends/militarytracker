// 운동하다 아픈 까닭을 물었을 때(2027-01-01 의견 "인클라인 스미스 벤치프레스 어깨 아픈 이유" → "어깨 안 빼도 됨")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formAsk, formReply, FORM_TABLE, type FormLang } from '../formPain';
import { tuneAsk } from '../coachAsk';
import { ALL_EX } from '../../data/exercises';
import { loadOn, type Joint } from '../../data/joints';
import { placeBits } from '../coachPlaces';
import { route, routeTurn } from '../../../functions/src/coach/intent';
import { healedNotes, memoryInjury } from '../../../functions/src/coach/memory';

const of = (q: string) => { const f = formAsk(q); return f ? `${f.fam}/${f.joint}` : null; };

test('종목과 부위를 같이 말한 물음 — 그 종목의 자세로 답한다(네 언어)', () => {
  const want: [string, string][] = [
    ['인클라인 스미스 벤치프레스 어깨 아픈 이유', 'incline/shoulder'], ['스쿼트 할 때 무릎이 아파요', 'squat/knee'], ['데드리프트 하면 허리가 아픈데 왜 그래요?', 'hinge/back'],
    ['덤벨 벤치프레스 어깨 통증', 'bench/shoulder'], ['숄더프레스 할 때 어깨가 아파요', 'press/shoulder'], ['런지하면 무릎 아픈 이유', 'lunge/knee'], ['이두컬 할 때 손목이 아파요', 'curl/wrist'],
    ['크런치 할 때 목이 아파요', 'abs/neck'], ['풀업 팔꿈치 아파요', 'pull/elbow'], ['바벨로우 하면 허리가 아파요', 'row/back'], ['푸시업 손목 통증', 'pushup/wrist'], ['딥스 어깨 아픈 이유 알려줘', 'dip/shoulder'],
    ['레그프레스 하면 허리가 아파요', 'legpress/back'], ['사이드 레터럴레이즈 할 때 어깨에서 집히는 느낌이 나고 아파요', 'raise/shoulder'], ['힙쓰러스트 허리 아파요 자세 문제인가요', 'bridge/back'],
    ['why does my shoulder hurt on incline bench press?', 'incline/shoulder'], ['My knees hurt when I squat', 'squat/knee'], ['my lower back hurts during deadlifts', 'hinge/back'], ['my elbow hurts when I do skull crushers', 'triceps/elbow'],
    ['インクラインベンチプレスで肩が痛い理由は？', 'incline/shoulder'], ['スクワットで膝が痛い', 'squat/knee'], ['デッドリフトをすると腰が痛いです', 'hinge/back'],
    ['上斜卧推肩膀疼是什么原因', 'incline/shoulder'], ['深蹲膝盖疼', 'squat/knee'], ['硬拉的时候腰疼', 'hinge/back'],
  ];
  assert.deepEqual(want.filter(([q, w]) => of(q) !== w).map(([q]) => `${q} → ${of(q)}`), []);
  // 서버는 이 말들을 부상 안내 자리로 보낸다 — 그 자리에서 이 답으로 바뀐다
  assert.deepEqual(want.filter(([q]) => route(q).intent !== 'injury').map(([q]) => `${q} → ${route(q).intent}`), []);
});

test('다친 신호 · 오래된 통증 · 해도 되냐는 물음은 여기서 답하지 않는다(예전 부상 안내 그대로)', () => {
  const no = ['어깨가 아파요', '벤치하다가 어깨 삐끗했어요', '벤치프레스 하다 어깨에서 뚝 소리 나고 아파요', '벤치프레스 어깨가 찌릿해요', '3주째 벤치할 때 어깨가 아파요', '스쿼트 하고 무릎이 부었어요 아파요',
    '어깨 아픈데 벤치프레스 해도 돼요?', '어깨 아픈데 벤치 대신 뭐 해요', '허리 디스크 있는데 데드리프트 하면 아파요', '벤치프레스 할 때 어깨랑 팔꿈치가 아파요', '왜 그런지 어깨가 아파요', '벤치 하고 나서 밤에 어깨가 아파요',
    '데드리프트 하고 허리 아프고 다리가 저려요', '벤치 할 때 어깨 안 아프게 하는 법', '러닝하면 무릎이 아파요', 'can I bench with a sore shoulder?', 'my shoulder has hurt on bench for 3 weeks', 'I hurt my knee squatting and it is swollen',
    'ベンチプレスで肩を痛めた', '卧推后肩膀肿了很疼', '深蹲膝盖疼还能继续练吗'];
  assert.deepEqual(no.filter((q) => of(q)).map((q) => `${q} → ${of(q)}`), []);
});

test('답 — 자세 셋 · 그 종목만 바꾸기 · 진료 안내가 있고, 부위를 통째로 빼라고 하지 않는다', () => {
  const q = '인클라인 스미스 벤치프레스 어깨 아픈 이유';
  const r = formReply(formAsk(q)!, q, 'ko');
  assert.match(r.text, /^인클라인 프레스 할 때 어깨가 아프면/);
  assert.match(r.text, /1\. .*30도[\s\S]*2\. .*45도[\s\S]*3\. 스미스머신은/);
  assert.match(r.text, /이 종목만 인클라인 체스트프레스 머신으로 바꾸세요\. 다른 운동까지 뺄 필요는 없습니다/);
  assert.match(r.text, /진료를 받아 보세요\.$/);
  assert.doesNotMatch(r.text, /전부 빼|때문입니다|원인은/);
  assert.match(r.warning, /제가 판단할 수 없습니다/);
  // 덤벨이면 바 이야기를 하지 않고, 머신이면 의자 높이를 본다. 물어본 종목으로 바꾸라고 하지 않는다
  const db = formReply(formAsk('인클라인 덤벨 프레스 어깨 아파요')!, '인클라인 덤벨 프레스 어깨 아파요', 'ko').text;
  assert.match(db, /덤벨을 너무 깊이/); assert.doesNotMatch(db, /바가 /);
  const mc = formReply(formAsk('체스트프레스 머신 어깨 아파요')!, '체스트프레스 머신 어깨 아파요', 'ko').text;
  assert.match(mc, /^체스트프레스 할 때/); assert.match(mc, /의자를 맞추세요/); assert.match(mc, /플로어 프레스로 바꾸세요/);
  // 허리는 그날 멈춘다
  const dl = formReply(formAsk('데드리프트 허리 아파요')!, '데드리프트 허리 아파요', 'ko').text;
  assert.match(dl, /오늘은 이 종목을 여기서 멈추고 글루트 브릿지로 바꾸세요/); assert.match(dl, /허리에 힘이 실리는 다른 종목도 오늘은 가볍게/); assert.doesNotMatch(dl, /다른 운동까지 뺄 필요는/);
  // 집에서 하는 사람에게 머신을 권하지 않는다
  const home = formReply(formAsk('덤벨 벤치프레스 어깨 통증')!, '덤벨 벤치프레스 어깨 통증', 'ko', true).text;
  assert.match(home, /플로어 프레스로 바꾸세요/);
});

test('표 — 모든 칸의 답이 네 언어로 온전하고, 바꿀 종목은 앱 이름 그대로 · 그 부위에 힘이 많이 실리지 않는다', () => {
  const dict = Object.fromEntries((['en', 'ja', 'zh'] as const).map((l) => [l, { ...JSON.parse(readFileSync(`src/i18n/${l}/data.json`, 'utf8')), ...JSON.parse(readFileSync(`src/i18n/${l}/ui.json`, 'utf8')) }]));
  const bad: string[] = [];
  for (const [k, x] of Object.entries(FORM_TABLE.SWAP)) {
    const e = ALL_EX.find((v) => v.n === x.n[0]);
    if (!e) { bad.push(`${k} 앱에 없는 이름`); continue; }
    (['en', 'ja', 'zh'] as const).forEach((l, i) => { if (dict[l][x.n[0]] !== x.n[i + 1]) bad.push(`${k} ${l} ${x.n[i + 1]} ≠ ${dict[l][x.n[0]]}`); });
    if ('home' in x && !e.pl.includes('home')) bad.push(`${k} 집에서 못 함`);
  }
  for (const [fam, js] of Object.entries(FORM_TABLE.TABLE)) for (const [j, row] of Object.entries(js!)) {
    for (const sw of row![1]) { const e = ALL_EX.find((v) => v.n === FORM_TABLE.SWAP[sw].n[0])!; if (loadOn(e.id, j as Joint) === 2) bad.push(`${fam}/${j} → ${sw} 아픈 곳에 힘이 실린다`); }
    for (const l of ['ko', 'en', 'ja', 'zh'] as FormLang[]) for (const home of [false, true]) {
      const r = formReply({ fam, joint: j } as never, '', l, home);
      if (/undefined|null|—|–/.test(r.text + r.warning) || r.text.split('\n').length !== 5 || (l !== 'ko' && /[가-힣]/.test(r.text))) bad.push(`${fam}/${j} ${l}`);
    }
  }
  assert.deepEqual(bad, []);
  // 글 속 '종목과 자세' 는 누르면 그 화면으로 간다
  const q = '스쿼트 할 때 무릎이 아파요';
  for (const l of ['ko', 'en', 'ja', 'zh'] as FormLang[]) {
    const show = (ko: string) => (l === 'ko' ? ko : dict[l][ko] ?? ko);
    assert.ok(placeBits(formReply(formAsk(q)!, q, l).text, show).some((b) => b.to === '/tabs/form'), l);
  }
});

test('이 물음 아래에는 [어깨 피해서] 버튼이 없고, 다음 말에서 어깨를 통째로 빼지 않는다', () => {
  const now = Date.now();
  assert.equal(tuneAsk('인클라인 스미스 벤치프레스 어깨 아픈 이유', now), null);
  assert.deepEqual(tuneAsk('어깨가 아파요', now)?.pain, ['shoulder']);
  assert.equal(routeTurn('그럼 오늘 가슴 뭐 해요?', ['인클라인 스미스 벤치프레스 어깨 아픈 이유']).injury, false);
  assert.equal(routeTurn('그럼 오늘 가슴 뭐 해요?', ['어깨가 아파요']).injury, true);
});

test('"어깨 안 빼도 됨" — 빼던 것을 그만두고 그 메모도 지운다. 묻는 말이면 그대로', () => {
  const r = routeTurn('어깨 안빼도 됨', ['어깨가 아파요']);
  assert.deepEqual([r.intent, r.injury, r.healed], ['workout', false, ['어깨']]);
  const notes = [{ t: '무릎이 아프다고 함', at: '2027-01-01' }, { t: '어깨가 아프다고 함', at: '2027-01-01' }];
  assert.deepEqual(healedNotes(notes, r.healed), [2]);
  assert.equal(memoryInjury([notes[1]]), true);
  for (const q of ['빼지 마세요', '뺄 필요까진 없어요', "you don't have to remove it"]) assert.equal(routeTurn(q, ['어깨가 아파요']).injury, false, q);
  for (const q of ['어깨 안 빼도 돼요?', '안 빼도 될까요?', '그럼 뭐 해요']) assert.equal(routeTurn(q, ['어깨가 아파요']).injury, true, q);
  // 아픈 이야기가 없던 대화의 비슷한 말은 건드리지 않는다
  assert.equal(routeTurn("don't drop the weight", []).healed, undefined);
  assert.equal(routeTurn('밥은 빼지 말라고 하던데', []).healed, undefined);
});
