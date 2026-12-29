// Pictures for the README, taken in the game itself. node tools/docs.mjs [part 0..2]
import { open } from './shot.mjs'; import { mkdirSync } from 'node:fs'; mkdirSync('docs', { recursive: true });
const part = +(process.argv[2] || 0), g = await open({ query: 'test=1&ui=1&q=high', w: 1440, h: 810 }), nap = t => new Promise(r => setTimeout(r, t)), until = async f => { const t = Date.now(); while (!(await g.eval(f))) { if (Date.now() - t > 60000) throw new Error('never ' + f); await nap(80); } }, J = [];
const scene = (i, sec, look, tod, js = '') => `(()=>{LM.U.screen('');LM.U.fade(false);const s=LM.run(${i},${sec},{team:${look.team || 0},dist:${look.dist},yaw:${look.yaw ?? -.9},pitch:${look.pitch ?? .8},tod:${tod}});LM.G.def=LM.w.def;LM.U.start(LM.w,LM.w.def.reach);LM.G.state='menu';${js};return s})()`;
// the picture is held still, so that it can settle
const hud = "LM.w.T[0].glow=620;LM.U.show(true);LM.U.update(1,LM.S,LM.G)";
if (part === 0) { J.push(['cover', scene(3, 190, { dist: 27, pitch: .62 }, .47)], ['village', scene(2, 210, { dist: 25, pitch: .7 }, .08, hud)]); }
if (part === 1) { J.push(['night', scene(13, 200, { dist: 32, pitch: .66 }, .62)], ['starfall', scene(9, 150, { dist: 31, team: 1 }, .57, "LM.cast('starfall');for(let i=0;i<14;i++){LM.w.step();LM.w.events.length=0}")]); }
if (part === 2) { J.push(['intro', "LM.go('world:20')", "LM.G.it>2.6"], ['drift', "for(let i=1;i<14;i++)LM.save.won[i]={t:200+i*9,f:1+i%3};LM.G.state='title';LM.go('drift')"]); }
for (const [n, js, cond] of J) { console.log(n, await g.eval(js)); if (cond) await until(cond); else await nap(n === 'drift' ? 1200 : 9000); await g.shot(`docs/${n}.jpg`); } console.log(g.logs.filter(l => !/ReadPixels/.test(l)).slice(0, 5).join('\n')); g.close(); setTimeout(() => process.exit(0), 500);
