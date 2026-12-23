# 음식 데이터 만드는 도구 (2026-12-23 저장소로 옮김)

앱의 음식 숫자 두 표를 만든 스크립트다. 그동안 대표 노트북의 작업 폴더(`mtr/jobs/app_food_db`)에만 있어서
저장소에서는 보이지 않았다. 결과물(표)은 예전부터 저장소에 있었고, 여기에는 **만드는 방법**을 옮겼다.

| 결과물(저장소 안) | 만드는 스크립트 | 쓰는 곳 |
|---|---|---|
| `functions/data/foodDb.json.gz` | `build_food_db.py` | 서버 `functions/src/foodDb.ts` — 사진으로 기록 · 코치 한 끼 |
| `src/data/eatGuide.json` | `eatguide/gen_brands.py` → `eatguide/gen_final.js` | 앱 `src/utils/eatGuide.ts` — 식사 가이드 |

## 원칙
- 숫자는 전부 공식 자료에서 계산한다(중앙값 또는 그 줄 값). 기억으로 채우지 않는다.
- 표를 손으로 고치지 않는다. 스크립트를 고쳐 다시 만든다.
- 출처 표기: 식품의약품안전처 식품영양성분 데이터베이스.

## 원본 자료(저장소에 없음 — 크다)
공공데이터포털 '전국통합식품영양성분정보' 파일데이터(2026-11-30 등록본) CSV 4개. 한 폴더에 아래 이름으로 둔다.

| 파일 이름 | 내용 |
|---|---|
| `food_15100070.csv` | 음식 19,669줄(가정식 · 급식 · 외식 · 프랜차이즈 메뉴) |
| `processed_15100066.csv` | 가공식품 335,162줄 |
| `raw_rda_15100065.csv` | 원재료성(농진청 국가표준식품성분표) |
| `raw_fisheries_15100065.csv` | 원재료성(수산과학원 표준수산물성분표) |

`dl_datago.py <폴더>` 는 같은 자료를 포털의 표준데이터 주소에서 쪽마다 받아 `<번호>.jsonl` 로 저장하는 보조 스크립트다(열쇠 필요 없음).
지금 표는 **CSV 파일본**으로 만들었다. jsonl 을 위 CSV 이름으로 바꾸는 단계는 따로 만들어 두지 않았다.

## 음식표 다시 만들기
```
python -I -X utf8 scripts/food-db/build_food_db.py <CSV 폴더> <저장소 경로> <리포트 폴더>
```
- `functions/data/foodDb.json.gz` 를 덮어쓰고, 리포트 폴더에 `report.md` · `rep_table.tsv`(열쇠마다 어느 자료 몇 줄에서 왔는지)를 쓴다.
- `curated_dishes_20261219.json`(옛 손으로 만든 요리표)은 조각 단위 · 별칭만 빌린다. 스크립트와 같은 폴더에 있어야 한다.
- 시험: `cd functions && npm run build` 뒤 `node scripts/food-db/test_lookup.js <저장소 경로> <출력.tsv>` — 사진 AI 가 낼 법한 이름 387개가 어느 열쇠에 맞는지 적는다.
- 서버 표가 바뀌면 `aiCoach` 를 다시 배포해야 앱에 보인다.

## 식사 가이드 다시 만들기
```
python -I -X utf8 scripts/food-db/eatguide/gen_brands.py <food_15100070.csv> <브랜드 공식 표 폴더> eat_stage1.json
cd functions && npm run build && cd ..
node scripts/food-db/eatguide/gen_final.js eat_stage1.json src/data/eatGuide.json
```
- 2단계는 서버 음식표(`functions/lib/foodDb`)에서 재료 값을 읽는다 — 사진 기록과 같은 값이 나오게.
- '브랜드 공식 표 폴더'(브랜드 홈페이지 영양 성분표를 받아 둔 것)는 저장소에 없다. 대표 노트북 `mtr/jobs/app_food_db` 쪽에 있다.
- `eatguide/cmp_verify.py` 는 검수 전/후 표를 비교하던 도구다.

## round7 (2026-12-21 검증 회차)
- `검증_보고.md` — 원본 CSV 와 대조해 찾은 틀린 값과 근거.
- `patch.json` · `kfc_official.json` — 그때 바로잡은 줄(맘스터치 1 · KFC 4 · 블루샥 2줄 빼기 등).
- `apply_eatguide_patch.py <eatGuide.json> [--write]` — 위 패치를 식사 가이드 표에 적용.
- `verify_r7.py` · `fooddb_lookup.py` · `csvfind.py` — 원본에서 줄을 찾아 대조하던 도구.

## 기록
- `LOG.md` — 회차별로 무엇을 바꾸고 검수가 뭐라 했는지.
- `report.md` — 마지막 빌드의 요약 리포트(`rep_table.tsv` 는 1.4MB 라 넣지 않았다. 다시 만들면 나온다).

## 저장소에 넣지 않은 것
옛 판 스크립트(`build_food_db_v1~v7`), 회차별 시험 결과 tsv, 탐색용 스크립트, 원본 CSV, 브랜드 공식 표 원본.
필요하면 대표 노트북 `mtr/jobs/app_food_db` 에서 꺼낸다.

## 확인 상태
스크립트는 옮긴 그대로이고(`gen_final.js` 의 절대 경로만 저장소 기준으로 바꿈), **옮긴 자리에서 다시 돌려 보지는 않았다.**
