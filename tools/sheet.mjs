// Contact sheet of models: node tools/sheet.mjs out.png name[:zoom[:hero]] ...
import { open } from './shot.mjs'; import { execFileSync } from 'node:child_process';
const [out, ...names] = process.argv.slice(2), g = await open({ query: 'test=1&q=high', w: 440, h: 440 }), files = []; for (const n of names) { const [a, z, h, az] = n.split(':'); console.log(a, await g.eval(`LM.view({name:'${a}',zoom:${z || 1},hero:${h || 0},az:${az || .9},tod:${process.env.TOD || .1}})`)); const p = `/tmp/_v_${a}_${h || 0}.png`; await g.shot(p); files.push(p); } console.log(g.logs.slice(0, 5).join('\n')); g.close();
execFileSync('python3', ['-c', `
import sys
from PIL import Image
fs=sys.argv[2:];n=min(5,len(fs));ims=[Image.open(f).convert('RGB').resize((360,360)) for f in fs];S=Image.new('RGB',(360*n,360*((len(ims)+n-1)//n)))
for i,m in enumerate(ims): S.paste(m,((i%n)*360,(i//n)*360))
S.save(sys.argv[1])`, out, ...files]); process.exit(0);
