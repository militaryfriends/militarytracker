/* i18n-skip-file */
/**
 * 회원의 말을 다 알아들었나(12/28 다섯 번째 검수, coachTopic.ts 가 쓴다).
 * "이삿짐 나르고 와서 턱걸이는 못 하겠어요" · "스쿼트하면 눈앞이 노래져서 바꾸고 싶어요" — 하루짜리 사정과 몸 이야기는 끝없이 많아 다 적을 수 없다.
 * 거꾸로, 늘 하는 말만 적어 두고 거기 없는 말이 섞이면 '모르는 말'로 본다. 틀려도 잃는 것은 버튼 하나다(글은 그대로 보인다).
 * 그래서 여기에는 **하루 사정이나 몸 상태가 될 수 없는 말만** 넣는다. 순수 함수. 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */

/** 한국어 어절 하나(뒤의 조사 · 끝맺음까지) */
const KO = new RegExp(`^(?:${[
  // 나 · 부르는 말 · 이음말
  '걍|딴(?:거|걸|것|걸로|거로)(?:할래요?|요|도)?|한번|수|수가|수는|보|보고싶어요?|주실|주실수|하자|가능|가능해요|가능한가요|가능할까요|되나여|하나여|해야되나여|좋겠는데요?|좋겠어요|좋겠네요|없던데요?|있던데요?|없더라|있더라|날이네요?|1도',
  '저|전|제|제[가게]|저[는도만]|저한테[는]?|나|난|나[는도만]|내|내가|우리|코치님?|코치야|쌤|선생님|트레이너님?|안녕하세요|안녕|감사합니다|고마워요|네|넵|예|응|아뇨|아니[요면]?|음+|아+|어+|흠+|와|오',
  '오늘[은도]?|이번[에엔]?|어제[는]?|아침[에엔]?|점심[에엔]?|저녁[에엔]?|새벽[에엔]?|밤[에엔]?|매주|주말마다|평일[에엔]?|[월화수목금토일]요일마다|퇴근하고|퇴근후[에]?|출근전[에]?|첫|요즘[은엔도]?|요새[는]?|최근[에엔]*|이제[는]?|아직[도]?|원래[는]?|처음[에엔은부터]*|항상|늘|매번|맨날|매일|다음부터[는]?|다음부턴|다음번부터|이제부터[는]?|앞으로[는]?|앞으론|자꾸|계속|가끔|보통|평소[에엔]?|점점|갈수록|그동안|그때|이때까지|지금|지금까지',
  '근데|그런데|그럼|그러면|그래서|그리고|그래도|그냥|혹시|사실[은]?|솔직히|일단|우선|만약에?|아무래도|아무리|왠지|어쨌든|암튼|아무튼|일부러|괜히|굳이|겨우|간신히|도저히|도무지|도통|통|영|전혀|거의|별로|그닥|그다지|유난|원체|워낙|나름|은근|은근히|의외로|생각보다|아예|이왕|이왕이면|기왕이면|가능하면|되도록|오래|오래전부터|빨리|천천히',
  '진짜[로]?|정말[로]?|너무|되게|엄청|완전|많이|좀|조금|살짝|제일|가장|특히|유독|유난히|잘|더|덜|안|못|다|또|꼭|같은|이런|그런|저런|똑같은|비슷하게|제대로|확실히|차라리',
  '이|그|저|이거|그거|이건|그건|이게|그게|거|걸|게|건|걸로|거로|것으로|걸로는|거라도|쪽으로|쪽이|편이|것|것도|갖고|가지고|갖춘|중|중에[서]?|부터|까지|보다|보다는|하나|하나도|한\\d*|두|세|네|몇|몇개|몇개나|하나밖에|하나만|하나씩|한개|한개도|한개만|두개|두개만|세개|개|개만|개도|개씩|밖에|만|마다|씩|말고도|이외에|외에|저랑|저하고|저한텐|저한테는|나한테|제겐|둘|둘다|셋',
  // 하다 · 되다
  '하|할|할때[마다]*|때|때[는도]?|때마다|하[는면니고]|하는데|하면서|하려[고면는]+|하고|한|한지|한데|했[는던]데?|해|해[도서]|해보[니면고]+|해봤는데|했더니|되[는면고]|돼[서도]?|된|된지|됐는데|되는데|있[는고]|있는데|있어서?|있으면|없[는고]|없는데|없어서?|없이|많[은고]|많은데|많아서?|많이도?|싶[은고]|싶은데|싶어서?|싶으면|싶어요|싶습니다|싶네요|싶거든요|싶은데요|싶긴한데|보여서|보여요|보이는데|보이고|보이게|보이려면|나니|나니까|나서|보니|보니까|보면|봤는데|봤더니|하기|하기가|하기는|하긴|하긴하는데|하던|했었는데|하지만|그렇지만|됩니다|되네요|돼서요|하네요|했네요|하더라고요|되더라고요|있네요|없네요|없더라고요|있더라고요|많더라고요|많네요|많아요|적어요|적은|적어서|커요|커서|큰데|길어서|짧아서',
  // 운동 · 얼마나 했나
  '운동|운동[을은이도]|운동할|운동하[는면고]|운동한|운동한지|운동하는데|헬스|헬스[를는]?|헬스한|헬스한지|웨이트[를]?|무게|무게[를는가]|중량|중량[을은이]|세트|횟수|자세|자세[가는를도]|자극|자극[이은을]|느낌|느낌[이은]|기록|기록[이은을]|힘|힘[이은]|호흡|순서|종목|종목[이은을도]|근육|근육[이은을]|몸|맨몸|맨몸으로|혼자|혼자서|혼자라',
  '\\d+(?:개월|달|주|주일|년|일|kg|키로|킬로|번|세트|회|분|개)?(?:째|차|동안|정도|넘게|전부터|됐는데|인데|이|을|를)?|주\\d회|한달|두달|세달|반년|일년|째|동안|정도|넘게|개월|달|주째|년',
  '초보|초보[라인자는]+데?|입문자?|헬린이|헬린이[라인는]*데?|여자|여자[라인]*데?|남자|남자[라인]*데?',
  // 늘 하는 곳 · 기구 · 붐빔
  '집|집[에은]|집에서|집에서는|집이라|홈트|홈트[라인는]*데?|헬스장|헬스장[에은이]|헬스장에서|헬스장에는|체육관|체육관[에은이]|체육관에는|짐|짐[에은이]|동네|다니는|저희',
  '사람|사람[이은도]|사람들[이은]?|자리|자리[가는도]|줄|줄[이은도]|기구|기구[가는도]|머신|머신[이은도]|바벨|바벨[이은도]|덤벨|덤벨[이은도로만]|랙|랙[이은도]|케이블|케이블[이은도]|벤치|벤치[가는도]|바|바[가는]|스미스머신|스미스머신[이은도]',
  '차|차서|차있어서?|부족해서?|붐벼서?|붐비[고는]|복잡해서?|작아서?|좁아서?|비좁아서?|기다리기|기다려야|해야',
  // 붙어 있던 조사 · 끝맺음
  '[은는이가을를도의에와과만로랑고게지]|으로|이랑|하고|이라|라|이면|면|거나|든지|이든|뿐|뿐이라|밖에는|에서|에는|에서는|까지는|만으로|처럼|이나|나|요|인데요?|이에요|예요|이요|이죠|라서|거든요|네요|는데요|은데요',
  '주세요|주실래요|줄래요|줘요?|주시[면고]|주신|주면|돼요|될까요|되나요|되죠|되겠죠|있어요|있나요|있을까요|있죠|없나요|없을까요|없죠|해요|할까요|하죠|하나요|할래요|할게요|합니다|하겠어요|했어요|좋을까요|좋아요|좋나요|좋죠|나을까요|낫나요|나아요|어때요|어떤가요|뭐예요|뭔가요|뭐죠|거예요|거에요|거죠|건가요|같아요|같은데|같습니다|봐요|보여요|봐주세요|알려|알려주세요|궁금해요|봐|봐줘|봐줘요|봐주실래요|보고|어디|어디[가를에]|어디예요|어디에요|어딘가요|어디죠|누가|누구|부탁해요|부탁드려요|부탁드립니다|돼|되요',
  // 바라는 것
  '안정적인|안정적으로|편한|편하게|간단한|간단하게|간단히|귀찮[가-힣]*|세팅|세팅[이은을]|세팅하는|세팅하기|운동으로|종목으로|거울|위쪽|위쪽[이은을]|아래쪽|아래쪽[이은을]|안쪽|안쪽[이은을]|바깥쪽|바깥쪽[이은을]|뒷|텅|비어|헬스장엔|헬스장은|달째|몇달째|주째|몇주째',
  '대신|대신에|말고|말고는|다른|딴|뭐|뭘|뭐가|어떤|무슨|어떻게|어떨까|왜|언제|얼마나|좋은|좋아하는|싫어하는|쉬운|어려운|힘든|가벼운|키우고|키우려[고면]|키우기|늘리기|바꾸기|빼기|넣기|추가하기|넓히고|늘리고|만들고|만들려[고면]|목표|목표[는가]|위해|위해서|예쁜|예쁘게|큰|크게|넓은|넓게|멋진|멋있게|두껍게|탄탄하게|탄탄한|괜찮은|괜찮을까요|괜찮아요|괜찮나요|맞는|맞을까요|맞나요|효과|효과[가는]|효과적인|도움|도움[이되는]*|스트레스|스트레스[예요받아이에]*|고민이에요|콤플렉스예요|걱정이에요|아쉬워요|아쉬운데|속상해요',
].join('|')})[.,!?~…ㅋㅎㅠㅜ]*$`);

/** 영어 낱말 */
const EN = new Set((`i im ive id ill them they their me my mine we our the a an is are was were am be been being it its thats that this these those there theres here to for of on in at with and or but so if when whenever while then than as from by about into up out
  hey hi hello coach ok okay well um uh honestly actually basically really just kinda kind sort still always never ever every each also too very super pretty quite much many lot lots of maybe please thanks thank you yes yeah yep no nope not
  do does did doing done dont doesnt didnt can could cant cannot couldnt should would will wont have has had havent having get gets got getting go going gonna wanna want wants need needs like love hate feel feels think find seem seems look looks keep keeps let lets make makes give gives try tried trying use used using
  today tonight lately recently usually often sometimes now days weeks months years week month year for past last since ago new beginner newbie started starting start
  gym home people person someone somebody everyone everybody guy guys machine machines rack racks barbell barbells dumbbell dumbbells cable cables bench benches bar equipment spot line wait waiting taken busy crowded packed full used free available
  instead other another alternative alternatives substitute substitutes swap swapping replace replacing replacement change changing switch switching add adding more less bigger wider stronger better best good bad great nice fun easy easier hard harder heavy heavier light lighter different similar same any anything something some else what whats which how why where one ones thing things exercise exercises workout workouts training train move movement movements lift lifts lifting set sets rep reps weight weights form plan routine day days
  part parts rather prefer skip skipping next second third single first own yet anymore enough bit little rest total point areas area muscle muscles group groups body side front rear mid inner outer upper lower left right hand arms legs show shows showing shown looking looked grew grown size shape definition tone toned shredded defined progress progressing results result plateau plateaued recommend recommendation suggest suggestion suggestions advice tips tip help helps should've honest though lol lmao haha tbh ngl imo btw pls plz thx cuz gonna gotta gimme lemme number numbers budge over forward although because since cause due however plus besides besides except apart again already almost barely hardly nothing none nobody anywhere everywhere somewhere whole entire overall general main mainly mostly especially particularly specifically
  one two three four five six seven eight nine ten twelve couple few half dozen scare scares terrify terrifies intimidate intimidates intimidating annoying annoys fix check review compare
  bored boring tired sick stuck struggling struggle struggles scared afraid awkward weird worst least most favorite favourite dislike enjoy stand grow growing build building focus work working works biggest weak weaker lagging behind both only`).split(/\s+/));

/** 일본어 · 중국어 토막 — 지우고 남는 것이 모르는 말이다 */
const JA = /コーチ|先生|すみません|こんにちは|ありがとう(?:ございます)?|はい|いいえ|最近|いつも|毎回|毎日|ずっと|まだ|もう|やっぱり|正直|実は|本当に?|とても|すごく|かなり|ちょっと|少し|なんか|あまり|全然|なかなか|特に|一番|多分|たぶん|あの|えっと|それで|それなら|じゃあ|では|でも|だから|ので|から|けど|けれど|のですが|んですが|ですが|です|ます|でした|ました|私|僕|俺|自分|うち|ジム|家|自宅|宅トレ|筋トレ|トレーニング|運動|人|多い|多くて|混んで(?:い?て)?|埋まって(?:い?て)?|空かなくて|空いてなくて|マシン|器具|バーベル|ダンベル|ベンチ|ラック|ケーブル|スミス|しか|だけ|ない|なくて|なく|ある|あって|いる|いて|初心者|始めて|初めて|続けて|続け|通って|\d+|週間?|[ヶかカケ箇]月|年|回|日|キロ|kg|目|くらい|ぐらい|以上|前|重量|重さ|ロープ|シーテッド|インクライン|デクライン|スタンディング|ライイング|片手|ワイド|ナロー|フォーム|刺激|効[きいか]|試し?|二の腕|腹筋|安定|感覚|筋肉|[大広中小]?[^ぁ-んァ-ヶ\s、。]{0,2}筋|上腕|体|代わり|かわり|他|ほか|別|何|なに|どんな|どう|どれ|いい|良い|好き|嫌い|苦手|楽しい|楽|きつい|きつく|難しい|したい|やりたい|して|する|した|やって|やる|とき|時|たら|なら|って|という|もっと|この|その|あれ|これ|それ|こと|もの|次回|次|今後|今回|今|前から|前|後|方|気|思[いうっ]|感じ|見[えせた]|見|自分|増やし|増え|変え|替え|合[いわうっ]|違[うい]|同じ|種目|部位|回数|セット|メニュー|効果|結果|目標|理想|相談|質問|教えて|お願い|願い|知り|入[れっ]|外し|選[びん]|使[いうっ]|行[くっ]|通[いうっ]|半年|女性|男性|女|男|大丈夫|必要|簡単|普通|基本|本当|以外|代用|おすすめ|オススメ|バリエーション|バランス|サイズ|ボリューム|[はがをにでもとのやへねよかなしてたいくんう]/g;
const ZH = /哈哈+|找不到\s*(?:发力)?的?\s*感觉|找不到\s*发力|找感觉|[臀胸腿腹]部|折磨|试试|试一?下|今天|明明|排不[上到]|轮不到|等不到|等|架|台|凳子?|椅子?|教练|老师|你好|您好|谢谢|请问|麻烦|最近|一直|总是|老是|每次|每天|经常|平时|现在|目前|还是|其实|真的|觉得|感觉|好像|有点|有些|非常|特别|比较|稍微|因为|所以|但是|可是|不过|如果|那么|然后|而且|除了|我们|自己|健身房|家里|在家|器械|机器|杠铃|哑铃|卧推凳|架子|史密斯|绳索|位置|别人|人|排队|占用|占着|新手|小白|女生|男生|开始|已经|练了|锻炼|训练|健身|运动|动作|粗绳|坐姿|站姿|上斜|下斜|单臂|俯身|仰卧|宽握|窄握|重量|姿势|发力|肌肉|身体|\d+|[一二两三四五六七八九十半几]?(?:个)?(?:星期|月|周|年|天|公斤|次|组)|代替|替代|别的|其他|什么|怎么|哪个|哪些|可以|能不能|应该|需要|想要|喜欢|讨厌|后侧|前侧|内侧|外侧|上部|下部|中间|里面|部位|部分|一些|一点|一下|一个|两个|几个|几组|从|下次|以后|今后|开始|感觉不到|没什么|效果|目标|建议|推荐|帮我|帮忙|告诉|知道|明显|不明显|其实|确实|一般|普通|简单|容易|难|累不累|轻松|合适|适合|搭配|安排|内容|方法|办法|替换|更换|改成|换成|增加|减少|好看|漂亮|结实|线条|形状|围度|力量|水平|进步|烦恼|苦恼|最|更|很|太|都|也|就|还|又|才|只|再|老|总|那|这|个|些|种|我|你|他|的|了|着|过|在|用|做|练|是|有|没|不|想|要|会|能|让|把|给|对|跟|和|从|到|去|来|多|少|大|小|好|吗|呢|吧|啊|呀|呗|嘛|一|成|再|所|出|蹲|平|里|缺/g;

/** 네 · 고마워요 · ok 처럼 대답만 한 말 */
const ACK = /^\s*(?:네+|넵|예|응+|ㅇㅇ|ㅇㅋ|오케이|오+|아하|알겠|알았|감사|고마|좋아요?|좋네|그래|그렇[군구]|맞아|안녕|굿|ok(?:ay)?|got it|sure|cool|nice|great|perfect|thanks?|thank you|yes|yeah|yep|hi|hello|hey|はい|了解|わかり|分かり|ありがと|なるほど|いいね|こんにちは|好的?|嗯+|谢谢|多谢|明白|知道了|懂了|你好|可以)[^0-9]{0,16}$/i;
/** 먹는 이야기 · 체중 이야기 — 루틴의 사정이 아니다(회식 · 약속은 부르는 쪽 SPELL 이 먼저 본다) */
const FOOD = /먹|식단|단백질|탄수|칼로리|kcal|보충제|프로틴|크레아틴|체중|몸무게|살이?\s?(?:안\s?)?(?:빠|찌)|\b(?:eat\w*|diet|meals?|food|protein|carbs?|calories?|kcal|creatine|supplements?|body ?weight|lose weight|breakfast|lunch|dinner|snacks?)\b|食べ|食事|たんぱく|タンパク|プロテイン|カロリー|体重|朝食|昼食|夕食|吃|饮食|蛋白|热量|卡路里|体重|早餐|午餐|晚餐/i;

export const isAck = (x: string): boolean => ACK.test(x);
export const isFood = (x: string): boolean => FOOD.test(x);

/** 이 토막에 모르는 말이 있나. exWords: 종목 이름에 드는 낱말 */
export function strangeWords(lead: string, exWords: ReadonlySet<string>): boolean {
  const x = lead.normalize('NFC').replace(/[’‘]/g, "'");
  if (/[가-힣]/.test(x)) return x.split(/[\s,.!?~…·]+/).some((w) => /[가-힣]/.test(w) && !KO.test(w) && !exWords.has(w));
  // 일본어의 뜻은 거의 한자 · 가타카나에 있다 — 히라가나는 세지 않는다
  if (/[ぁ-んァ-ヶ]/.test(x)) return /[ァ-ヶ一-龥]/.test(x.replace(JA, '').replace(/[ー々]/g, ''));
  // 한 글자도 뜻이 통째로 담긴다 — 困(졸리다) · 课(수업) · 抖(떨리다)
  if (/[一-龥]/.test(x)) return /[一-龥]|[a-z]{3}/i.test(x.replace(ZH, ''));
  return x.toLowerCase().split(/[^a-z']+/).some((w) => { const v = w.replace(/'/g, ''); return v.length > 2 && !EN.has(v) && !exWords.has(v) && !exWords.has(v.replace(/s$/, '')); });
}
