// Bundles src/ and the packed models into one self-contained index.html. No third-party code involved.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pack } from './pack.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export function bundle(entry) {
  const mods = new Map(), order = [], exp = new Map(); const id = p => 'm_' + p.replace(/[^a-z0-9]/gi, '_');
  const load = p => {
    if (mods.has(p)) return; mods.set(p, null); let s = readFileSync(join(ROOT, p), 'utf8').replace(/\r/g, ''); const names = []; let pre = '';
    s = s.replace(/^import\s+(?:\{([^}]*)\}|\*\s+as\s+(\w+))\s+from\s+'([^']+)';?[ \t]*$/gm, (_, list, star, from) => { const q = posix.normalize(posix.join(posix.dirname(p), from)); load(q); if (list) for (const t of list.split(',').map(v => v.trim().split(/\s+as\s+/)[0]).filter(Boolean)) if (exp.get(q) && !exp.get(q).includes(t)) throw new Error(`${p} wants ${t}, which ${q} does not export`); return star ? `const ${star}=${id(q)};` : `const {${list.replace(/(\w+)\s+as\s+(\w+)/g, '$1:$2').replace(/\n/g, ' ')}}=${id(q)};`; });
    s = s.replace(/^export\s+\{([^}]*)\}\s*(?:from\s+'([^']+)')?;?[ \t]*$/gm, (_, l, from) => { if (from) throw new Error('re-export not supported: ' + p); l.split(',').map(t => t.trim()).filter(Boolean).forEach(t => names.push(t)); return ''; });
    s = s.replace(/^export\s+(async\s+function|function\*?|class)\s+(\w+)/gm, (_, k, n) => { names.push(n); return `${k} ${n}`; });
    s = s.replace(/^export\s+(const|let)\s+\{([^}]*)\}/gm, (_, k, l) => { l.split(',').map(t => t.trim().split(':').pop().trim()).filter(Boolean).forEach(t => names.push(t)); return `${k} {${l}}`; });
    s = s.replace(/^export\s+(const|let)\s+(\w+)/gm, (_, k, n) => { names.push(n); return `${k} ${n}`; });
    if (/(^|;)\s*export\s/m.test(s)) throw new Error('unhandled export in ' + p); exp.set(p, names); mods.set(p, `const ${id(p)}=(()=>{\n${s}\nreturn {${[...new Set(names)].map(n => `get ${n}(){return ${n}}`).join(',')}};})();`); order.push(p);
  };
  load(entry); return order.map(p => `// ---- ${p}\n${mods.get(p)}`).join('\n');
}
if (process.argv[1] && resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase()) {
  const quiet = process.argv.includes('-q'), { z } = await pack(quiet), js = bundle('src/main.js'), html = readFileSync(join(ROOT, 'src/index.html'), 'utf8');
  const out = html.replace('/*GAME*/', () => js.replace(/<\/script/g, '<\\/script')).replace('/*ASSETS*/', () => z.toString('base64')); writeFileSync(join(ROOT, 'index.html'), out); if (!quiet) console.log(`index.html ${(out.length / 1e6).toFixed(2)} MB`);
}
