// 把 process_shard.py 产出的 <盘键>.json.zst 上传到 R2：fe/v1/<盘键>.json.zst
// 用法：npx tsx scripts/final-edition/upload.mts <目录> [--keep]
// 凭据读自仓库根的 .env.r2（R2_ENDPOINT/R2_BUCKET/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY），不打印。
// 每个对象上传后用 ETag（单次 PUT = MD5）核对；成功后删除本地文件（除非 --keep），所以中断后重跑即续传。
import { readFileSync, readdirSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { AwsClient } from 'aws4fetch'

const PREFIX = 'fe/v1/'
const CONCURRENCY = Number(process.env.UPLOAD_CONCURRENCY ?? 24)

function loadEnv(path: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return out
}

const args = process.argv.slice(2)
const keep = args.includes('--keep')
const dir = args.find((a) => !a.startsWith('--'))
if (!dir) throw new Error('用法：upload.mts <目录> [--keep]')

const env = loadEnv(resolve(import.meta.dirname, '../../.env.r2'))
for (const k of ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']) {
  if (!env[k] || env[k].includes('填这里')) throw new Error(`.env.r2 缺少 ${k}`)
}
const base = `${env.R2_ENDPOINT.replace(/\/+$/, '')}/${env.R2_BUCKET}/`
const aws = new AwsClient({
  accessKeyId: env.R2_ACCESS_KEY_ID,
  secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  service: 's3',
  region: 'auto',
  retries: 6,
})

const files = readdirSync(dir).filter((f) => f.endsWith('.json.zst')).sort()
const total = files.length
let done = 0
let failed = 0
let bytes = 0
const t0 = Date.now()

async function put(name: string) {
  const path = join(dir!, name)
  const body = readFileSync(path)
  const md5 = createHash('md5').update(body).digest('hex')
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await aws.fetch(base + PREFIX + name, {
        method: 'PUT',
        body,
        headers: { 'content-type': 'application/zstd' },
      })
      const etag = (res.headers.get('etag') ?? '').replace(/"/g, '')
      await res.arrayBuffer().catch(() => {})
      if (res.ok && etag === md5) {
        if (!keep) unlinkSync(path)
        bytes += body.length
        return
      }
      if (res.status === 401 || res.status === 403) {
        throw Object.assign(new Error(`R2 拒绝访问（HTTP ${res.status}），检查 .env.r2 的令牌和存储桶名`), { fatal: true })
      }
      if (attempt === 4) throw new Error(`${name}: HTTP ${res.status} etag=${etag || '无'}`)
    } catch (e: any) {
      if (e?.fatal || attempt === 4) throw e
    }
    await new Promise((r) => setTimeout(r, 500 * attempt))
  }
}

let next = 0
async function worker() {
  while (next < total) {
    const name = files[next++]
    try {
      await put(name)
    } catch (e: any) {
      if (e?.fatal) {
        console.error(e.message)
        process.exit(2)
      }
      failed++
      console.error(`失败 ${e?.message ?? e}`)
    }
    done++
    if (done % 500 === 0 || done === total) {
      const s = (Date.now() - t0) / 1000
      console.log(`上传 ${done}/${total}，失败 ${failed}，${(bytes / 1048576).toFixed(0)} MB，${(done / s).toFixed(1)} 个/秒`)
    }
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, worker))
console.log(`完成：${dir} 共 ${total}，成功 ${total - failed}，失败 ${failed}`)
process.exit(failed ? 1 : 0)
