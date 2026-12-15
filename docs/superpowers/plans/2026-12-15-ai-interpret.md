# 紫微站：命盘分析数据集 + AI 解读 + 登录 + 用量控制 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal：** 给 `ziwei-doushu` 加上数据集命盘分析（免费、要登录）、Gemini 流式 AI 对话（每条计次）、邮箱登录白名单和管理后台。

**Architecture：** 从塔罗站 `~/Desktop/ClaudeWorkSpace/tarot-web` 移植登录、额度、模型调用三块（去掉多语言、去掉 readings 表）；新增数据集读取层（独立 Neon 库、三层去重、LEB128 编号列表）和一次性导入脚本；服务器按 `birthInfo` 重新起盘，组装盘面材料后调模型；前端把 `InsightPanel` 改成「命盘分析 + AI 对话」上下两块，去掉自动调模型。

**Tech Stack：** Next.js 16 App Router、React 19、Tailwind 3、TypeScript；`next-auth@5.0.0-beta.32` + `@auth/drizzle-adapter`；`drizzle-orm` + `pg`；`@google/genai`；`zod`；测试 `vitest` + `@electric-sql/pglite` + `@playwright/test`；导入用 `pg-copy-streams` 和本机 `zstd` 命令。依赖版本与塔罗站 `package.json` 保持一致。

**Spec：** `docs/superpowers/specs/2026-12-14-ai-interpret-design.md`（下称「设计」）。执行者须同时读设计和本计划。

## Global Constraints

- 不修改 `lib/ziwei/` 下任何文件（引擎只读）；新代码放 `lib/server/`、`lib/dataset/`、`db/`、`app/api/`、`scripts/dataset/`。
- 仓库无 `src/`，路径别名 `@/*` → 仓库根目录。
- 只有中文界面，不引入 i18n；塔罗代码里的 `locale` 参数一律去掉。
- 现有 `npm test`（tsx 回归脚本）保持可跑；新增 `npm run test:unit`（vitest）和 `npm run e2e`（Playwright）。
- 环境变量名与默认值逐字照设计 5.10：`DAILY_MESSAGE_LIMIT=20`、`GLOBAL_DAILY_LIMIT=500`、`AI_MODEL=gemini-3.8-flash`、`AI_MAX_OUTPUT_TOKENS=4096`、`AI_THINKING_BUDGET=1024`，外加 `DATASET_DATABASE_URL`。
- 每日换日按北京时间（`Asia/Shanghai`，UTC+8，无夏令时）。
- 只保留最近 10 条消息；单条消息 ≤ 4,000 字；合盘 `question` ≤ 500 字；`liunianYear` 为 1900–2100 的整数。
- SSE 格式：`data: {"delta":{"text":"…"}}\n\n`，结束 `data: [DONE]\n\n`，中途失败 `data: {"error":"interrupted"}\n\n`。
- 数据集范围：出生年 1950–2050；13 个方面键：`overview personality love career wealth health family children move friends home spirit parents`（即 `lib/ziwei/db-analysis.ts` 的 `TopicKey`）。
- 不记录提问、回答、出生信息；服务器不存对话。
- 开发过程不接触真实密钥；Neon 迁移以 SQL 文件交站长在 SQL Editor 执行。
- 提交信息结尾：`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。不推送，除非站长要求。

## Review Focus

1. **前端与服务器起盘口径不一致**（晚子时换日、真太阳时跨日、闰月）：用户在屏幕上看到的盘与命盘分析 / AI 依据的盘必须是同一张。→ Task 9 的「前端路径 vs 服务器重新起盘逐宫一致」测试，样本必须含 23:30 出生、经度 75° 跨日、闰月出生。
2. **切换标签或点宫位时竞态**：快速连点两个方面，后到的旧响应不能覆盖新标签的内容。→ Task 12 的组件测试 `analysis-race`。
3. **流中途断开**（用户关页面、网络断）：次数必须退回，锁必须释放，下一条能立刻发。→ Task 10 测试 `client cancel refunds and unlocks`。
4. **北京时间 0 点前后**：23:59:59 用掉的次数算前一天，00:00:00 恢复；进行中的锁跨 0 点不丢。→ Task 2 测试 `shanghaiDay boundary` 与 `lock survives midnight`。
5. **数据集正文里的特殊段落**（连续三个换行、段首尾空白、纯标题段）：拼接后必须逐字还原。→ Task 5 测试 `roundtrip preserves odd whitespace`，Task 6 导入时逐条哈希比对兜底。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `db/schema.ts` | 应用库表（Auth.js 四表、`allowlist`、`daily_usage`、`global_usage`、`ai_lock`、`login_attempts`） |
| `db/client.ts`、`db/testing.ts` | 应用库连接、PGlite 测试库 |
| `db/dataset-schema.sql` | 数据集库三张表的建表 SQL |
| `lib/server/time.ts` | 北京时间换日 |
| `lib/server/quota.ts` | 预扣、退还、剩余、防刷、锁 |
| `lib/server/allowlist.ts`、`admin.ts`、`login*.ts`、`magicLink.ts` | 自塔罗移植的白名单、管理、登录 |
| `auth.ts` | Auth.js 配置 |
| `lib/dataset/codec.ts` | `chartKey`、LEB128 编解码、段落切分 / 拼接 |
| `lib/dataset/read.ts` | 从数据集库读某张盘某方面全文 |
| `scripts/dataset/build.ts`、`upload.ts`、`verify-remote.ts` | 一次性导入 |
| `lib/server/ai/*` | 自塔罗移植的模型接口、Gemini、假实现 |
| `lib/server/grounding/facts.ts` | 命盘 → 盘面事实文字 |
| `lib/server/grounding/quotes.ts` | 倪师原话与古籍检索（范围外与合盘用） |
| `lib/server/grounding/starCheck.ts` | 事后星曜核对 |
| `lib/server/grounding/prompt.ts` | 系统提示词与用户材料组装 |
| `lib/server/chat.ts` | 校验 → 计次 → 调模型 → SSE 的总流程 |
| `lib/server/safety.ts` | 自伤预检（自塔罗移植，仅中文） |
| `lib/client/sse.ts` | 前端防断行的 SSE 读取 |
| `lib/client/pendingBirth.ts` | 登录前暂存出生信息 |
| `components/AnalysisPanel.tsx` | 13 个方面标签 + 正文 + 署名 + 「让 AI 展开讲讲」 |
| `components/AiChat.tsx` | AI 对话（输入框、记录、计次提示） |
| `components/InsightPanel.tsx` | 改为组合上面两块 |
| `components/AuthBadge.tsx` | 页头登录 / 剩余次数 / 管理入口 |

---

### Task 1：测试框架与应用库表

**Files:**
- Modify: `package.json`（依赖与脚本）、`.gitignore`
- Create: `vitest.config.ts`、`db/schema.ts`、`db/client.ts`、`db/testing.ts`、`db/migrate-sql.ts`、`drizzle.config.ts`、`drizzle/`（生成的迁移）
- Test: `tests/unit/schema.test.ts`

**Interfaces:**
- Produces: `type Db`（同塔罗 `src/db/client.ts`）；`getDb(): Db`（读 `DATABASE_URL`，懒加载）；`createTestDb(): Promise<Db>`（PGlite + 跑全部迁移）；表对象 `users accounts sessions verificationTokens allowlist dailyUsage globalUsage aiLock loginAttempts`。
- `users` 同塔罗（含 `status: 'active'|'disabled'`、`dailyLimit: integer | null`）；`allowlist(email text 主键, addedAt timestamptz default now())`；`dailyUsage`、`globalUsage`、`loginAttempts` 同塔罗；新增 `aiLock(userId text 主键 → users.id 级联删除, lockedAt timestamptz not null)`。

说明：设计 5.6.1 写「白名单表含是否停用、个人上限」，本计划沿用塔罗的实际结构（停用和上限在 `users` 表上）。因此设计 5.11 第 6 条「管理员首次登录自动建白名单行」不再需要：管理员登录即有 `users` 行，后台可直接改自己的上限。进行中锁单独放 `ai_lock` 表，跨北京时间 0 点不丢。

- [ ] **Step 1：装依赖，加脚本** `"test:unit": "vitest run"`、`"e2e": "playwright test"`、`"db:generate": "drizzle-kit generate"`、`"db:sql": "tsx db/migrate-sql.ts"`；删除未使用的 `@anthropic-ai/sdk`、`ioredis`；`engines.node` 设 `>=22.9`。
- [ ] **Step 2：写失败测试**

```ts
test('createTestDb 建出全部表', async () => {
  const db = await createTestDb();
  const r = await db.execute(sql`select table_name from information_schema.tables where table_schema='public'`);
  const names = r.rows.map((x: any) => x.table_name).sort();
  expect(names).toEqual(['account','ai_lock','allowlist','daily_usage','global_usage','login_attempts','session','user','verificationToken'].sort());
});
```

- [ ] **Step 3：运行** `npx vitest run tests/unit/schema.test.ts`，预期 FAIL（模块不存在）。
- [ ] **Step 4：实现** schema / client / testing（照塔罗同名文件，删 `readings`），`npm run db:generate` 生成迁移；`db/migrate-sql.ts` 把 `drizzle/*.sql` 按日志顺序拼成一份输出到标准输出（供站长贴进 Neon SQL Editor）。
- [ ] **Step 5：运行** `npx vitest run tests/unit/schema.test.ts && npm test && npm run typecheck`，全部通过。
- [ ] **Step 6：提交** `feat: 测试框架与应用库表结构`

### Task 2：北京时间换日与额度

**Files:**
- Create: `lib/server/time.ts`、`lib/server/quota.ts`
- Test: `tests/unit/quota.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `Db`、`dailyUsage`、`globalUsage`、`aiLock`。
- Produces:
  - `shanghaiDay(now: Date): string`（`YYYY-MM-DD`，按 UTC+8）
  - `nextShanghaiMidnight(now: Date): Date`
  - `type ReserveResult = 'ok' | 'user_exhausted' | 'global_exhausted'`
  - `reserve(db, userId, limit, globalLimit, now): Promise<ReserveResult>`、`refund(db, userId, now): Promise<void>`、`remaining(db, userId, limit, now): Promise<number>`、`limitFor(user, defaultLimit): number`（逻辑照塔罗 `src/lib/quota.ts`，把 `utcDay` 换成 `shanghaiDay`，`USER_ATTEMPT_FACTOR = 3`、`GLOBAL_ATTEMPT_FACTOR = 2`）
  - `acquireLock(db, userId, now, staleMs = 300_000): Promise<boolean>`（无锁或锁早于 `now - staleMs` 时取得）、`releaseLock(db, userId): Promise<void>`

- [ ] **Step 1：写失败测试**

```ts
test('shanghaiDay boundary', () => {
  expect(shanghaiDay(new Date('2026-12-15T15:59:59Z'))).toBe('2026-12-15');
  expect(shanghaiDay(new Date('2026-12-15T16:00:00Z'))).toBe('2026-12-16');
  expect(nextShanghaiMidnight(new Date('2026-12-15T10:00:00Z')).toISOString()).toBe('2026-12-15T16:00:00.000Z');
});
test('每人 20 次后 user_exhausted，退还后可再用', async () => { /* limit=20：20 次 ok，第 21 次 user_exhausted；refund 一次后 ok */ });
test('全站上限 global_exhausted 优先', async () => { /* globalLimit=2，两个用户各一次后第三次 global_exhausted */ });
test('尝试次数上限：退还不恢复尝试次数', async () => { /* limit=1：reserve+refund 三次后第四次 user_exhausted */ });
test('lock survives midnight', async () => {
  expect(await acquireLock(db, u, new Date('2026-12-15T15:59:00Z'))).toBe(true);
  expect(await acquireLock(db, u, new Date('2026-12-15T16:01:00Z'))).toBe(false);
  expect(await acquireLock(db, u, new Date('2026-12-15T16:05:01Z'))).toBe(true); // 超过 5 分钟视为陈旧
});
```

- [ ] **Step 2：运行** `npx vitest run tests/unit/quota.test.ts`，预期 FAIL。
- [ ] **Step 3：实现** 上述接口。
- [ ] **Step 4：运行** 同上，PASS。
- [ ] **Step 5：提交** `feat: 北京时间换日与额度、进行中锁`

### Task 3：白名单、登录与 Auth.js

**Files:**
- Create: `lib/server/allowlist.ts`、`lib/server/magicLink.ts`、`lib/server/loginRequest.ts`、`lib/server/loginDelivery.ts`、`lib/server/loginEmail.ts`、`lib/server/authRoute.ts`、`auth.ts`、`app/api/auth/[...nextauth]/route.ts`、`app/login/page.tsx`、`app/login/actions.ts`、`app/login/sent/page.tsx`、`components/LoginForm.tsx`
- Test: `tests/unit/allowlist.test.ts`、`loginRequest.test.ts`、`magicLink.test.ts`、`loginEmail.test.ts`

**Interfaces:**
- 逐个移植塔罗同名文件（`src/lib/*.ts`、`src/auth.ts`、`src/app/api/auth/[...nextauth]/route.ts`、登录页），去掉 `locale` 参数与 `next-intl`；`safeCallbackUrl(url): string` 只接受站内相对路径，默认 `/`。
- Produces: `canSignIn(db, email, adminEmails)`、`isAdmin(email, adminEmails)`、`getActiveUser(db, userId)`、`requestLogin(...)`、`purgeOldLoginAttempts(db, now)`、`auth()`、`signOut()`。
- 邮件中文：主题「登录 紫微命盘」，正文含链接与「链接 1 小时内有效，如非本人操作请忽略」。站点名读 `SITE_NAME`，缺省「紫微命盘」。

- [ ] **Step 1：移植塔罗对应的单元测试**（删去英文用例），另加：

```ts
test('不在白名单的邮箱与在白名单的返回同一结果', async () => {
  expect(await requestLogin(depsWith({ allowed: false }), 'x@a.com', ip)).toBe('sent_or_ignored');
  expect(await requestLogin(depsWith({ allowed: true }), 'y@a.com', ip)).toBe('sent_or_ignored');
});
test('safeCallbackUrl 拒绝站外地址', () => {
  expect(safeCallbackUrl('https://evil.com/x')).toBe('/');
  expect(safeCallbackUrl('/chart?y=1990')).toBe('/chart?y=1990');
});
```

- [ ] **Step 2：运行** `npx vitest run tests/unit/allowlist.test.ts tests/unit/loginRequest.test.ts tests/unit/magicLink.test.ts tests/unit/loginEmail.test.ts`，预期 FAIL。
- [ ] **Step 3：实现** 移植代码与登录页（样式用本仓库 CSS 变量 `--t-*`，跟随明暗模式）。
- [ ] **Step 4：运行** 同上 PASS，并 `npm run typecheck`。
- [ ] **Step 5：提交** `feat: 邮箱登录与白名单（移植自塔罗）`

### Task 4：管理页、额度查询、页头、定时清理

**Files:**
- Create: `lib/server/admin.ts`、`app/admin/page.tsx`、`app/admin/actions.ts`、`app/api/quota/route.ts`、`app/api/cron/purge/route.ts`、`components/AuthBadge.tsx`、`vercel.json`
- Modify: 页头所在组件（在 `app/layout.tsx` 或其引用的头部组件里挂 `AuthBadge`）
- Test: `tests/unit/admin.test.ts`、`quotaRoute.test.ts`、`cron.test.ts`

**Interfaces:**
- 移植塔罗 `admin.ts`（`addAllowlist`、`removeAllowlist`、`setUserLimit`、`setUserStatus`、`usageSummary`，日期改 `shanghaiDay`）。
- `GET /api/quota` → `{ loggedIn: false }` 或 `{ loggedIn: true, remaining: number, limit: number, isAdmin: boolean }`。
- `GET /api/cron/purge`：校验 `Authorization: Bearer ${CRON_SECRET}`，只调 `purgeOldLoginAttempts`。
- `vercel.json`：`{"regions":["sin1"],"crons":[{"path":"/api/cron/purge","schedule":"0 3 * * *"}]}`。
- `AuthBadge`：未登录「登录」；登录后「今日剩余 N 次」「退出」；管理员加「管理」。
- `/admin` 对非管理员 `notFound()`。

- [ ] **Step 1：写失败测试**：移植塔罗 `admin.test.ts`、`cron.test.ts`；新增 `quotaRoute.test.ts` 断言未登录返回 `{loggedIn:false}`，登录且用掉 3 次时 `remaining === 17`、`limit === 20`。
- [ ] **Step 2：运行** `npx vitest run tests/unit/admin.test.ts tests/unit/quotaRoute.test.ts tests/unit/cron.test.ts`，FAIL。
- [ ] **Step 3：实现。**
- [ ] **Step 4：运行** 同上 PASS；`npm run typecheck`。
- [ ] **Step 5：提交** `feat: 管理页、额度查询与页头登录区`

### Task 5：数据集编解码

**Files:**
- Create: `lib/dataset/codec.ts`、`db/dataset-schema.sql`
- Test: `tests/unit/datasetCodec.test.ts`

**Interfaces:**
- Produces:
  - `DATASET_MIN_YEAR = 1950`、`DATASET_MAX_YEAR = 2050`
  - `chartKey(b: { year: number; month: number; day: number; hour: number; gender: 'male'|'female' }): number | null`：范围外或日期不存在返回 `null`；公式 `(daysSince19500101 * 12 + hour) * 2 + (gender === 'female' ? 1 : 0)`（天数用 `Date.UTC` 计算）。
  - `encodeIds(ids: number[]): Uint8Array`、`decodeIds(buf: Uint8Array): number[]`（无符号 LEB128）
  - `splitParagraphs(text: string): string[]`、`joinParagraphs(parts: string[]): string`，以 `'\n\n'` 为分隔；须满足 `joinParagraphs(splitParagraphs(t)) === t` 对任意字符串成立（含空段）。
- `db/dataset-schema.sql`：

```sql
create table paragraphs (id int4 primary key, body text not null);
create table topic_texts (id int4 primary key, para_ids bytea not null);
create table charts (chart_key int4 primary key, ms text,
  overview int4 not null, personality int4 not null, love int4 not null, career int4 not null,
  wealth int4 not null, health int4 not null, family int4 not null, children int4 not null,
  move int4 not null, friends int4 not null, home int4 not null, spirit int4 not null, parents int4 not null);
```

- [ ] **Step 1：写失败测试**

```ts
test('chartKey 边界', () => {
  expect(chartKey({ year: 1950, month: 1, day: 1, hour: 0, gender: 'male' })).toBe(0);
  expect(chartKey({ year: 1950, month: 1, day: 1, hour: 0, gender: 'female' })).toBe(1);
  expect(chartKey({ year: 1950, month: 1, day: 2, hour: 0, gender: 'male' })).toBe(24);
  expect(chartKey({ year: 2050, month: 12, day: 31, hour: 11, gender: 'female' })).toBe(885359);
  expect(chartKey({ year: 1949, month: 12, day: 31, hour: 11, gender: 'male' })).toBeNull();
  expect(chartKey({ year: 2051, month: 1, day: 1, hour: 0, gender: 'male' })).toBeNull();
  expect(chartKey({ year: 2023, month: 2, day: 29, hour: 0, gender: 'male' })).toBeNull();
});
test('LEB128 往返', () => {
  const ids = [0, 1, 127, 128, 16383, 16384, 946618];
  expect(decodeIds(encodeIds(ids))).toEqual(ids);
  expect(encodeIds([127]).length).toBe(1);
  expect(encodeIds([128]).length).toBe(2);
});
test('roundtrip preserves odd whitespace', () => {
  for (const t of ['a', 'a\n\nb', 'a\n\n\nb', '\n\na', 'a\n\n', ' a \n\n b ', '**【核心论断】**\n\n正文']) {
    expect(joinParagraphs(splitParagraphs(t))).toBe(t);
  }
});
```

- [ ] **Step 2：运行** `npx vitest run tests/unit/datasetCodec.test.ts`，FAIL。
- [ ] **Step 3：实现。**
- [ ] **Step 4：运行** 同上 PASS。
- [ ] **Step 5：提交** `feat: 数据集编号编码与查询键`

### Task 6：数据集导入脚本

**Files:**
- Create: `scripts/dataset/build.ts`、`scripts/dataset/upload.ts`、`scripts/dataset/verify-remote.ts`、`scripts/dataset/README.md`
- Test: `tests/unit/datasetBuild.test.ts`（用 3 张盘的小样本 `.jsonl.zst` 夹具，夹具在测试里用 `zstd` 现场压缩生成）

**Interfaces:**
- Consumes: Task 5 全部；`generateChart`（`lib/ziwei/algorithm.ts`）。
- `build.ts <years目录> <输出目录>`：
  1. 按 `SHA256SUMS.txt` 校验每个 `year-*.jsonl.zst`，不符即退出。
  2. 第一遍：`zstd -dc --long=27` 流式读取，统计每个段落出现次数。
  3. 段落按次数降序（并列按首次出现顺序）编号 0..N-1。
  4. 第二遍：对每张盘每个方面切段 → 编号列表 → `encodeIds`；以编码字节去重得到 `topic_texts` 编号；**当场解码拼回并与原文比对，任一不一致即退出**；用 `generateChart({year,month,day,hour,gender})` 比对命宫主星：`ms` 为 null 时命宫应无主星，否则主星里应有 `ms`；不一致的写入 `ms-mismatch.txt`，结束时若非空则以非零码退出。
  5. 输出 `paragraphs.tsv`、`topic_texts.tsv`（bytea 用 `\x` 十六进制）、`charts.tsv`、`manifest.json`（三表行数与三表校验值）。
  - 校验值定义（本地与远端算法一致）：`paragraphs` 为按 id 升序的 `id || ':' || md5(body)` 用 `,` 连接后的 md5；`topic_texts` 为 `id || ':' || md5(para_ids)`；`charts` 为 `chart_key || ':' || coalesce(ms,'') || ':' || 13 列以 `:` 连接`。
  - 每处理完一年打印一行：`[n/101] year-YYYY charts=… paras=… texts=… 用时…s`。
- `upload.ts <输出目录>`：读 `DATASET_DATABASE_URL`；执行 `db/dataset-schema.sql`；用 `pg-copy-streams` 分别 `COPY ... FROM STDIN`；每 10 万行打印进度。表已存在且非空时拒绝运行。
- `verify-remote.ts <输出目录>`：在远端执行三条校验 SQL，与 `manifest.json` 比对行数和校验值；打印 `pg_database_size(current_database())`，超过 800 MB（838,860,800 字节）时以非零码退出并提示「停下找站长商量」。
- `scripts/dataset/README.md`：写明运行顺序、需关 TUN 或给 `*.neon.tech` 设直连、跑完后在 Neon SQL Editor 建只读角色：

```sql
create role ziwei_reader with login password '（站长自填）';
grant connect on database neondb to ziwei_reader;
grant usage on schema public to ziwei_reader;
grant select on all tables in schema public to ziwei_reader;
```

  以及「等 Neon 历史保留窗口过后，在控制台确认实际占用 ≤ 800 MB」。

- [ ] **Step 1：写失败测试**：夹具 3 张盘（其中一张 `overview` 含 `'a\n\n\nb'`，两张盘的 `love` 全文相同）；断言 `build` 产出 `topic_texts` 行数比方面总数少 1、`manifest.json` 行数正确、出现最多的段落编号为 0；再给一张 `ms` 故意写错的盘，断言 `build` 退出码非 0 且 `ms-mismatch.txt` 含该盘键。
- [ ] **Step 2：运行** `npx vitest run tests/unit/datasetBuild.test.ts`，FAIL。
- [ ] **Step 3：实现**（`build` 用 `node --max-old-space-size=6144` 运行，README 写明）。
- [ ] **Step 4：运行** 同上 PASS。
- [ ] **Step 5：本机全量跑 build**（不连网，可在开发时完成）。源文件目前在临时目录 `/private/tmp/claude-501/s/260384059957/scratchpad/ds-v5/years/`（101 个文件 + `SHA256SUMS.txt`，重启可能被清），先移到仓库外的长期目录 `~/Desktop/ClaudeWorkSpace/data/ziwei-ds-v5/years/`；不在了就按 `scripts/dataset/README.md` 重新下载 `ziwei-interp-v5-1950-2050-all.tar`（332,179,456 字节）并核对校验码。输出目录用 `~/Desktop/ClaudeWorkSpace/data/ziwei-ds-v5/build/`。命令：`node --max-old-space-size=6144 --import tsx scripts/dataset/build.ts <years目录> <输出目录>`，后台运行并给站长查看进度的命令。预期：`charts=885360`、`paras=946619`、`texts=1827677`，退出码 0，`ms-mismatch.txt` 为空。若有不一致，停下汇报。
- [ ] **Step 6：提交** `feat: 数据集导入脚本（本地构建、上传、远端核对）`

### Task 7：数据集读取与 `/api/analysis`

**Files:**
- Create: `lib/dataset/read.ts`、`app/api/analysis/route.ts`、`lib/server/session.ts`
- Test: `tests/unit/datasetRead.test.ts`、`analysisRoute.test.ts`

**Interfaces:**
- Consumes: Task 5 `chartKey decodeIds joinParagraphs`；Task 3 `auth getActiveUser isAllowed`。
- Produces:
  - `type DatasetQuery = (sql: string, params: unknown[]) => Promise<{ rows: any[] }>`；`getDatasetQuery(): DatasetQuery`（`pg.Pool`，读 `DATASET_DATABASE_URL`，`max: 3`）。
  - `readTopic(q: DatasetQuery, b: BirthInfo, topic: TopicKey): Promise<{ found: true; text: string } | { found: false; reason: 'out_of_range' | 'not_found' }>`；`birthInfo.leapMonthPolicy` 存在且不是 `'split'` 时返回 `not_found`。
  - `requireAllowedUser(): Promise<{ userId: string; email: string; isAdmin: boolean; dailyLimit: number | null } | null>`（`lib/server/session.ts`，供 Task 7、10 共用）。
  - `POST /api/analysis`，请求体 `{ birthInfo, topic }`（用 zod 校验 `year/month/day/hour/gender/leapMonthPolicy?`）→ 200 `{ found:true, topic, text }` / 200 `{ found:false, reason }` / 400 / 401；响应头 `Cache-Control: private, max-age=86400`。不计次数。
- [ ] **Step 1：写失败测试**：PGlite 里建 `dataset-schema.sql` 并插 1 张盘（1990-01-01 子时男，`overview` 由两段组成）；断言 `readTopic` 返回拼回的原文；1949 年返回 `out_of_range`；`leapMonthPolicy:'next-month'` 返回 `not_found`；路由未登录 401、`topic:'foo'` 400、登录后 200 且 `daily_usage` 无变化。
- [ ] **Step 2：运行** `npx vitest run tests/unit/datasetRead.test.ts tests/unit/analysisRoute.test.ts`，FAIL。
- [ ] **Step 3：实现**（一条 SQL 取 `charts` 行的该方面编号 → 取 `topic_texts` → 解码 → `select id, body from paragraphs where id = any($1)` → 按编号顺序拼接）。
- [ ] **Step 4：运行** 同上 PASS。
- [ ] **Step 5：提交** `feat: 命盘分析读取接口`

### Task 8：模型接口与安全预检

**Files:**
- Create: `lib/server/ai/provider.ts`、`gemini.ts`、`fake.ts`、`index.ts`、`lib/server/safety.ts`
- Test: `tests/unit/ai.test.ts`、`safety.test.ts`、`fakeHeaders.test.ts`

**Interfaces:**
- 移植塔罗 `src/lib/ai/*` 与 `src/lib/safety.ts`。改动：`AiStreamInput` 从 `{system, user}` 改为 `{ system: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxOutputTokens: number; signal: AbortSignal }`，Gemini 侧映射为多轮 `contents`（assistant → `model`）；`aiMaxOutputTokens()` 缺省 4096；思考预算读 `AI_THINKING_BUDGET` 缺省 1024；`crisisMessage(): string` 只保留中文。
- [ ] **Step 1：移植对应测试**，并加 `aiMaxOutputTokens()` 未设环境变量时为 4096 的断言、多轮消息映射的断言。
- [ ] **Step 2：运行** `npx vitest run tests/unit/ai.test.ts tests/unit/safety.test.ts tests/unit/fakeHeaders.test.ts`，FAIL。
- [ ] **Step 3：实现。**
- [ ] **Step 4：运行** 同上 PASS。
- [ ] **Step 5：提交** `feat: 模型接口与安全预检（移植自塔罗）`

### Task 9：盘面材料、原话检索、星曜核对、提示词

**Files:**
- Create: `lib/server/grounding/facts.ts`、`quotes.ts`、`starCheck.ts`、`prompt.ts`、`lib/server/birth.ts`、`scripts/build-quotes.ts`、`lib/server/grounding/entries.generated.ts`（构建产物，提交进仓库）
- Test: `tests/unit/grounding.test.ts`、`tests/unit/serverChart.test.ts`

**Interfaces:**
- Consumes: `generateChart`、`detectPatterns`、`getMingGongSummary`、`getDaXianSiHua`、`getLiuNianSiHua`、`buildAllSelfSihua`、`getDaXianIndexForYear`（`lib/ziwei/*`）；`searchClassics`（`lib/classics`）；`HEMING_METHODOLOGY`、`STAR_IN_FUQI_GU`、`SIHUA_IN_FUQI_GU`（`heming-knowledge.ts`）。
- Produces:
  - `birthInfoSchema`（zod，含 `leapMonthPolicy` 四值可选）与 `chartFromBirthInfo(b: BirthInfo): ZiweiChart`（`generateChart(b, { leapMonth: b.leapMonthPolicy })`）——`lib/server/birth.ts`
  - `chartFacts(chart: ZiweiChart, opts: { view: YunxianView; liunianYear: number }): string`
  - `type StarMismatch = { star: string; claimed: string; actual: string }`（`claimed`/`actual` 为宫名，如「命宫」；`actual` 为空串表示该星不在本盘）
  - `checkStars(answer: string, chart: ZiweiChart): StarMismatch[]`（裁决 R1：核对「星—宫」说法，而非「星是否在盘上」——14 主星和常用辅煞星每张盘都必然全部在盘上）：只认 14 主星 + 左辅右弼文昌文曲天魁天钺 + 擎羊陀罗火星铃星地空地劫 + 禄存天马；在同一分句（不跨 `，。；！？\n`）内同时出现宫名（十二宫名，「交友」等同「仆役」，可省略「宫」字后缀以「X宫」形式出现）与星名时，若该星实际不在该宫（空宫时也不在借来的对宫）即记一条；同一 `(star, claimed)` 只记一次，按首次出现排序
  - `starFootnote(items: StarMismatch[]): string` → `\n\n<small>注：上文说${star}在${claimed}，但你的命盘上${star}在${actual}，请以命盘为准。</small>`（多条在一个 `<small>` 内以「；」连接）；空数组返回 `''`
  - `pickQuotes(keywords: string[]): { quotes: string[]; classics: string[] }`：倪师原话 ≤ 12 条（每条带「《天纪》讲次 时间点」出处），古籍 ≤ 6 段；同输入结果稳定
  - `buildSystemPrompt(): string`（设计 5.5 第 5 条全部要求）
  - `buildMaterial(input: { chart; view; liunianYear; datasetTexts: { overview?: string; topic?: { key: TopicKey; text: string } } }): string`：有数据集文字时附「命格总览」与当前方面（两者同一方面只附一次）；没有时附 `pickQuotes` 结果
  - `buildHemingMaterial(a: ZiweiChart, b: ZiweiChart): string`
- `scripts/build-quotes.ts`：把 `docs/tianji-ziwei/entries.jsonl` 转成 `entries.generated.ts`（只保留 `quote h2 h3 t_hms part book`），`npm run build` 前不需要再跑；README 说明更新原话时重跑。

- [ ] **Step 1：写失败测试**

```ts
const b = { year: 1990, month: 1, day: 1, hour: 0, gender: 'male' as const };
test('盘面事实含命宫主星与五行局', () => {
  const c = chartFromBirthInfo(b);
  const t = chartFacts(c, { view: 'mingpan', liunianYear: 2026 });
  expect(t).toContain('天府');           // 数据集同盘 ms = 天府
  expect(t).toContain(c.wuxingJuName);
});
test('有数据集文字时附两段且不附原话', () => {
  const m = buildMaterial({ chart: c, view: 'mingpan', liunianYear: 2026,
    datasetTexts: { overview: 'OV', topic: { key: 'love', text: 'LOVE' } } });
  expect(m).toContain('OV'); expect(m).toContain('LOVE'); expect(m).not.toContain('《天纪》');
});
test('overview 与 topic 相同时只附一次', () => { /* topic.key='overview' 时 'OV' 只出现一次 */ });
test('范围外附原话，且稳定', () => {
  const m1 = buildMaterial({ chart: c, view: 'mingpan', liunianYear: 2026, datasetTexts: {} });
  expect(m1).toContain('《天纪》');
  expect(buildMaterial({ chart: c, view: 'mingpan', liunianYear: 2026, datasetTexts: {} })).toBe(m1);
});
test('星曜核对：星—宫说法', () => {
  // 1990-01-01 子时男：命宫天府（丑）
  expect(checkStars('你的命宫有天府，主稳重', c)).toEqual([]);
  const wrong = checkStars('你的命宫坐紫微。', c);
  expect(wrong).toHaveLength(1);
  expect(wrong[0].star).toBe('紫微'); expect(wrong[0].claimed).toBe('命宫');
  expect(wrong[0].actual).toBe(c.palaces.find(p => p.stars.some(s => s.name === '紫微'))!.name);
  expect(checkStars('命宫很好。紫微在别处', c)).toEqual([]);            // 不跨句号
  expect(starFootnote(wrong)).toContain('请以命盘为准');
  expect(starFootnote([])).toBe('');
});
```

  `serverChart.test.ts`（Review Focus 1）：对一组表单输入（含 23:30 出生、经度 75° 的新疆城市、1990 年闰五月某日、1988 夏令时期间）用 `formToBirthInfo` → `generateChart` 得前端盘，再把 `chart.birthInfo` 经 JSON 往返后 `chartFromBirthInfo` 得服务器盘，断言 12 宫逐宫的宫名、主星、四化完全相同。
- [ ] **Step 2：运行** `npx vitest run tests/unit/grounding.test.ts tests/unit/serverChart.test.ts`，FAIL。
- [ ] **Step 3：实现。**
- [ ] **Step 4：运行** 同上 PASS。
- [ ] **Step 5：提交** `feat: 盘面材料组装、原话检索与星曜核对`

### Task 10：对话总流程与 `/api/interpret`、`/api/heming`

**Files:**
- Create: `lib/server/chat.ts`、`app/api/interpret/route.ts`、`app/api/heming/route.ts`
- Test: `tests/unit/chat.test.ts`、`tests/unit/chatRoutes.test.ts`

**Interfaces:**
- Consumes: Task 2 额度与锁；Task 7 `requireAllowedUser readTopic getDatasetQuery`；Task 8 provider、`selfHarmPrecheck crisisMessage`；Task 9 全部。
- Produces:
  - `limitsFromEnv(env)` → `{ defaultLimit: 20, globalLimit: 500, adminEmails }`（读 `DAILY_MESSAGE_LIMIT`、`GLOBAL_DAILY_LIMIT`）
  - `runChat(db, deps: { provider; now; defaultLimit; globalLimit; maxOutputTokens; timeoutMs?: number /* 缺省 285_000 */ ; dataset: DatasetQuery }, input: { userId: string; dailyLimit: number | null; system: string; material: string; messages: Msg[]; chart: ZiweiChart; signal: AbortSignal }): Promise<{ kind: 'user_exhausted' | 'global_exhausted' | 'in_progress' } | { kind: 'stream'; body: ReadableStream<Uint8Array> }>`
  - 顺序：安全预检（命中则直接返回只含求助文字的 SSE 流，不扣不锁）→ `acquireLock` → `reserve` → 调模型逐段写 `delta` → 结束后 `checkStars(全文, chart)`，有不符则再写一段 `starFootnote` → `[DONE]` → 释放锁。任何失败（模型错、安全拦截、截断、超时、客户端取消）：写 `{"error":"interrupted"}`（客户端已断开则不写）→ `refund` → 释放锁。
  - 每次调用结束打一行日志 `console.info(JSON.stringify({ evt: 'ai_call', route, ok, errorClass?, ms, promptTokens, outputTokens, groundingWarning: mismatches.length > 0 }))`；**不含**提问、回答、出生信息；错误信息照塔罗 `interpret.ts` 的做法把提问文字替换成 `[redacted]`。
  - 材料放进第一条 user 消息之前，作为一条单独的 user 消息（`【命盘材料】\n…`），不占 10 条名额。
  - `/api/interpret`：zod 校验 `{ birthInfo, messages (1..∞，最后一条 user，单条 ≤ 4000 字), view?, liunianYear? (1900–2100 整数，缺省为北京时间当年), topic? }`，只取最近 10 条；`readTopic` 取 `overview` 与 `topic`（缺省 `overview`）；状态码 401 / 400 / 409 / 429（`{reason:'user_limit'|'global_limit'}`）；`maxDuration = 300`；`runtime = 'nodejs'`。
  - `/api/heming`：`{ birthInfoA, birthInfoB, question? (≤ 500 字) }`，材料用 `buildHemingMaterial`，消息为单条 user（`question` 或「请分析两人的合盘」），其余同上。
- [ ] **Step 1：写失败测试**（假模型，PGlite）：
  - 正常一条：流内容依次为若干 `delta` 和 `[DONE]`，`remaining` 从 20 变 19。
  - 模型报错：流以 `{"error":"interrupted"}` 结束，`remaining` 仍为 20，锁已释放。
  - `client cancel refunds and unlocks`：读到第一段后 `reader.cancel()`，`remaining` 为 20，随后立刻再发一条得到 `stream`。
  - 同一用户并发两条：第二条 `in_progress`。
  - 自伤关键词：返回 SSE 含求助文字，`remaining` 不变。
  - 回答把星说错宫（假模型输出「你的命宫坐紫微。」，盘用 1990-01-01 子时男）：最后一段 `delta` 含「请以命盘为准」，`remaining` 为 19。
  - 发 12 条消息：传给假模型的 `messages` 为材料 1 条 + 最近 10 条。
  - 日志：截获 `console.info`，断言有 `evt:'ai_call'` 一行，且不含提问原文与出生年份。
  - 路由：未登录 401；单条 4001 字 400；`liunianYear: 1899` 400；额度用完 429 且 `reason === 'user_limit'`。
- [ ] **Step 2：运行** `npx vitest run tests/unit/chat.test.ts tests/unit/chatRoutes.test.ts`，FAIL。
- [ ] **Step 3：实现。**
- [ ] **Step 4：运行** 同上 PASS；`npm run test:unit` 全绿。
- [ ] **Step 5：提交** `feat: AI 对话与合盘接口（计次、退还、星曜核对）`

### Task 11：前端公共件与时间维度回调

**Files:**
- Create: `lib/client/sse.ts`、`lib/client/pendingBirth.ts`
- Modify: `components/ChartBoard.tsx`（加 `onTimeChange?: (view: YunxianView, liunianYear: number) => void`，在 `timeView` 或 `liunianYear` 变化时调用）、`components/ChatPanel.tsx`（改用 `readSse`）
- Test: `scripts/regression/client-sse.test.ts`、`scripts/regression/pending-birth.test.ts`（加入 `npm test`）

**Interfaces:**
- Produces:
  - `readSse(body: ReadableStream<Uint8Array>, onText: (t: string) => void): Promise<'done' | 'interrupted'>`：处理一行跨两个数据块、`\r\n`、`[DONE]`、`{"error":...}`；写法参照 `app/heming/page.tsx` 现有循环。
  - `savePendingBirth(v: { kind: 'chart'; birthInfo: BirthInfo } | { kind: 'heming'; a: BirthInfo; b: BirthInfo; question?: string }): void`、`takePendingBirth(): 上述类型 | null`（读出即删，键名 `ziwei:pendingBirth`，JSON 解析失败返回 null 并删除）。
- [ ] **Step 1：写失败测试**：`readSse` 把 `data: {"delta":{"text":"你好"}}\n\ndata: [DONE]\n\n` 按每 3 字节切块喂入，`onText` 拼出「你好」且返回 `'done'`；含 `{"error":"interrupted"}` 时返回 `'interrupted'`；`takePendingBirth` 第二次调用返回 `null`（用内存实现的 `localStorage` 替身）。
- [ ] **Step 2：运行** `npx tsx scripts/regression/client-sse.test.ts && npx tsx scripts/regression/pending-birth.test.ts`，FAIL。
- [ ] **Step 3：实现**，并把两个脚本加进 `package.json` 的 `test`。
- [ ] **Step 4：运行** `npm test`，PASS。
- [ ] **Step 5：提交** `feat: 前端 SSE 读取、登录前暂存与时间维度回调`

### Task 12：排盘页右侧面板改造

**Files:**
- Create: `components/AnalysisPanel.tsx`、`components/AiChat.tsx`、`lib/client/useAuthState.ts`
- Modify: `components/InsightPanel.tsx`、`app/chart/page.tsx`
- Test: `scripts/regression/insight-panel.test.tsx`（加入 `npm test`，写法参照现有 `chart-demo-layout.test.tsx`）

**Interfaces:**
- Consumes: Task 11 `readSse savePendingBirth takePendingBirth onTimeChange`；`TOPIC_LABEL TOPIC_PALACE_NAME TopicKey`（`db-analysis.ts`）；现有 `AiContent` 渲染函数（从 `InsightPanel.tsx` 导出复用）。
- `useAuthState(): { status: 'loading' | 'anon' | 'user'; remaining?: number; limit?: number; refresh(): void }`（调 `/api/quota`）。
- `AnalysisPanel({ birthInfo, topic, onTopicChange, onAskAi })`：13 个标签（窄屏横向滚动）；按需 `POST /api/analysis`；**只渲染与当前 `topic` 和当前 `birthInfo` 相符的响应**（丢弃过期响应）；`found:false, reason:'out_of_range'` 显示「数据集仅收录 1950–2050 年出生」；底部署名「解读数据来自 Ouranic 开源数据集（CC BY 4.0）」链接 `https://ouranic.cn`；按钮「让 AI 展开讲讲」调用 `onAskAi(\`请在【${TOPIC_LABEL[topic]}】这部分解读的基础上，结合我的命盘展开讲讲。\`)`。
- `AiChat({ birthInfo, view, liunianYear, topic, pendingQuestion })`：输入框 + 记录（`AiContent`）；请求 `/api/interpret`；401 → 显示登录提示；429 `user_limit` →「今日次数已用完，北京时间 0 点恢复」；`global_limit` →「今天的试用名额已满，请明天再来」；409 →「上一条还在回答中」；`interrupted` →「解读中断，本次不计次数」并保留已输出部分；每条结束后 `refresh()` 剩余次数；记录只存组件状态（不写服务器）。
- `InsightPanel({ chart, selectedPalace, view, liunianYear })`：上 `AnalysisPanel`，下 `AiChat`；`selectedPalace` 变化时把 `topic` 切到 `TOPIC_PALACE_NAME` 反查到的方面（命宫 → `overview`）；**删除**自动发送总览、点宫位自动分析、四化自动分析三个 `useEffect` 和 6 个主题按钮；未登录时两块都显示「登录后查看」+ 按钮，点按钮先 `savePendingBirth({kind:'chart', birthInfo: chart.birthInfo})` 再跳 `/login?callbackUrl=/chart`。
- `app/chart/page.tsx`：接 `ChartBoard` 的 `onTimeChange` 传给 `InsightPanel`；挂载时 `takePendingBirth()` 若为 `chart` 则 `setChart(generateChart(birthInfo, { leapMonth: birthInfo.leapMonthPolicy }))`。
- [ ] **Step 1：写失败测试**（用替身 `fetch`）：
  - 挂载后只请求过 `/api/analysis`（`topic:'overview'`），从未请求 `/api/interpret`。
  - 选中夫妻宫后请求 `topic:'love'`，标签「感情婚姻」高亮。
  - `analysis-race`：先点「事业职业」再点「财富运势」，让 career 的响应晚于 wealth 返回，最终正文为 wealth 的内容。
  - `/api/quota` 返回未登录时，显示「登录后查看」，且不请求 `/api/analysis`。
  - 点「让 AI 展开讲讲」才请求 `/api/interpret`，请求体含 `topic` 与 `liunianYear`。
- [ ] **Step 2：运行** `npx tsx scripts/regression/insight-panel.test.tsx`，FAIL。
- [ ] **Step 3：实现。**
- [ ] **Step 4：运行** `npm test && npm run typecheck`，PASS。
- [ ] **Step 5：提交** `feat: 排盘页面板改为命盘分析 + AI 对话，去掉自动调模型`

### Task 13：合盘页改造

**Files:**
- Modify: `app/heming/page.tsx`
- Test: 扩展 `scripts/regression/heming-stream.test.ts`

**Interfaces:**
- 请求体由 `{ chartA, chartB, question }` 改为 `{ birthInfoA: cA.birthInfo, birthInfoB: cB.birthInfo, question }`；SSE 读取改用 `readSse`；401 时 `savePendingBirth({kind:'heming', a, b, question})` 后显示登录提示；挂载时 `takePendingBirth()` 若为 `heming` 则恢复两份表单并自动起盘（不自动发 AI）；429 / 409 / 中断提示与 Task 12 相同。
- [ ] **Step 1：写失败测试**：请求体不含 `chartA`，含 `birthInfoA.year`；401 后 `localStorage` 有 `ziwei:pendingBirth`。
- [ ] **Step 2：运行** `npx tsx scripts/regression/heming-stream.test.ts`，FAIL。
- [ ] **Step 3：实现。**
- [ ] **Step 4：运行** `npm test`，PASS。
- [ ] **Step 5：提交** `feat: 合盘页改为只传出生信息并接入登录`

### Task 14：排盘快照与 iztro 交叉比对

**Files:**
- Create: `tests/unit/chartSnapshot.test.ts`、`tests/unit/__snapshots__/`、`tests/unit/iztroCross.test.ts`、`tests/unit/KNOWN_DIFFS.md`

**Interfaces:**
- 快照：约 30 个出生信息，覆盖闰月（含 1990 闰五月、2023 闰二月）、晚子时 23:00–23:59、立春与节气交界日、1986–1991 夏令时、海外经度（如 -74、151）；快照字段：命宫支、身宫支、五行局名、每宫 `{name, majors, siHua}`。
- 交叉比对：固定随机种子生成 2,000 个出生信息（1900–2100），iztro `astro.bySolar` 默认算法 vs `generateChart`，比十四主星所在宫支与生年四化；不一致按类别归并，每类在 `KNOWN_DIFFS.md` 写原因并指到 `lib/ziwei/algorithm.ts` 或 `school-config.ts` 的具体行；测试只放行清单里的类别。
- [ ] **Step 1：写测试并生成快照** `npx vitest run tests/unit/chartSnapshot.test.ts -u`，再不带 `-u` 跑一次，PASS。
- [ ] **Step 2：跑交叉比对** `npx vitest run tests/unit/iztroCross.test.ts`，把每类不一致整理进 `KNOWN_DIFFS.md`；无法指到具体代码的类别不得放行，停下汇报。
- [ ] **Step 3：运行** 两个测试 PASS。
- [ ] **Step 4：提交** `test: 排盘快照与 iztro 交叉比对`

### Task 15：隐私、条款、配置与文档

**Files:**
- Modify: `app/privacy/page.tsx`、`app/terms/page.tsx`、`app/layout.tsx`、`.env.example`、`README.md`
- Test: `scripts/regression/privacy-copy.test.ts`（加入 `npm test`）

**Interfaces:**
- 隐私页写明设计 5.7 列出的全部要点；删除手机号、会员、支付宝 / 微信支付字样。
- `app/layout.tsx`：Bing 验证码只读 `process.env.NEXT_PUBLIC_BING_VERIFICATION`，不再有默认值 `808FFC6023A2C359B375DD860FEDA856`。
- `.env.example` 逐字用设计 5.10 的变量表，删掉 DeepSeek 那组。
- README 新增「部署」一节，按设计 5.10 的顺序写。
- [ ] **Step 1：写失败测试**：读取两页源码，断言不含「手机」「会员」「支付宝」「微信支付」，隐私页含「邮箱」「浏览器」「Ouranic」「CC BY 4.0」；`app/layout.tsx` 不含 `808FFC6023A2C359B375DD860FEDA856`。
- [ ] **Step 2：运行** `npx tsx scripts/regression/privacy-copy.test.ts`，FAIL。
- [ ] **Step 3：修改。**
- [ ] **Step 4：运行** `npm test && npm run typecheck && npm run build`，PASS。
- [ ] **Step 5：提交** `docs: 隐私条款重写、环境变量与部署说明`

### Task 16：端到端测试

**Files:**
- Create: `playwright.config.ts`、`tests/e2e/server.ts`、`tests/e2e/helpers.ts`、`tests/e2e/chart.spec.ts`、`tests/e2e/admin.spec.ts`

**Interfaces:**
- 照塔罗 `tests/e2e/server.ts`：起两个 PGlite socket，分别作应用库与数据集库；数据集库灌入 1990-01-01 子时男一张盘（13 个方面各一段带方面名的文字）；邮件与模型用塔罗的假实现开关（`E2E_FAKE=1`）。
- [ ] **Step 1：写用例**（`chart.spec.ts`）：
  - 未登录排盘 1990-01-01 0:10 男：命盘可见，面板显示「登录后查看」。
  - 登录后回到排盘页自动恢复同一张盘；页头「今日剩余 20 次」；面板直接显示「命格总览」的文字；点夫妻宫显示「感情婚姻」的文字；此时仍为 20 次。
  - 在 AI 对话框发一条：出现回答，页头变「今日剩余 19 次」。
  - 排 1940 年的盘：显示「数据集仅收录 1950–2050 年出生」。
  - `admin.spec.ts`：非管理员访问 `/admin` 得 404；管理员可添加白名单邮箱。
- [ ] **Step 2：运行** `npm run e2e`，修到全部 PASS。
- [ ] **Step 3：提交** `test: 端到端测试`

### Task 17：上线（需要站长参与，执行者只准备、不代操作）

- [ ] **Step 1：全量验证** `npm test && npm run test:unit && npm run e2e && npm run typecheck && npm run build`，全部通过。
- [ ] **Step 2：交站长操作清单**（每一步写清点哪里、填什么，密钥由站长自己填）：
  1. Neon 新建项目「紫微应用」，SQL Editor 执行 `npm run db:sql` 的输出。
  2. Neon 新建项目「紫微数据集」；站长临时关 TUN 或给 `*.neon.tech` 设直连；本机执行 `upload.ts` 与 `verify-remote.ts`（执行者给命令、站长在自己终端设好 `DATASET_DATABASE_URL` 后运行）；按 README 建只读角色；等历史窗口过后在控制台确认占用 ≤ 800 MB。
  3. Vercel 项目 `ziwei-doushu` 填设计 5.10 全部环境变量（`DATASET_DATABASE_URL` 用只读角色的连接串）。
- [ ] **Step 3：站长确认上面三步完成后**，询问是否把 `feat/ai-interpret` 合并进 `main` 并推送；得到同意才操作。
- [ ] **Step 4：线上冒烟**：站长在 `/admin` 添加一位试用者；用该邮箱登录，确认邮件链接以 `https://ziwei.jerseywang.tech` 开头；排一张 1990 年的盘看到命盘分析；发一条 AI 消息后剩余次数减 1。
