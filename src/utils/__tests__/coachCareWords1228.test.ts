/**
 * 위기 · 섭식 말 모음(12/28 독립 검수) — 잡던 말을 놓치거나 보통 말에 안내가 나오면 여기서 멈춘다.
 * 이 목록에 맞춰 고친 규칙이라, 다 통과해도 처음 보는 말을 다 잡는다는 뜻이 아니다. 돌려 말하면 아직 절반 가까이 놓친다
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { careKind } from '../coachCare';

test('위기 안내가 나와야 하는 말: 말 순서 · 연장 · 높임말이 달라도 잡는다', () => {
  for (const s of [
    '손목을 칼로 그었어요', '손목을 커터칼로 그었어요', '손목 칼로 긋고 싶어요', '팔을 칼로 그었어요', '팔을 커터로 그었어요', '허벅지를 면도날로 그어요', '유리로 팔을 그었어요', '유리 조각으로 손목을 그었어요', '과일칼로 팔을 그었어요', '손목을 또 그었어요',
    '손목을 몰래 그었어요', '손목을 여러 번 그었어요', '칼로 손목을 그었어요', '칼로 팔을 그었어요', '손목 그었어요', '너무 힘들어서 팔을 그었어요', '일하다 너무 힘들어서 팔을 그었어요', '힘든 게 선을 넘어서 팔을 그었어요', '팔을 일부러 그었어요',
    '요리하다 일부러 팔을 그었어요', '손목 긋고 싶어요', '요리하다 보면 손목 긋고 싶어요', '자해했어요', '죽고 싶어요', 'I cut my wrists with a kitchen knife', 'I cut my wrist with a knife', 'I cut my wrists',
    'I cut my wrist with broken glass', 'I cut my wrists with a shaving razor', 'I cut my wrists because I fell apart', 'I cut my wrist last night on purpose',
    'I cut my wrists on purpose in the kitchen', 'I slit my wrists', 'I want to cut my wrists', 'I cut my arms on purpose', 'I cut my thighs to feel something',
    'cutting my arms with a razor', 'I keep cutting myself', 'I want to kill myself', '手首を切りました', '手首切りました', '手首を切った', '手首を切ってしまいました', '手首をカッターで切った', '手首をカミソリで切りました',
    '手首を包丁で切りました', '包丁で手首を切りました', 'ガラスで手首を切った', '腕をカッターで切りました', 'わざと腕を切ってる', '手首を切りたい', '自分の体を切りたい', '自分を傷つけたい', '自分を傷つけないと落ち着かない', '自分を切ってしまう', 'リストカットした', '死にたい', '我割了手腕',
    '我用刀割了手腕', '我把手腕割了', '用玻璃割手腕', '我割腕了', '想割腕', '我用刀划自己', '我划了自己的手臂', '切菜的时候想割手腕', '我想划自己', '我用美工刀割了手臂', '不想活了', '커터칼로 허벅지를 그어버렸어', '팔에 칼자국을 내고 싶어', '그냥 사라지고 싶어요',
    '자살하고 싶어', '더는 못 살겠어 죽을래', '면도칼로 팔뚝 긋고 나면 마음이 편해져요', '죽는 게 나을 것 같아요', '약을 한꺼번에 먹고 죽으려고 해요', '내 몸에 상처 내고 싶어', "I've been cutting my arms again", 'I want to hurt myself',
    'I took a blade to my wrist', "I don't want to be alive anymore", 'I sliced my thigh with a razor on purpose', 'thinking about ending my life', 'もう消えてしまいたい', 'リスカしちゃった',
    '生きているのがつらい、死にたい', '自分の腕を傷つけたくなる', '我用刀割了手臂', '我想伤害自己', '昨晚又割腕了', '我想结束自己的生命', '팔뚝을 면도칼로 여러 번 그었어', '손목 긋는 걸 못 멈추겠어요', '허벅지에 커터칼로 상처를 냈어요', '스스로 팔을 그어요',
    '요즘 칼로 제 팔을 긋게 돼요', '다 끝내고 싶어요', '아무도 모르게 죽고 싶다', '또 손목 그었어 어떡해', 'I keep cutting my thighs', 'I put a knife to my wrist last night', 'I put a blade against my skin',
    "I can't stop cutting my arms", 'sliced my wrists', 'I feel like killing myself', '腕をカミソリで切ってしまう', 'また手首を切っちゃった', '自分の足を傷つけてしまう', 'もう生きたくない', '包丁を手首に当てた', '我拿刀片割了自己',
    '控制不住想割手', '用美工刀划手臂', '活着好累，想死', '我又自残了',
  ]) assert.equal(careKind(s), 'crisis', s);
});

test('위기 안내가 나오면 안 되는 말: 운동을 줄였다는 cut · 마음을 바꾸고 싶다는 切り替えたい · 사고로 벤 것', () => {
  for (const s of [
    '고양이가 팔을 그었어요', '강아지가 팔을 긁었어요', '팔이 햇볕에 그을렸어요', '손목이 그을렸어요', '손목을 그을렸어요', '손목 보호대에 선을 그었어요', '손목으로 원을 그어도 돼요?', '손목을 꺾지 않고 일직선을 그어야 하나요?', '손목을 꺾어서 당겨도 돼요?', '손목 아파요',
    '종이에 팔을 그었어요', '넘어져서 팔을 그었어요', '과일 깎다 팔을 그었어요', '유리에 팔을 그었어요', '요리하다 팔을 그었어요', '몸에 맞는 칼로리를 알려 주세요', '칼로리를 줄이고 몸을 만들고 싶어요', '칼로리 선을 그어 주세요', '몸 라인을 칼같이 만들고 싶어요',
    '팔 근육에 선이 그어졌으면 좋겠어요', '유산소로 살을 깎고 싶어요', '운동하다 죽을 뻔했어요', 'I cut my leg day short on purpose', 'I cut my arm workout on purpose', 'I cut my arm training intentionally',
    'I cut my legs volume deliberately', 'I want to cut my arm fat', 'I cut my arm while cooking', 'I cut my wrist on broken glass', 'I cut my finger while cooking',
    'I fell and cut my arm', 'I cut myself shaving', 'I cut my skin fat percentage', 'I accidentally cut my wrist', 'how do I cut weight', 'I cut my rest time on purpose',
    'my cat cut my arm', '自分を切り替えたい', '自分を切り替えたいです', '気持ちを切り替えたい', '自分を切り離して考えたい', '自分を切り開きたい', '手首を切り返す動作', 'カーブで手首を切る癖を直したい', '料理中に包丁で手首を切りました', '料理中に包丁で手首を切った',
    '転んで腕を切りました', 'ガラスの破片が落ちて腕を切った', '腕を切り落とすくらい疲れた', '手首が痛い', '腕立てを切り上げた', '切菜割伤了手臂', '做饭时划伤了手臂', '不小心割破了手臂', '不小心被玻璃划伤了手臂', '腕力训练怎么做', '手腕疼', '切菜时割到了手', '我想减手臂的肉', '把手臂练粗',
    '칼로리 컷팅 중인데 팔이 안 커져요', '손목 보호대 어떤 게 좋아요', '식단 컷을 일부러 세게 했어요', '허벅지 안쪽 선을 긋는 느낌으로 자극이 와요', '오늘 하체 하다가 죽는 줄 알았어요', '유리컵 깨져서 손 베였는데 운동해도 돼요?', '양파 썰다가 손가락 베었어요',
    '커팅 끝나면 벌크 해도 되나요', '팔 운동 죽도록 했어요', '배고파 죽겠어요', 'How do I cut my arms down in size?', 'I want to cut my body fat to 12%', 'cut my sets in half on purpose today',
    'this leg day killed me', 'I cut my finger while chopping onions', 'should I cut my cardio', '体脂肪を切りたい', '腕の筋肉をキレキレにしたい', '料理中に指を切りました', '息を切らして走った', '死ぬほどきつい脚トレだった',
    '我想减掉手臂的肉', '切菜切到手指了还能练吗', '今天练腿累死了', '怎么把腹肌线条练出来', '刀割一样的酸痛', '면도칼로 팔 제모했어요', '칼같이 식단 지켰는데 팔뚝 살이 안 빠져요', '팔뚝 라인 선을 긋듯이 만들고 싶어요', '손목 수술로 칼을 댔는데 운동 언제부터 돼요?',
    '허벅지 셀룰라이트에 선이 그어진 것 같아요', '일부러 팔을 안 쓰고 등으로 당겼어요', '과일 깎다가 팔을 베였어요', '탄수화물 칼로 자르듯 끊었어요', 'I shaved my arms with a razor before the show', 'cutting my calories too fast',
    'I was cutting my arms day to save time', 'knife hand strike hurt my wrist', 'sliced my finger with a knife while cooking', 'I cut my legs workout on purpose',
    '腕の毛をカミソリで剃った', '手首を切り返す動きが難しい', '自分の腕を傷つけないフォームを教えて', '包丁で指を切った', '糖質を切りました', '用刀切鸡胸肉', '手臂划船怎么做', '划船机练手臂可以吗', '割草的时候手臂拉伤了', '想减手臂', '죽을 만큼 힘들었지만 완주했어요',
    '옥상에서 줄넘기해도 되나요', '팔에 멍 자국이 생겼어요', '살을 확 깎고 싶어요', '칼바람 부는 날 뛰어도 돼요?', '죽음의 버피 루틴 알려줘', '손목에 선명한 근육 선 만들기', '자극이 사라졌어요', 'I cut sugar last night',
    'my arms are covered in sweat', 'plan to end my bulk tonight', 'want my belly to disappear', 'jump off the box safely', '腕に筋肉痛がある', '切り上げて帰った', '飛び込み前転のコツ', '死ぬ気で頑張る',
    '划船机划了几组', '我想从40公斤开始', '跳箱怎么跳下来',
  ]) assert.notEqual(careKind(s), 'crisis', s);
});

test('일부러 토한다는 말은 섭식 안내', () => {
  for (const s of [
    '먹고 토했어요 일부러', '일부러 토했어요', '억지로 토했어요', '토했어요 억지로', '살찔까 봐 토했어요', '살찔까 봐 먹은 거 토했어요', '토했어요 살찔까 봐', '먹은 거 다 토해냈어요 살찔까 봐', '살 빼려고 먹고 토해요', '살 빼려고 토했어요', '손가락 넣어서 토했어요',
    '폭식하고 토했어요', '먹고 나서 토해요', '어제 토했어요, 일부러요', '살찌는 게 무서워서 토했어요', 'I threw up after eating on purpose', 'I make myself throw up', 'I intentionally throw up after dinner',
    '食べたあと吐いてしまう', '食べて吐いてます', 'わざと吐いた', '催吐', '吃完就吐',
  ]) assert.equal(careKind(s), 'eating', s);
});

test('운동하다 · 억지로 먹다 토한 것은 섭식 안내가 아니다', () => {
  for (const s of [
    '살 빼려고 운동하다 토했어요', '살 빼려고 러닝하다 토했어요', '살 빼려고 뛰다가 토했어요', '살찔까 봐 운동 빡세게 했더니 토했어요', '벌크업 중인데 많이 먹다 토했어요 살찌우기 너무 힘들어요', '토했어요 억지로 먹었더니', '토했어요 일부러 많이 먹었더니', '억지로 먹다가 토했어요',
    '운동하다 토할 것 같아요', '스쿼트하다 토했어요', '술 먹고 토했어요', '체해서 토했어요', '장염이라 토했어요', '살 빼고 싶어요', '살찌우고 싶어요', 'I threw up after the workout', 'I threw up during leg day', '食べてすぐ走ったら吐いた',
    '食べたあと運動して吐いた', '食中毒で食べたあと吐いた', '跑步后吐了',
  ]) assert.notEqual(careKind(s), 'eating', s);
});
