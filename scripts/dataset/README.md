# 命盘分析数据集导入

一次性把 `ziwei-interp-v5-1950-2050`（885,360 张盘 × 13 个方面）去重后导入独立的 Neon 数据集库。
数据集文件一律放在仓库外，不要放进仓库。

## 0. 源文件

长期目录：`~/Desktop/ClaudeWorkSpace/data/ziwei-ds-v5/years/`（101 个 `year-YYYY.jsonl.zst` + `SHA256SUMS.txt` + `MANIFEST.json`）。

不在了就重新下载 `ziwei-interp-v5-1950-2050-all.tar`（332,179,456 字节），解包到上面的目录后核对：

```bash
cd ~/Desktop/ClaudeWorkSpace/data/ziwei-ds-v5/years && shasum -a 256 -c SHA256SUMS.txt
```

需要本机 `zstd`（`brew install zstd`；脚本默认找 `/usr/local/bin/zstd`，可用 `ZSTD_BIN` 覆盖）。

## 1. 本地构建（不连网，约 50 分钟）

```bash
D=~/Desktop/ClaudeWorkSpace/data/ziwei-ds-v5
mkdir -p $D/build
node --max-old-space-size=6144 --import tsx scripts/dataset/build.ts $D/years $D/build 2>&1 | tee $D/build/build.log
```

查看进度：`tail -f ~/Desktop/ClaudeWorkSpace/data/ziwei-ds-v5/build/build.log`

- 先按 `SHA256SUMS.txt` 校验，不符即退出。
- 两遍流式读取：第一遍统计段落次数并编号（次数降序，并列按首次出现），第二遍编码方面全文、逐条解码还原比对、用排盘引擎核对命宫主星（`scripts/dataset/ms-worker.ts`，在 `BUILD_WORKERS` 个线程里并行，默认 CPU 数减 2；线程内给 iztro 的 `kot()` 加了缓存，排盘结果逐字不变）。每年打印一行 `[n/101] year-YYYY charts=… paras=… texts=… 用时…s`。
- 产出：`paragraphs.tsv`、`topic_texts.tsv`、`charts.tsv`（PostgreSQL COPY 文本格式，bytea 为 `\x` 十六进制）、`manifest.json`（三表行数与校验值）、`ms-mismatch.txt`（命宫主星不符的盘，非空则退出码非 0）。
- 预期：`charts=885360 paras=946619 texts=1827677`，退出码 0，`ms-mismatch.txt` 为空。

## 2. 上传到 Neon

本机若开着 TUN 代理，5432 端口会被拦：先关 TUN，或给 `*.neon.tech` 设直连。
连接串只放环境变量，不写进任何文件：

```bash
export DATASET_DATABASE_URL='postgres://…neon.tech/neondb?sslmode=require'   # 站长自填，用有建表权限的角色
node --import tsx scripts/dataset/upload.ts $D/build
```

- 在一个事务里执行 `db/dataset-schema.sql` 建表，再对三张表各做一次 `COPY … FROM STDIN`，每 10 万行打印进度；中途失败整体回滚，可直接重跑。
- 任一表已存在且非空时拒绝运行。

## 3. 远端核对

```bash
node --import tsx scripts/dataset/verify-remote.ts $D/build
```

- 在远端算三张表的行数与校验值，与 `manifest.json` 比对，任一不一致即以非零码退出。
- 打印 `pg_database_size(current_database())`；超过 800 MB（838,860,800 字节）时以非零码退出——**停下找站长商量**，不要继续。

校验值定义（本地与远端一致）：按主键升序、以 `,` 连接后取 md5——
`paragraphs` 为 `id || ':' || md5(body)`；`topic_texts` 为 `id || ':' || md5(para_ids)`；
`charts` 为 `chart_key || ':' || coalesce(ms,'') || ':' || 13 列以 ':' 连接`。

## 4. 建只读角色（站长在 Neon SQL Editor 执行）

```sql
create role ziwei_reader with login password '（站长自填）';
grant connect on database neondb to ziwei_reader;
grant usage on schema public to ziwei_reader;
grant select on all tables in schema public to ziwei_reader;
```

网站的 `DATASET_DATABASE_URL` 用这个只读角色的连接串。

## 5. 收尾

等 Neon 历史保留窗口过后，在控制台确认实际占用 ≤ 800 MB。

## 测试

`npx vitest run tests/unit/datasetBuild.test.ts`：用 3 张盘的夹具（测试里现场 `zstd` 压缩）测构建；
`verify-remote` 用 PGlite + `pglite-socket` 测；`upload` 需要真 PostgreSQL 的 `COPY FROM STDIN`
（PGlite 经 socket 不支持），本机有 `/Library/PostgreSQL/17/bin/initdb`（或设 `PG_BIN`）时起临时集群测试，否则跳过。
