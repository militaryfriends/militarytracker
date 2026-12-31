// 가짜 AI: 느리게 답하고, 켜 둔 비율만큼 429 · 529 · 끊김을 준다
const http=require('http');let cfg={busy:0,down:0,delay:[1500,4000],mode:''},n={all:0,429:0,529:0,ok:0,drop:0},live=0,peak=0;
const S=(v)=>JSON.stringify(v);
http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d);q.on('end',async()=>{
 if(q.url.startsWith('/cfg')){cfg={...cfg,...JSON.parse(b||'{}')};if(cfg.reset){n={all:0,429:0,529:0,ok:0,drop:0};peak=0;cfg.reset=0}r.end(S({cfg,n,peak}));return}
 n.all++;live++;peak=Math.max(peak,live);const j=JSON.parse(b);const x=Math.random();
 const end=()=>{live--};
 if(cfg.mode==='credit'){end();r.statusCode=400;r.end(S({type:'error',error:{type:'invalid_request_error',message:'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'}}));return}
 if(cfg.only&&j.model.includes(cfg.only)||x<cfg.busy){end();const c=Math.random()<.7?429:529;n[c]++;r.statusCode=c;if(c===429&&Math.random()<.5)r.setHeader('retry-after','1');r.end(S({type:'error',error:{type:'rate_limit_error',message:'This request would exceed your organization\'s rate limit'}}));return}
 if(x<cfg.busy+cfg.down){end();n.drop++;q.socket.destroy();return}
 await new Promise(s=>setTimeout(s,cfg.delay[0]+Math.random()*(cfg.delay[1]-cfg.delay[0])));end();n.ok++;
 const sys=S(j.system)+S(j.messages);let t;
 if(/사진의 음식/.test(sys))t={food:true,items:[{n:'김치찌개',q:400,u:'g',sure:'mid'},{n:'공기밥',q:210,u:'g',sure:'high'}]};
 else if(j.output_config?.format||/"next":"$/.test(j.messages.at(-1)?.content??''))t={next:'오늘 스쿼트를 3세트만 해 보세요',want:'none',change:null,text:'잘하고 계세요. 오늘은 하체 운동을 하면 좋아요. 무게는 지난번 그대로 두고 자세에 집중해 보세요.',meal:null,warning:null,cheer:null,remember:[],forget:[]};
 else if(/끼니/.test(sys))t={meals:[{t:'아침',m:'밥 1공기 + 계란 2개 + 김'},{t:'점심',m:'제육볶음 + 밥 1공기'},{t:'저녁',m:'닭가슴살 150g + 고구마 1개'},{t:'간식',m:'우유 1컵 + 바나나 1개'}],tip:'물을 자주 드세요'};
 else t={x:1};
 let out=S(t);if(/"next":"$/.test(typeof j.messages.at(-1).content==='string'?j.messages.at(-1).content:''))out=out.slice(9);
 r.setHeader('content-type','application/json');r.end(S({content:[{type:'text',text:out}],usage:{input_tokens:3000,output_tokens:200}}));
})}).listen(9555,'0.0.0.0',()=>console.log('ai'));
