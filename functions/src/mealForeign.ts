/**
 * 글로 적기 — 영어 · 일본어 · 중국어로 적은 음식과 양(2026-12-25 엣지 점검, AI 없음).
 *
 * 전에는 식품표에 있는 외국어 이름 40여 개만 맞고 양 말을 못 읽어 "2 eggs" · "卵2個"가 계란 1개로 적혔고,
 * パン · ラーメン · 炒饭 · 披萨 같은 흔한 음식이 '식품표에 없는 음식'이었다.
 * 여기는 이름을 '이미 표에 있는 한국어 음식'으로 잇고 양 말을 한국어 단위로 바꿀 뿐이다 — 새 음식 · 새 숫자를 만들지 않는다.
 * 화면에 보이는 이름은 회원이 적은 말 그대로다. 이은 이름이 표에 있는지는 테스트(dietForeign1225)가 본다.
 */
import type { Qty } from './mealQty';

/** [표의 음식, 영어(소문자 · 단수), 일본어, 중국어] — '|' 로 여러 말 */
export const FOREIGN: [string, string, string, string][] = [
  // 밥 · 면 · 빵
  ['밥', 'rice|white rice|cooked rice|steamed rice', 'ご飯|ごはん|白米|白ご飯|白ごはん|ライス', '米饭|白米饭|白饭|饭'],
  ['현미밥', 'brown rice', '玄米|玄米ご飯|玄米ごはん', '糙米饭|糙米'],
  ['볶음밥', 'fried rice|egg fried rice', 'チャーハン|炒飯|焼き飯', '炒饭|蛋炒饭'],
  ['비빔밥', 'bibimbap', 'ビビンバ', '拌饭|石锅拌饭'],
  ['김밥', 'gimbap|kimbap', 'キンパ|キンパプ|海苔巻き', '紫菜包饭'],
  ['삼각김밥', 'onigiri|rice ball', 'おにぎり|おむすび', '饭团'],
  ['초밥', 'sushi|nigiri', '寿司|お寿司|すし|にぎり寿司', '寿司'],
  ['죽', 'porridge|rice porridge|congee', 'おかゆ|お粥|粥', '粥|白粥|稀饭'],
  ['카레라이스', 'curry|curry rice|curry and rice', 'カレー|カレーライス', '咖喱饭|咖喱'],
  ['오므라이스', 'omurice|omelette rice', 'オムライス', '蛋包饭'],
  ['규동', 'gyudon|beef bowl', '牛丼', '牛肉饭|牛丼'],
  ['닭고기덮밥', 'chicken bowl|oyakodon', '親子丼', '亲子丼|鸡肉饭'],
  ['라면', 'instant noodle|ramen noodle', 'インスタントラーメン|袋麺', '方便面|泡面'],
  ['라멘', 'ramen', 'ラーメン|らーめん|拉麺', '拉面|日式拉面'],
  ['컵라면', 'cup noodle|cup ramen', 'カップ麺|カップラーメン|カップヌードル', '杯面|桶面'],
  ['우동', 'udon|udon noodle', 'うどん', '乌冬面|乌冬'],
  ['메밀소바', 'soba|buckwheat noodle', 'そば|蕎麦|ざるそば', '荞麦面'],
  ['쌀국수', 'pho|rice noodle|vietnamese noodle soup', 'フォー', '越南河粉|河粉|米粉'],
  ['칼국수', 'noodle soup|noodle|chicken noodle soup', '麺|にゅうめん', '面条|面|汤面|挂面'],
  ['짜장면', 'jajangmyeon|black bean noodle', 'ジャージャー麺|ジャージャー麵', '炸酱面'],
  ['짬뽕', 'jjamppong|spicy seafood noodle soup', 'ちゃんぽん', '海鲜面|炒码面'],
  ['야끼소바', 'yakisoba|fried noodle|stir fried noodle|chow mein|lo mein', '焼きそば|やきそば', '炒面'],
  ['파스타', 'pasta|noodle pasta|penne|macaroni', 'パスタ', '意面|意大利面|通心粉'],
  ['스파게티', 'spaghetti', 'スパゲッティ|スパゲティ', '意大利面条'],
  ['식빵', 'bread|toast|sliced bread|white bread|whole wheat bread|slice of bread', '食パン|トースト', '吐司|面包片|土司|全麦面包'],
  ['빵', 'bun|roll|bread roll|pastry', 'パン|菓子パン|ロールパン', '面包'],
  ['난', 'pita|pita bread|pitta|pitta bread|flatbread', 'ピタパン', '皮塔饼'],
  ['고구마튀김', 'sweet potato fry', 'さつまいもフライ', '炸红薯条'],
  ['베이글', 'bagel', 'ベーグル', '贝果'],
  ['크로와상', 'croissant', 'クロワッサン', '可颂|牛角包'],
  ['팬케이크', 'pancake|hotcake', 'パンケーキ|ホットケーキ', '松饼|煎饼'],
  ['와플', 'waffle', 'ワッフル', '华夫饼'],
  ['오트밀', 'oatmeal|oat|rolled oat|porridge oat|overnight oat', 'オートミール|オーツ', '燕麦|燕麦片|麦片'],
  ['시리얼', 'cereal|cornflake|corn flake|breakfast cereal', 'シリアル|コーンフレーク', '谷物麦片|玉米片|早餐麦片'],
  ['그래놀라', 'granola|muesli', 'グラノーラ|フルグラ', '格兰诺拉麦片|格兰诺拉'],
  ['떡', 'rice cake|mochi', '餅|お餅|もち', '年糕'],
  ['떡볶이', 'tteokbokki|topokki', 'トッポギ|トッポッキ', '炒年糕|辣炒年糕'],
  // 고기 · 생선 · 알 · 콩
  ['닭가슴살', 'chicken breast|grilled chicken breast|chicken|grilled chicken|cooked chicken|chicken fillet', '鶏むね肉|鶏胸肉|鶏むね|むね肉|サラダチキン|鶏ささみ|ささみ', '鸡胸肉|鸡胸|鸡小胸'],
  ['닭다리살', 'chicken thigh|chicken leg|drumstick|chicken drumstick', '鶏もも肉|鶏もも|鶏肉|チキン', '鸡腿肉|鸡腿|鸡肉'],
  ['버팔로윙', 'chicken wing|buffalo wing|wing', '手羽先|手羽元', '鸡翅|烤鸡翅'],
  ['후라이드치킨', 'fried chicken|chicken tender|chicken strip', 'フライドチキン', '炸鸡|炸鸡腿|炸鸡翅'],
  ['치킨너겟', 'chicken nugget|nugget', 'チキンナゲット|ナゲット', '鸡块|麦乐鸡'],
  ['닭강정', 'karaage|popcorn chicken', '唐揚げ|から揚げ|からあげ|鶏の唐揚げ', '唐扬鸡块|日式炸鸡'],
  ['소고기', 'beef|ground beef|lean beef', '牛肉|赤身|牛赤身', '牛肉|瘦牛肉'],
  ['스테이크', 'steak|beef steak|ribeye|sirloin|sirloin steak|ribeye steak', 'ステーキ|牛ステーキ', '牛排'],
  ['함박스테이크', 'hamburg steak|hamburger steak|meatloaf|salisbury steak', 'ハンバーグ', '汉堡肉|汉堡排'],
  ['불고기', 'bulgogi', 'プルコギ|焼肉|焼き肉', '韩式烤肉|烤肉'],
  ['돼지고기', 'pork|pork loin|pork chop|lean pork', '豚肉|豚ロース|豚ヒレ', '猪肉|瘦肉|猪里脊'],
  ['삼겹살', 'pork belly|samgyeopsal', '豚バラ|豚バラ肉|サムギョプサル', '五花肉|红烧肉'],
  ['제육볶음', 'spicy pork|stir fried pork', '豚キムチ|生姜焼き|豚の生姜焼き', '辣炒猪肉|回锅肉'],
  ['탕수육', 'sweet and sour pork|sweet sour pork', '酢豚', '糖醋里脊|糖醋肉|咕咾肉'],
  ['돈가스', 'pork cutlet|tonkatsu|schnitzel|katsu', 'とんかつ|トンカツ|豚カツ|カツ', '炸猪排|猪排'],
  ['베이컨', 'bacon', 'ベーコン', '培根'],
  ['소시지', 'sausage|frankfurter', 'ソーセージ|ウインナー|ウィンナー', '香肠|火腿肠|烤肠'],
  ['슬라이스햄', 'ham|sliced ham|deli ham', 'ハム|ロースハム', '火腿|火腿片'],
  ['스팸클래식', 'spam|luncheon meat', 'スパム|ランチョンミート', '午餐肉'],
  ['연어', 'salmon|smoked salmon|raw salmon', 'サーモン|鮭', '三文鱼|鲑鱼'],
  ['연어구이', 'grilled salmon|baked salmon|cooked salmon', '焼き鮭|鮭の塩焼き', '烤三文鱼|煎三文鱼'],
  ['고등어구이', 'mackerel|grilled mackerel', 'サバ|さば|鯖|サバの塩焼き|焼き魚', '鲭鱼|烤鱼'],
  ['참치캔', 'tuna|canned tuna|can of tuna|tuna can', 'ツナ|ツナ缶|シーチキン', '金枪鱼|金枪鱼罐头|吞拿鱼'],
  ['회', 'sashimi', '刺身|お刺身', '刺身|生鱼片'],
  ['새우', 'shrimp|prawn', 'エビ|えび|海老', '虾|虾仁|大虾'],
  ['계란', 'egg|raw egg|large egg', '卵|たまご|玉子', '鸡蛋|蛋'],
  ['삶은 계란', 'boiled egg|hard boiled egg|soft boiled egg|poached egg', 'ゆで卵|ゆでたまご|茹で卵', '水煮蛋|煮鸡蛋|白煮蛋|茶叶蛋'],
  ['계란후라이', 'fried egg|sunny side up|sunny side up egg', '目玉焼き|目玉焼', '煎蛋|荷包蛋|煎鸡蛋'],
  ['스크램블드에그', 'scrambled egg', 'スクランブルエッグ|炒り卵', '炒蛋|炒鸡蛋'],
  ['토마토계란볶음', 'tomato egg|tomato and egg', 'トマトと卵の炒め物', '番茄炒蛋|西红柿炒鸡蛋|西红柿炒蛋|番茄鸡蛋'],
  ['계란말이', 'rolled omelette|omelette|omelet', '卵焼き|玉子焼き|だし巻き卵|オムレツ', '玉子烧|鸡蛋卷|煎蛋卷'],
  ['두부', 'tofu|bean curd', '豆腐|冷奴|木綿豆腐|絹豆腐', '豆腐|老豆腐|嫩豆腐'],
  // 국 · 찌개 · 반찬
  ['된장국', 'miso soup|soybean paste soup', '味噌汁|みそ汁|お味噌汁', '味噌汤|酱汤'],
  ['미역국', 'seaweed soup', 'わかめスープ', '海带汤|紫菜汤'],
  ['국', 'soup|vegetable soup|broth', 'スープ|野菜スープ|お吸い物', '汤|蔬菜汤|清汤'],
  ['김치찌개', 'kimchi stew|kimchi jjigae|kimchi soup', 'キムチチゲ|キムチ鍋', '泡菜汤|泡菜锅|辛奇汤'],
  ['된장찌개', 'soybean paste stew|doenjang jjigae', 'テンジャンチゲ', '大酱汤'],
  ['순두부찌개', 'soft tofu stew|sundubu|sundubu jjigae', 'スンドゥブ|スンドゥブチゲ', '嫩豆腐汤'],
  ['마라탕', 'malatang', '麻辣湯|マーラータン', '麻辣烫'],
  ['훠궈', 'hot pot|hotpot', '火鍋', '火锅'],
  ['샤브샤브', 'shabu shabu', 'しゃぶしゃぶ', '涮锅|涮羊肉'],
  ['김치', 'kimchi', 'キムチ', '泡菜|辛奇|辣白菜'],
  ['나물', 'cooked vegetable|sauteed vegetable|stir fried vegetable|steamed vegetable', 'おひたし|ナムル|野菜炒め', '炒青菜|青菜|炒蔬菜'],
  ['샐러드', 'salad|green salad|garden salad|caesar salad', 'サラダ|野菜サラダ', '沙拉|蔬菜沙拉'],
  ['쌈채소', 'lettuce|vegetable|raw vegetable|spinach|leafy green', 'レタス|野菜|生野菜', '生菜|蔬菜|菠菜'],
  // 분식 · 패스트푸드 · 만두
  ['만두', 'dumpling|gyoza|potsticker|mandu', '餃子|ギョーザ|ぎょうざ|焼き餃子', '饺子|水饺|蒸饺|煎饺|锅贴'],
  ['찐빵', 'steamed bun', '中華まん|あんまん', '馒头'],
  ['고기만두', 'pork bun|bao', '肉まん|豚まん', '包子|肉包子|肉包'],
  ['햄버거', 'hamburger|burger|beef burger', 'ハンバーガー|バーガー', '汉堡|汉堡包'],
  ['치즈버거', 'cheeseburger|cheese burger', 'チーズバーガー', '芝士汉堡|吉士汉堡'],
  ['샌드위치', 'sandwich|sub|sub sandwich|club sandwich|blt', 'サンドイッチ|サンド', '三明治'],
  ['핫도그', 'hot dog|corn dog', 'ホットドッグ', '热狗'],
  ['피자', 'pizza|slice of pizza|pepperoni pizza', 'ピザ', '披萨|比萨'],
  ['감자튀김', 'french fry|fry|chip and dip|potato wedge', 'フライドポテト|ポテト', '薯条'],
  ['부리또', 'burrito', 'ブリトー', '墨西哥卷饼|卷饼'],
  // 과일 · 채소 · 뿌리
  ['바나나', 'banana', 'バナナ', '香蕉'],
  ['사과', 'apple', 'りんご|リンゴ|林檎', '苹果'],
  ['오렌지', 'orange', 'オレンジ', '橙子|橙'],
  ['귤', 'tangerine|mandarin|clementine', 'みかん|ミカン', '橘子|桔子'],
  ['딸기', 'strawberry', 'いちご|イチゴ|苺', '草莓'],
  ['블루베리', 'blueberry|berry', 'ブルーベリー', '蓝莓'],
  ['포도', 'grape', 'ぶどう|ブドウ|葡萄', '葡萄'],
  ['수박', 'watermelon', 'スイカ|すいか', '西瓜'],
  ['복숭아', 'peach', '桃|もも', '桃子|桃'],
  ['배', 'pear', '梨', '梨'],
  ['키위', 'kiwi|kiwifruit', 'キウイ|キウイフルーツ', '猕猴桃|奇异果'],
  ['망고', 'mango', 'マンゴー', '芒果'],
  ['파인애플', 'pineapple', 'パイナップル|パイン', '菠萝|凤梨'],
  ['아보카도', 'avocado', 'アボカド', '牛油果|鳄梨'],
  ['토마토', 'tomato', 'トマト', '番茄|西红柿'],
  ['방울토마토', 'cherry tomato|grape tomato', 'ミニトマト|プチトマト', '小番茄|圣女果|小西红柿'],
  ['오이', 'cucumber', 'きゅうり|キュウリ', '黄瓜'],
  ['당근', 'carrot', 'にんじん|ニンジン|人参', '胡萝卜'],
  ['양배추', 'cabbage', 'キャベツ', '卷心菜|包菜|圆白菜'],
  ['브로콜리', 'broccoli', 'ブロッコリー', '西兰花'],
  ['새송이버섯', 'mushroom', 'きのこ|キノコ|しめじ', '蘑菇|香菇'],
  ['옥수수', 'corn|sweet corn|corn on the cob', 'とうもろこし|トウモロコシ|コーン', '玉米'],
  ['감자', 'potato|boiled potato|baked potato|mashed potato', 'じゃがいも|ジャガイモ|じゃが芋', '土豆|马铃薯'],
  ['고구마', 'sweet potato', 'さつまいも|サツマイモ', '红薯|地瓜|番薯'],
  ['군고구마', 'baked sweet potato|roasted sweet potato', '焼き芋|焼きいも', '烤红薯|烤地瓜'],
  ['단호박', 'pumpkin|squash|kabocha', 'かぼちゃ|カボチャ', '南瓜'],
  // 유제품 · 간식
  ['우유', 'milk|whole milk', '牛乳|ミルク', '牛奶|纯牛奶|全脂牛奶'],
  ['저지방우유', 'low fat milk|skim milk|2% milk', '低脂肪乳|低脂肪牛乳|無脂肪牛乳', '低脂牛奶|脱脂牛奶'],
  ['두유', 'soy milk|soymilk', '豆乳', '豆浆|豆奶'],
  ['요거트', 'yogurt|yoghurt', 'ヨーグルト', '酸奶'],
  ['그릭요거트', 'greek yogurt|greek yoghurt', 'ギリシャヨーグルト|オイコス', '希腊酸奶'],
  ['치즈', 'cheese|sliced cheese|cheddar|cheddar cheese|cheese slice', 'チーズ|スライスチーズ', '奶酪|芝士|芝士片'],
  ['버터', 'butter', 'バター', '黄油'],
  ['땅콩버터', 'peanut butter', 'ピーナッツバター', '花生酱'],
  ['프로틴', 'protein|whey|whey protein|protein powder|protein shake', 'プロテイン|ホエイプロテイン', '蛋白粉|乳清蛋白'],
  ['프로틴바', 'protein bar|energy bar', 'プロテインバー', '蛋白棒|能量棒'],
  ['견과류', 'nut|mixed nut|walnut|cashew', 'ナッツ|ミックスナッツ|くるみ', '坚果|混合坚果|核桃|腰果'],
  ['아몬드', 'almond', 'アーモンド', '杏仁|巴旦木'],
  ['땅콩', 'peanut', 'ピーナッツ|落花生', '花生'],
  ['초콜릿', 'chocolate|chocolate bar|dark chocolate', 'チョコ|チョコレート', '巧克力'],
  ['쿠키', 'cookie|biscuit', 'クッキー|ビスケット', '曲奇|饼干'],
  ['과자', 'chip|potato chip|crisp|snack|cracker', 'ポテトチップス|ポテチ|お菓子|スナック|せんべい', '薯片|零食'],
  ['케이크', 'cake|cheesecake', 'ケーキ|ショートケーキ', '蛋糕'],
  ['도넛', 'donut|doughnut', 'ドーナツ', '甜甜圈'],
  ['아이스크림', 'ice cream|gelato', 'アイス|アイスクリーム', '冰淇淋|雪糕|冰激凌'],
  ['젤리', 'gummy|jelly|gummy bear', 'グミ|ゼリー', '软糖|果冻'],
  ['팝콘', 'popcorn', 'ポップコーン', '爆米花'],
  ['꿀', 'honey', 'はちみつ|ハチミツ|蜂蜜', '蜂蜜'],
  ['올리브유', 'olive oil|oil', 'オリーブオイル|油', '橄榄油|油'],
  ['마요네즈', 'mayo|mayonnaise', 'マヨネーズ', '蛋黄酱'],
  ['케첩', 'ketchup', 'ケチャップ', '番茄酱'],
  // 마실 것
  ['물', 'water|sparkling water|mineral water', '水|お水|炭酸水', '水|白开水|矿泉水|气泡水'],
  ['아메리카노', 'coffee|black coffee|americano|iced coffee|espresso|cold brew', 'コーヒー|ブラックコーヒー|アイスコーヒー|珈琲', '咖啡|黑咖啡|美式|美式咖啡|冰美式'],
  ['카페라떼', 'latte|cafe latte|cappuccino|flat white|iced latte', 'カフェラテ|ラテ|カフェオレ|カプチーノ', '拿铁|卡布奇诺'],
  ['녹차', 'tea|green tea|black tea|herbal tea|iced tea', 'お茶|緑茶|麦茶|紅茶|烏龍茶|ウーロン茶', '茶|绿茶|红茶|乌龙茶|茶水'],
  ['버블티', 'bubble tea|boba|milk tea|boba tea', 'タピオカ|タピオカミルクティー|ミルクティー', '奶茶|珍珠奶茶'],
  ['콜라', 'coke|cola|soda|soft drink|coca cola|pepsi', 'コーラ|炭酸飲料', '可乐|可口可乐|汽水'],
  ['제로콜라', 'coke zero|zero coke|diet coke|diet soda|pepsi zero|zero cola', 'コーラゼロ|ゼロコーラ', '零度可乐|无糖可乐|健怡可乐'],
  ['사이다', 'sprite|lemon lime soda', 'サイダー', '雪碧'],
  ['오렌지주스', 'orange juice|juice|fruit juice', 'オレンジジュース|ジュース', '橙汁|果汁'],
  ['스무디', 'smoothie|fruit smoothie', 'スムージー', '奶昔|思慕雪'],
  ['포카리스웨트', 'sports drink|gatorade|powerade', 'ポカリスエット|スポーツドリンク|アクエリアス', '运动饮料|宝矿力'],
  ['에너지드링크', 'energy drink|red bull|monster energy', 'エナジードリンク|レッドブル|モンスター', '红牛|能量饮料|功能饮料'],
  ['맥주', 'beer|lager|draft beer', 'ビール|生ビール', '啤酒'],
  ['소주', 'soju', '焼酎|韓国焼酎', '烧酒'],
  ['적포도주', 'wine|red wine|white wine|glass of wine', 'ワイン|赤ワイン|白ワイン', '红酒|葡萄酒|白葡萄酒'],
  ['위스키', 'whiskey|whisky|vodka|rum|tequila|brandy', 'ウイスキー|ウィスキー|ウォッカ|テキーラ|ブランデー', '威士忌|伏特加|白兰地'],
  // 음식표에 없던 음식(12/25 — engine/moreFoods)
  ['하이볼', 'highball|whisky highball|whiskey highball', 'ハイボール', '嗨棒|威士忌苏打'],
  ['진토닉', 'gin and tonic|gin tonic', 'ジントニック', '金汤力'],
  ['모히또', 'mojito', 'モヒート', '莫吉托'],
  ['무알콜 맥주', 'non alcoholic beer|alcohol free beer', 'ノンアルコールビール|ノンアルビール|ノンアル', '无酒精啤酒'],
  ['매실주', 'plum wine', '梅酒', '梅酒|青梅酒'],
  ['청주', 'sake|rice wine', '日本酒|清酒', '清酒'],
  ['믹스커피', 'coffee mix|instant coffee mix|3 in 1 coffee', 'ミックスコーヒー|コーヒーミックス', '速溶三合一|三合一咖啡'],
  ['카누', 'instant coffee', 'インスタントコーヒー', '速溶咖啡'],
  ['박카스', 'bacchus', 'バッカス', '博佳适'],
  ['전투식량', 'mre|combat ration|military ration|army ration', '戦闘糧食|レーション', '战斗口粮|军粮'],
  ['타코', 'taco', 'タコス', '塔可|墨西哥塔可'],
  ['케밥', 'kebab|kebap|doner|doner kebab|gyro|shawarma', 'ケバブ|ドネルケバブ', '土耳其烤肉|烤肉卷'],
  ['부리또볼', 'burrito bowl|chipotle bowl', 'ブリトーボウル', '卷饼碗'],
  ['텐동', 'tendon|tempura bowl', '天丼', '天妇罗盖饭'],
  ['에그베네딕트', 'eggs benedict|egg benedict', 'エッグベネディクト', '班尼迪克蛋'],
  ['브런치', 'brunch|full breakfast|english breakfast|american breakfast', 'ブランチ', '早午餐'],
  ['피쉬앤칩스', 'fish and chip|fish n chip', 'フィッシュアンドチップス|フィッシュ&チップス', '炸鱼薯条'],
  ['쉬림프박스', 'garlic shrimp|garlic shrimp plate|shrimp box', 'ガーリックシュリンプ', '蒜香虾饭'],
  ['똠얌꿍', 'tom yum|tom yum soup|tom yum goong|tom yum kung', 'トムヤムクン', '冬阴功|冬阴功汤'],
  ['난', 'naan|nan bread|naan bread', 'ナン', '馕|印度烤饼'],
  ['양꼬치', 'lamb skewer|mutton skewer', 'ラム串|羊串', '羊肉串|烤羊肉串'],
  ['닭꼬치', 'chicken skewer|yakitori', '焼き鳥|やきとり', '鸡肉串|烤鸡串'],
  ['크레아틴', 'creatine|creatine monohydrate', 'クレアチン', '肌酸'],
  ['BCAA', 'bcaa|eaa|amino acid', 'アミノ酸', '支链氨基酸'],
  ['게이너', 'mass gainer|weight gainer|gainer', 'ゲイナー|ウエイトゲイナー', '增肌粉'],
  ['운동 부스터', 'pre workout|preworkout', 'プレワークアウト', '氮泵'],
  ['비타민', 'vitamin|multivitamin|vitamin pill|vitamin c|vitamin d', 'ビタミン|マルチビタミン|ビタミン剤', '维生素|复合维生素'],
  ['오메가3', 'omega 3|fish oil', 'オメガ3|フィッシュオイル', '欧米伽3|鱼油'],
  ['유산균', 'probiotic', '乳酸菌', '益生菌'],
  ['잼', 'jam|strawberry jam|jelly jam', 'ジャム|いちごジャム|イチゴジャム', '果酱|草莓酱'],
  ['메이플시럽', 'maple syrup', 'メープルシロップ', '枫糖浆'],
  ['머스타드', 'mustard|honey mustard', 'マスタード|ハニーマスタード', '芥末酱|蜂蜜芥末酱'],
  // 영어 식단에 자주 나오는데 못 읽던 것(12/31, 10명 시뮬레이션: 앱이 짜 준 영어 식단의 두부 · 렌틸 · 시금치가 0kcal)
  ['야채비빔밥', 'vegetable bibimbap|veggie bibimbap', '野菜ビビンバ', '蔬菜拌饭'],
  ['강낭콩', 'black bean|kidney bean|bean|lentil|pinto bean', '豆|レンズ豆|黒豆|いんげん豆', '黑豆|芸豆|扁豆|小扁豆'],
  ['병아리콩', 'chickpea|garbanzo|garbanzo bean|hummus', 'ひよこ豆|フムス', '鹰嘴豆|鹰嘴豆泥'],
  ['에다마메', 'edamame', '枝豆', '毛豆'],
  ['코티지치즈', 'cottage cheese', 'カッテージチーズ', '茅屋奶酪'],
  ['크림치즈', 'cream cheese', 'クリームチーズ', '奶油奶酪|奶油芝士'],
  ['맥앤치즈', 'mac and cheese|macaroni and cheese|mac n cheese', 'マカロニチーズ', '芝士通心粉'],
  ['아보카도 토스트', 'avocado toast', 'アボカドトースト', '牛油果吐司'],
  ['또띠아', 'tortilla|wrap|flour tortilla|corn tortilla', 'トルティーヤ', '玉米饼|墨西哥薄饼'],
  ['대구', 'cod|cod fillet', 'たら|タラ|鱈', '鳕鱼'],
  ['틸라피아', 'tilapia', 'ティラピア', '罗非鱼'],
  ['흰살생선', 'white fish|fish|fish fillet|haddock|halibut', '白身魚', '白肉鱼|鱼'],
  ['시금치나물', 'sauteed spinach|stir fried spinach|cooked spinach|steamed spinach', 'ほうれん草のおひたし|ほうれん草炒め|ほうれん草', '菠菜|炒菠菜'],
  ['블루베리', 'mixed berry|berry mix', 'ミックスベリー', '混合莓果|莓果'],
  ['파프리카', 'bell pepper|red pepper|green pepper', 'パプリカ|ピーマン', '彩椒|甜椒'],
  ['아스파라거스', 'asparagus', 'アスパラガス|アスパラ', '芦笋'],
  ['케일', 'kale', 'ケール', '羽衣甘蓝'],
  ['완두콩', 'pea|green pea', 'グリーンピース', '豌豆'],
  ['자몽', 'grapefruit', 'グレープフルーツ', '西柚|葡萄柚'],
  ['치아씨드', 'chia seed|chia', 'チアシード', '奇亚籽'],
  ['나물', 'mixed vegetable|vegetable mix|green bean', 'ミックスベジタブル', '混合蔬菜|四季豆'],
  ['닭가슴살', 'turkey|turkey breast|sliced turkey', 'ターキー', '火鸡胸肉|火鸡'],
  ['깻잎', 'perilla leaf|perilla', 'エゴマの葉|大葉', '紫苏叶|苏子叶'],
  ['마른오징어', 'dried squid', 'するめ|スルメ', '鱿鱼干|鱿鱼丝'],
  ['건망고', 'dried mango', 'ドライマンゴー', '芒果干'],
  ['항정살', 'pork jowl', '豚トロ|トントロ', '猪颈肉'],
];

const enWord = (w: string) => (/(ss|us|is)$/.test(w) || w.length < 4 ? w : /ies$/.test(w) ? `${w.slice(0, -3)}y` : /(oes|ches|shes|xes)$/.test(w) ? w.slice(0, -2) : w.replace(/s$/, ''));
/** 사전 열쇠 — 영어는 소문자 · 단수 · 띄어쓰기 없이, 한자 · 가나는 그대로 */
const keyOf = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[-'’.]/g, ' ').split(/\s+/).filter(Boolean).map(enWord).join('');

let dict: Map<string, string> | null = null;
function table(): Map<string, string> {
  if (dict) return dict;
  dict = new Map();
  for (const [ko, ...langs] of FOREIGN) for (const l of langs) for (const w of l.split('|')) if (w && !dict.has(keyOf(w))) dict.set(keyOf(w), ko);
  return dict;
}

/** 이름 앞의 꾸밈 — 이름을 못 찾았을 때만 뗀다 */
const EN_ADJ = /^(?:a|an|the|some|of|my|homemade|fresh|plain|cooked|grilled|baked|roasted|steamed|fried|boiled|raw|hot|iced|cold|small|medium|large|big|mini|organic|frozen|spicy|crispy|leftover|(?:extra[- ])?(?:firm|lean)|silken|stir[- ]fried|saut[eé]ed|pan[- ]?(?:seared|fried)|air[- ]fried|seared|poached|smoked|boneless|skinless|canned|(?:low|non|full)[- ]?fat|fat[- ]free|unsweetened|unsalted|salted|toasted|chopped|sliced|diced|shredded|mashed|ripe|whole(?:[- ](?:grain|wheat))?|leafy|marinated)[\s,]+/i;
/** 이름 뒤의 꾸밈 — 'firm tofu, baked' · 'tuna in water' · 'bibimbap without beef' */
const EN_TAILS = /(?:\s*,)?\s+(?:cooked|grilled|baked|roasted|steamed|fried|boiled|raw|saut[eé]ed|drained|chopped|sliced|diced|cubed|toasted|plain|in (?:water|oil|brine)|without\s.+|no\s.+)$/i;
/** 영어 이름은 뒤가 본체 — 이 말로 끝나면 그 음식으로 본다(chicken caesar salad → salad). 뒤가 본체가 아닐 수 있는 말(rice · bar · roll)은 뺐다 */
const EN_HEAD = /^(?:salad|soup|sandwich|burger|hamburger|cheeseburger|pizza|pasta|spaghetti|steak|sushi|juice|coffee|latte|tea|beer|wine|cake|cookie|smoothie|curry|yogurt|cereal|ice cream|donut|noodle|dumpling|burrito|fried rice|fried chicken|protein bar|protein shake)$/;

export function foreignFood(name: string): string | undefined {
  const d = table();
  let n = name.trim();
  for (let i = 0; i < 8 && n; i++) {
    const hit = d.get(keyOf(n));
    if (hit) return hit;
    const t = EN_TAILS.test(n) ? n.replace(EN_TAILS, '') : n.replace(EN_ADJ, '');
    if (t === n) break;
    n = t;
  }
  if (!/^[\x20-\x7e’]+$/.test(name)) return undefined;
  const words = name.toLowerCase().split(/\s+/).filter(Boolean).map(enWord);
  for (let i = 1; i < words.length; i++) {
    const tail = words.slice(i).join(' ');
    if (EN_HEAD.test(tail)) return d.get(keyOf(tail));
  }
  return undefined;
}

// ── 양 ──
const EN_NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, couple: 2, dozen: 12 };
const HAN: Record<string, number> = { 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 半: 0.5 };
/** 무게 · 부피 — g · ml 로 */
const MASS: Record<string, [string, number]> = {
  g: ['g', 1], gram: ['g', 1], grams: ['g', 1], gr: ['g', 1], kg: ['g', 1000], oz: ['g', 28.35], ounce: ['g', 28.35], ounces: ['g', 28.35],
  lb: ['g', 453.6], lbs: ['g', 453.6], pound: ['g', 453.6], pounds: ['g', 453.6], ml: ['ml', 1], cc: ['ml', 1], l: ['ml', 1000], liter: ['ml', 1000], liters: ['ml', 1000], litre: ['ml', 1000],
  'fl oz': ['ml', 29.57], グラム: ['g', 1], キロ: ['g', 1000], ミリ: ['ml', 1], ミリリットル: ['ml', 1], リットル: ['ml', 1000],
  克: ['g', 1], 公斤: ['g', 1000], 千克: ['g', 1000], 斤: ['g', 500], 毫升: ['ml', 1], 升: ['ml', 1000],
};
/** 세는 말 → 한국어 단위. '*' 는 음식에 따라 고른다(unitFor) */
const UNITS: Record<string, string> = {
  bowl: '*bowl', cup: '*cup', glass: '잔', mug: '잔', shot: '잔', slice: '*slice', piece: '*piece', pc: '*piece', can: '캔', bottle: '병', scoop: '스쿱',
  tbsp: '큰술', tablespoon: '큰술', tsp: '작은술', teaspoon: '작은술', serving: '인분', portion: '인분', plate: '접시', handful: '줌', pack: '*pack', packet: '*pack', bag: '봉지', bar: '개', stick: '개', strip: '개',
  個: '개', 個入り: '개', 枚: '*slice', 杯: '*cup', 膳: '공기', 本: '개', 切れ: '*cut', 切: '*cut', 丁: '모', 玉: '개', 匹: '마리', 尾: '마리', 貫: '개', パック: '*pack', 缶: '캔', 袋: '봉지', 皿: '접시', 人前: '인분', 人分: '인분', つ: '개', 粒: '알', スクープ: '스쿱', さじ: '큰술', 大さじ: '큰술', 小さじ: '작은술', コップ: '잔', 瓶: '병', 斤: '*pack',
  个: '개', 個儿: '개', 只: '개', 片: '*slice', 碗: '*bowl', 根: '개', 块: '*piece', 份: '인분', 盒: '*pack', 罐: '캔', 听: '캔', 瓶子: '병', 包: '봉지', 勺: '스쿱', 盘: '접시', 条: '개', 颗: '개', 串: '꼬치', 张: '장', 把: '줌', 杯子: '잔',
};
const DRINK = /(우유|두유|물|아메리카노|라떼|녹차|버블티|콜라|사이다|주스|스무디|스웨트|드링크|맥주|소주|포도주|위스키|커피)$/;
const RICE = /(?<!볶음|비빔|김|초|덮|김밥)밥$|^떡$/;
function unitFor(u: string, food: string): string {
  if (!u.startsWith('*')) return u;
  if (u === '*bowl') return RICE.test(food) ? '공기' : '그릇';
  if (u === '*cup') return DRINK.test(food) ? '잔' : RICE.test(food) ? '공기' : /(라면|라멘|우동|소바|국수|국|탕|찌개|죽|라이스|규동|덮밥)$/.test(food) ? '그릇' : '컵';
  if (u === '*slice') return /(식빵|치즈|햄|베이컨|김)$/.test(food) ? '장' : '조각';
  if (u === '*cut') return /(피자|케이크|식빵|빵)$/.test(food) ? '조각' : '토막';
  if (u === '*piece') return /(피자|치킨|케이크|수박)$/.test(food) ? '조각' : '개';
  return DRINK.test(food) || /(가슴살|두부|낫또|만두)$/.test(food) ? '팩' : '봉지';
}

/** 'glass of milk' — 수를 안 적은 단위는 하나 */
const EN_UNIT_OF = (unit: string) => new RegExp(`^(${unit})(?:\\s+of)?\\s+(\\S.*)$`, 'i');

const num = '\\d+(?:\\.\\d+)?(?:\\s*/\\s*\\d+)?|[½¼¾]';
const enNum = `${num}|${Object.keys(EN_NUM).join('|')}`;
const massRe = Object.keys(MASS).sort((a, b) => b.length - a.length).join('|');
const enUnit = Object.keys(UNITS).filter((k) => /^[a-z]/.test(k)).sort((a, b) => b.length - a.length).join('|');
const cjkUnit = Object.keys(UNITS).filter((k) => !/^[a-z]/.test(k)).sort((a, b) => b.length - a.length).join('|');
const EN_LEAD = new RegExp(`^(?:about\\s+)?(${enNum})(?:\\s+(?:an|a)\\b)?\\s*(?:x\\s+)?(?:(${massRe}|(?:${enUnit})s?|glasses|dishes)\\b\\.?)?\\s*(?:of\\s+)?(\\D.*)$`, 'i');
const EN_TAIL = new RegExp(`^(.*?\\D)[\\s,x×*]*\\b(${enNum})\\s*(${massRe}|(?:${enUnit})s?|glasses)?\\.?$`, 'i');
const EN_ONE = EN_UNIT_OF(enUnit);
const cjkNum = `${num}|[一二两兩三四五六七八九十半]`;
const CJK_LEAD = new RegExp(`^(${cjkNum})\\s*(${cjkUnit}|${massRe})(半)?(?:の|的)?\\s*(\\D.*)$`, 'i');
const CJK_TAIL = new RegExp(`^(.*?\\D)\\s*[x×*]?\\s*(${cjkNum})\\s*(${cjkUnit}|${massRe})?(半)?(?:分)?$`, 'i');

function numberOf(t: string): number {
  const s = t.trim().toLowerCase().replace(/\s+/g, '');
  if (s in EN_NUM) return EN_NUM[s];
  if (s in HAN) return HAN[s];
  const f = { '½': 0.5, '¼': 0.25, '¾': 0.75 }[s];
  if (f) return f;
  const m = /^(\d+(?:\.\d+)?)\/(\d+)$/.exec(s);
  if (m) return Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : NaN;
  return Number(s);
}
function qtyOf(n: string, unit: string | undefined, food: string): Qty | null {
  const v = numberOf(n);
  if (!(v > 0)) return null;
  if (!unit) return v === 0.5 ? { mult: 0.5 } : { num: v, digits: true };
  const u = unit.toLowerCase();
  const m = MASS[u] ?? MASS[unit];
  if (m) return { num: Math.round(v * m[1]), unit: m[0], digits: true };
  const c = UNITS[unit] ?? UNITS[u] ?? UNITS[u.replace(/(sses|shes)$/, (x) => x.slice(0, -2)).replace(/s$/, '')];
  return c ? { num: v, unit: unitFor(c, food), digits: true } : { num: v, digits: true };
}

/** 앞뒤의 먹었다는 말 · 끼니 말 */
function trimSaid(s: string): string {
  return s
    .replace(/^(?:i\s+)?(?:ate|had|drank|have|eat)\s+/i, '').replace(/^(?:for\s+)?(?:breakfast|lunch|dinner|snack)\s*[:\-]\s*/i, '')
    .replace(/\s+(?:for|at)\s+(?:breakfast|lunch|dinner|snack)$/i, '')
    .replace(/^(?:朝ごはん|昼ごはん|夜ごはん|朝食|昼食|夕食|朝|昼|夜)(?:に|は|[:：])\s*/, '').replace(/(?:を)?(?:食べました|食べた|飲みました|飲んだ)$/, '')
    .replace(/^我?(?:早餐|午餐|晚餐|早上|中午|晚上)?(?:吃了|喝了|吃|喝)\s*/, '').replace(/了$/, '')
    .trim();
}

export interface ForeignRead { /** 표에서 찾을 한국어 이름 */ find: string; /** 회원이 적은 이름 */ show: string; qty: Qty | null }

/** 한 음식 — 이름과 양. 사전에 없으면 null */
export function foreignOne(raw: string): ForeignRead | null {
  const s = trimSaid(raw.normalize('NFKC').replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim());
  if (!s || /[가-힣]/.test(s) || !/[a-z぀-ヿ㐀-鿿]/i.test(s)) return null;
  // 글 전체가 사전의 이름이면 그것(cup noodle 의 cup 은 양이 아니다)
  const exact = table().get(keyOf(s));
  if (exact) return { find: exact, show: s, qty: null };
  const whole = foreignFood(s.replace(/(?:並盛り?|普通盛り|小盛り?|中份|小份)$/, ''));
  const tries: [string, string, string | undefined, boolean][] = [];
  const latin = /^[\x20-\x7e½¼¾’×]+$/.test(s);
  let m = (latin ? EN_LEAD : CJK_LEAD).exec(s);
  if (m) tries.push(latin ? [m[3], m[1], m[2], false] : [m[4], m[1], m[2], !!m[3]]);
  if (latin && (m = EN_ONE.exec(s))) tries.push([m[2], '1', m[1], false]);
  m = (latin ? EN_TAIL : CJK_TAIL).exec(s);
  if (m) tries.push([m[1], m[2], m[3], !latin && !!m[4]]);
  if (!latin) { const h = /^(.*?)(?:の)?(?:半分|半个|一半)$/.exec(s); if (h) tries.push([h[1], '半', undefined, false]); }
  if (!latin) { const h = /^(.*?)(大盛り?|特盛り?|大份|大碗)$/.exec(s); if (h) { const find = foreignFood(h[1]); if (find) return { find, show: s, qty: { mult: 1.5, rough: true } }; } }
  for (const [n0, q, u, plusHalf] of tries) {
    const name = n0.trim().replace(/[\s,×*]+$|\s+x$/i, '').replace(/(?<=[぀-ヿ㐀-鿿])[をはがも]$/, '');
    const find = foreignFood(name);
    if (!find) continue;
    const qty = qtyOf(q, u, find);
    if (qty && plusHalf && qty.num) qty.num += 0.5;
    if (qty) return { find, show: name, qty };
  }
  return whole ? { find: whole, show: s, qty: null } : null;
}

const JOIN = /\s+(?:and|with|plus|&|\+)\s+|\s*[&+＋]\s*|(?<=[぀-ヿ㐀-鿿])(?:と|和|配|加|跟)(?=[぀-ヿ㐀-鿿])|[;；/／]/i;
/** 한 줄 → 음식들. 통째로 한 음식이면 하나, 'and · と · 和'로 이은 음식이면 저마다. 하나도 못 읽으면 null, 일부만 읽으면 못 읽은 조각은 글 그대로(missing) */
export function foreignLine(s: string): (ForeignRead | { missing: string })[] | null {
  const one = foreignOne(s);
  if (one) return [one];
  if (/[가-힣]/.test(s)) return null;
  const parts = s.split(JOIN).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const out = parts.map((p) => foreignOne(p) ?? { missing: p });
  return out.some((x) => 'find' in x) ? out : null;
}
