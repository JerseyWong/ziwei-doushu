"""最终版数据集分片加工：一张盘一个对象（大限 12 步 + 1–100 岁流年，zstd 压缩）。

用法：zstd -dc --long=27 <分片> | python3 -I process_shard.py <输出目录> <摘要文件>
- 输出：<输出目录>/<盘键>.json.zst，内容 {k, refSolar, daxian, liunian}
- 摘要：每张盘一行 JSON（盘键、参考公历、命宫、五行局、各步大限宫名、各岁小限宫与流年干），
  用来和网站排盘引擎全量核对。
- 只从标准输入读，不联网；压缩用系统 zstd。
"""
import json, os, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor

LEVEL = os.environ.get('ZSTD_LEVEL', '12')
MAX_AGE = 100


def work(line: bytes, outdir: str) -> str:
    r = json.loads(line)
    k = r['k']
    obj = {
        'k': k,
        'refSolar': r['refSolar'],
        'daxian': [{'step': d['step'], 'age': d['age'], 'b': d['b'], 'palace': d['palace'], 'c': d['c']} for d in r['daxian']],
        'liunian': [
            {'age': x['age'], 'b': x['b'], 'palace': x['palace'], 'stem': x['taisuiStemName'], 'sihua': x['taisuiSihua'], 'c': x['c']}
            for x in r['liunian'] if x['age'] <= MAX_AGE
        ],
    }
    data = json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()
    z = subprocess.run(['zstd', '-q', f'-{LEVEL}', '-c'], input=data, capture_output=True, check=True).stdout
    tmp = os.path.join(outdir, k + '.json.zst.part')
    with open(tmp, 'wb') as f:
        f.write(z)
    os.replace(tmp, os.path.join(outdir, k + '.json.zst'))
    summary = {
        'k': k, 'ref': r['refSolar'], 'ming': r['mingBranch'], 'wxj': r['wxj'],
        'dx': [d['palace'] for d in r['daxian']], 'dxAge': [d['age'] for d in r['daxian']],
        'xx': [x['palace'] for x in r['liunian'] if x['age'] <= MAX_AGE],
        'stem': [x['taisuiStemName'] for x in r['liunian'] if x['age'] <= MAX_AGE],
        'size': len(z),
    }
    return json.dumps(summary, ensure_ascii=False)


def main() -> None:
    outdir, summary_path = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    workers = int(os.environ.get('WORKERS', '6'))
    t0 = time.time(); n = 0; pending = []
    with ProcessPoolExecutor(workers) as ex, open(summary_path, 'w') as out:
        for line in sys.stdin.buffer:
            if not line.strip():
                continue
            pending.append(ex.submit(work, line, outdir))
            if len(pending) >= workers * 4:
                for f in pending:
                    out.write(f.result() + '\n'); n += 1
                pending = []
                if n % 480 == 0:
                    print(f'{n} 张  {time.time() - t0:.0f} 秒', flush=True)
        for f in pending:
            out.write(f.result() + '\n'); n += 1
    print(f'完成 {n} 张，用时 {time.time() - t0:.0f} 秒', flush=True)


if __name__ == '__main__':
    main()
