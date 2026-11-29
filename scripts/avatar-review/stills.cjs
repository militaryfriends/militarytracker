// 첫 방문 3D 자리 표시용 정지 이미지 — 성별 × 25칸 × 밝음/어두움, 배경 투명 (11/29)
const { chromium } = require('playwright');
(async () => {
  const [out] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 240, height: 360 } });
  for (const sex of ['male', 'female']) for (const light of [0, 1]) for (let f = 1; f <= 5; f++) for (let m = 1; m <= 5; m++) {
    await p.goto(`http://127.0.0.1:8766/app.html?sex=${sex}&f=${f}&m=${m}&w=240&h=360&bg=none${light ? '&light=1' : ''}`);
    await p.waitForFunction('window.done===true', { timeout: 120000 });
    await p.screenshot({ path: `${out}/${sex[0]}_F${f}M${m}_${light ? 'L' : 'D'}.png`, omitBackground: true });
  }
  await b.close();
})();
