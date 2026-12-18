/**
 * 用网站排盘引擎逐张核对最终版数据集的摘要（process_shard.py 输出）。
 * 用法：npx tsx scripts/final-edition/verify-summary.mts <摘要.jsonl> [...]
 * 比对：命宫地支、五行局、12 步大限宫名与起止岁、1–100 岁小限宫名、流年天干。
 */
import { readFileSync } from 'node:fs';
import { generateChart } from '../../lib/ziwei/algorithm';
import { flowLayer, normalizeMoment } from '../../lib/ziwei/flow';
import { STEMS } from '../../lib/ziwei/constants';

const short = (s: string | undefined) => (s ?? '').replace(/宫$/, '');
let total = 0, bad = 0;
const examples: string[] = [];
const fail = (k: string, why: string) => { bad++; if (examples.length < 20) examples.push(`${k}: ${why}`); };

for (const file of process.argv.slice(2)) {
  for (const line of readFileSync(file, 'utf8').trim().split('\n')) {
    const s = JSON.parse(line);
    total++;
    const [y, m, d] = s.ref.split('-').map(Number);
    const [, , , h, g] = s.k.split('-');
    const c = generateChart({ year: y, month: m, day: d, hour: Number(h), gender: g }, { leapMonth: 'split' });
    if (c.mingGongBranch !== s.ming) { fail(s.k, `命宫 ${c.mingGongBranch}≠${s.ming}`); continue; }
    const dx = c.daXians.slice(0, 12);
    const dxBad = s.dx.findIndex((p: string, i: number) => short(dx[i]?.palaceName) !== short(p) || dx[i]?.startAge !== s.dxAge[i][0] || dx[i]?.endAge !== s.dxAge[i][1]);
    if (dxBad >= 0) { fail(s.k, `大限第 ${dxBad + 1} 步 ${dx[dxBad]?.palaceName}${dx[dxBad]?.startAge}-${dx[dxBad]?.endAge} ≠ ${s.dx[dxBad]}${s.dxAge[dxBad]}`); continue; }
    const ly = c.lunarInfo.lunarYear;
    for (let age = 1; age <= s.xx.length; age++) {
      const mo = normalizeMoment({ year: ly + age - 1, month: 6, leap: false, day: 1, hour: 6 });
      const xl = flowLayer(c, 'xiaoxian', mo);
      const name = c.palaces.find(p => p.branch === xl?.mingBranch)?.name;
      const stem = STEMS[((ly + age - 1 - 4) % 10 + 10) % 10];
      if (short(name) !== short(s.xx[age - 1]) || stem !== s.stem[age - 1]) { fail(s.k, `${age} 岁 小限 ${name}/${stem} ≠ ${s.xx[age - 1]}/${s.stem[age - 1]}`); break; }
    }
  }
}
console.log(`核对 ${total} 张，不一致 ${bad} 张`);
if (examples.length) console.log(examples.join('\n'));
