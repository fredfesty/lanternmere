// Pictures of a simulated world: node tools/isle.mjs out.png '{"i":3,"sec":200,"tod":0.1,"dist":34}' ...   (several specs = several pictures side by side)
import { open } from './shot.mjs'; import { execFileSync } from 'node:child_process';
const [out, ...specs] = process.argv.slice(2), W = +(process.env.W || 960), H = +(process.env.H || 540), g = await open({ query: 'test=1&q=' + (process.env.Q || 'high'), w: W, h: H }), files = [];
for (const [n, s] of specs.entries()) { const o = JSON.parse(s), t = Date.now(); console.log(await g.eval(`LM.run(${o.i || 1},${o.sec || 200},${JSON.stringify(o)})`)); if (o.js) console.log(await g.eval(o.js)); await g.eval(`LM.draw(${o.n || 7},${o.dt || .05},${!!o.live})`); const p = `/tmp/_i_${process.pid}_${n}.png`; await g.shot(p); files.push(p); console.log((Date.now() - t) + 'ms'); } console.log([...new Set(g.logs)].filter(l => !/ReadPixels/.test(l)).slice(0, 12).join('\n')); g.close();
execFileSync('python3', ['-c', `
import sys
from PIL import Image
fs=sys.argv[2:];ims=[Image.open(f).convert('RGB') for f in fs];n=min(2,len(ims));w,h=ims[0].size;S=Image.new('RGB',(w*n,h*((len(ims)+n-1)//n)))
for i,m in enumerate(ims): S.paste(m,((i%n)*w,(i//n)*h))
S.save(sys.argv[1])`, out, ...files]); process.exit(0);
