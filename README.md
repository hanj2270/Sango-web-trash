# 烽烟九州 · Fenyan Jiuzhou

> 山河为局，名将为牌。  
> 一款可通过网页访问、单人对七 AI、使用三个全站公用存档位的汉末战略卡牌游戏。

**公网已部署：<http://142.111.211.129:8787>**（三个公共档当前均为空，部署与验收记录见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)）。

![烽烟九州主界面](docs/screenshots/01-lobby.png)

## 当前状态

**v1.0.0 已完成并可部署。** 规则书 v0.9 的全部高优先级待定项已冻结为实现规则；战略层、卡牌引擎、AI、SQLite 三档、REST API、React 客户端、生产构建、自动测试、真实浏览器 E2E 与本地守护均已落盘。

- 8 个可选势力、24 座城、64 名武将、64 张原创武将本命牌、14 张通用武力/谋略牌、24 张势力兵力牌，共 **102 张**可查图鉴。
- 完整月度内政：劝农、兴商、修城、安民、练兵、征兵、整编、招降、相邻出征、月结收入/俸禄/军粮/天气/人口。
- 接敌后是**单局三列卡牌对抗**：真实兵力生成兵力牌，主将属性牌组 + 本命牌，副将本命牌；手牌上限、Pass、战斗轮补牌、强行军奖励部署、空营封锁、火攻、天时、诱敌、调虎离山、识破/反间响应栈。
- 战后真实结算：净伤亡、占城、整队被俘/撤退/下野、胜方预备兵池、招降、势力灭亡与胜负。
- 三个存档位存于服务器 SQLite，所有访问同一部署地址的浏览器共用；每次操作即时落盘，乐观锁拒绝旧页面覆盖新进度。

![朝堂与舆图](docs/screenshots/03-court.png)
![牌局响应窗口](docs/screenshots/09-battle-midgame.png)

## 立即游玩

环境：Windows / Linux / macOS，**Node.js ≥ 22.5**（本机实测 Node.js 26.13.0）。无需单独安装数据库；使用 Node 内置 `node:sqlite`。

```powershell
# 在仓库根目录（含 package.json 的目录）执行
npm install
npm run build
npm start
```

打开 **<http://127.0.0.1:8787>**。服务默认监听 `0.0.0.0:8787`，同一局域网可用本机局域网 IP 访问。首次打开三档皆空，点「于此立国」选择势力即可。

常用命令：

| 命令 | 作用 |
|---|---|
| `npm run build` | 构建 `dist/client`、`dist/server/index.js` 与零第三方运行时依赖的 `dist/server/standalone.cjs` |
| `npm start` | 启动生产服务（静态页面 + API + SQLite） |
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm test` | 74 项规则/数据/战略/API/并发/AI 模拟测试 |
| `npm run e2e` | 用真实 Edge 跑 38 项端到端验收并生成截图（需先 build） |
| `npm run sim -- --seeds 8 --months 72 --all-ai` | 多随机种子长线 AI 压力模拟，写 `state/simulation-report.json` |

环境变量（见 `.env.example`）：`HOST`（默认 `0.0.0.0`）、`PORT`（默认 `8787`）、`DATA_DIR`（默认 `./data`，SQLite 文件 `fenyan.sqlite`）、`CLIENT_DIR`（默认 `dist/client`）。`GAME_SEED` 仅用于可复现 QA，正常游玩不要设置。

### 守护运行

`scripts/guardian.ps1` 每 15 秒探活 `/api/health`，服务退出或失活时自动以隐藏窗口重新拉起，只管理本项目的 `dist/server/index.js`，不修改数据库内容。日志在 `state/guardian.log`、`state/server.out.log`、`state/server.err.log`。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\guardian.ps1 -Port 8787 -BindHost 0.0.0.0
```

### Docker / 云主机部署

```bash
docker compose up -d --build
# 或
docker build -t fenyan-jiuzhou:1.0.0 .
docker run -d --name fenyan-jiuzhou -p 8787:8787 -v fenyan-data:/data fenyan-jiuzhou:1.0.0
```

容器内数据卷 `/data` 持久化三档；健康检查访问 `/api/health`。公网部署时建议在 Caddy/Nginx 后反代到 `127.0.0.1:8787` 并启用 HTTPS。**本作按需求不做账号系统**：任何能访问站点的人都能读取/继续三档，并可在二次确认后覆盖旧档；请只在信任的圈子或受控入口公开。牌局状态为单人体验全量下发（含 AI 手牌/牌序），不应用于竞技对抗或下注。

## 怎么玩

1. **立国**：主界面三卷公共档。空档选择八雄之一；已有档「继续逐鹿」；「重开」需二次确认，只覆盖该档。
2. **治城**：点击舆图城池。右侧看农/商/防/治/练、人口、三兵种驻军；点内政按钮选驻城武将执行，属性越高增益越大。每道耗 1 政令。
3. **军备**：征兵每批 500 人，扣金与人口并摊薄训练；练兵耗粮提高训练；整编把预备兵池调回城池。城池≤10000人且余数兵力牌≤20张。
4. **出征**：选我方城→「征讨邻城」，或点敌城选相邻我方城出征。选主将/副将，调步弓骑人数，确认总兵、耗粮、牌数后发兵。至少留一将守家。
5. **牌局**：上方敌阵、下方我阵，中间共享地形/天气。点可用手牌选中；无需目标按右下「部署/打出」，需目标则点战场高亮单位或列；天时在右下选天气。对手计谋可识破时右下出现反制界面，可选牌确认或不出牌。点「鸣金收兵」二次确认 Pass，不可撤回。
6. **战后**：双方 Pass 后看战报：战力、各兵种伤亡/余兵、占城、被俘/撤离/下野。收卷回舆图继续本月政令或结束本月，七雄随后依次行动。

游戏内右上「典籍」含完整规则、102 张牌图鉴与行军手册。更详细设计见下方文档。

## 规则设计摘要

完整冻结规则：[docs/02-rules-v1.0.md](docs/02-rules-v1.0.md)；对原战略游戏机制的影响分析：[docs/01-impact-analysis.md](docs/01-impact-analysis.md)。

### 删除 / 保留 / 替换

- **删除**：武将体力、接敌后的格子移动/攻击距离、自动战棋、士气、单挑、装备店、旧计策成功率。
- **保留**：郡县城池、人口、农桑商贸、城防民心、月度政令、征兵粮饷、武将属性/忠贞、相邻行军、败将处置。
- **替换**：每 500 人一张兵力牌（不足 500 余数成低编制牌）；武将不上场挨打，只提供牌组、本命牌、统兵与内政能力；战后按真实净伤亡结算。

### 核心数值

- 满 500 人基础战力：步 4.0 / 弓 4.0 / 骑 5.0。有效战力 = 基础×当前/编制 × 共享地形 × 共享天气 × (1+单位百分比) × 训练修正 × 守方城防修正 + 固定加成，四舍五入一位小数、下限 0。
- 训练修正 `1+训练/500`（上限+20%）；守方城防 `1+城防/1000`（上限+10%）。
- 地形：平原骑+20%；丘陵步+15/弓+5/骑−5%；山地步+15/弓−5/骑−25%；森林步+10/弓−10/骑−20%、火攻×1.5；河流弓+10/骑−20/步−5%、火攻×0.5。
- 天气：晴无修正；雨弓−15/骑−5%、火攻×0.5；风骑+10/弓−10%、火攻×1.5；雾弓−25%。
- 起手 6，手牌上限 8；双方各完成一次正常行动为一轮，轮末未 Pass 且手牌<5 补到 5；Pass 不补、不响应；牌库空不洗回。
- 智牌数 90+/80+/70+/60+/其余 = 10/7/6/5/3；武牌数 ≥95/85/70/55/40/其余 = 10/8/6/4/2/1。主将本命牌×2、每副将×1；功能牌≤20、兵力牌≤20、总牌≤40。
- 被俘 logistic：`Z=0.15−0.035(Wu−50)+0.00045(2500−R)+0.9(0.5−r)+0.28(d−1)+0.35h`，`P=clamp(1/(1+e^−Z),0.05,0.95)`。被俘只影响武将归属，不额外减兵。
- 招降：`P=clamp(0.05+君主魅力/300+(100−原忠贞)/180,0.05,0.90)`，耗 1 政令+100 金，失败不退。
- 开局府库 800 金 / 2200 粮；月金入 `Σround(pop/10000×(商×0.8+民心×0.2)×0.45)`，粮入 `Σround(pop/10000×农×1.05+民心×0.35)`；俸禄 30/将，军粮 `ceil((驻军+预备)/15)`。征兵 500 人耗步280/弓360/骑450金。

## 工程结构

```text
fenyan-jiuzhou/
├─ src/game/                 纯规则引擎（浏览器/服务器/测试共用）
│  ├─ types.ts               领域类型与动作契约
│  ├─ cards.ts               14 张通用牌 + 64 张原创本命牌
│  ├─ world.ts               8 势力、24 城、64 将、地形/天气表、初始值
│  ├─ catalog.ts             运行时 102 张牌目录（含 24 张势力兵力牌）
│  ├─ deck.ts                属性牌组/本命牌/余数兵力牌生成
│  ├─ rng.ts                 Mulberry32 可复现随机
│  ├─ battle.ts              卡牌规则权威引擎
│  ├─ battleAi.ts            战术 AI 与自动推进
│  └─ strategy.ts            战略规则、战后结算、月结、大战略 AI
├─ src/server/
│  ├─ store.ts               SQLite 三档、CAS 乐观锁、单调版本
│  ├─ app.ts                 Express API、错误映射、静态资源
│  └─ index.ts               生产入口、优雅关闭
├─ src/client/               React 19 + Vite 原创界面
│  ├─ App.tsx / api.ts       会话、共享快照、409 刷新
│  ├─ components/            Lobby、GameView、MapView、ActionDialogs、BattleScreen、CardFace、Codex
│  └─ styles.css             原创水墨金铜视觉、响应式
├─ tests/                    74 项 Vitest
├─ scripts/                  simulate.ts、e2e.mjs、guardian.ps1
├─ docs/                     蓝图、影响分析、冻结规则、验证报告、评审处置、截图
├─ Dockerfile / docker-compose.yml
└─ package.json / package-lock.json
```

### API 契约

| 方法/路径 | 说明 |
|---|---|
| `GET /api/health` | 健康、规则版本、占用档数 |
| `GET /api/saves` | 三档摘要（空/势力/日期/城数/将数/兵数/版本/更新时间） |
| `GET /api/saves/:slot` | 读取完整快照 `{slot,version,state,meta}`；slot∈{1,2,3} |
| `POST /api/saves/:slot/new` | `{factionId,overwrite?}`；占用无 overwrite 返回409；覆盖版本单调递增 |
| `POST /api/saves/:slot/actions` | `{version,action}`；战略或战斗动作；旧版本409并带最新快照；规则拒绝422不落盘 |

SQLite 表 `saves(slot PK CHECK 1..3, version, updated_at, state_json)`，WAL + busy_timeout，条件 `UPDATE ... WHERE version=?` 原子提交。服务端以 `structuredClone` 隔离失败动作，成功才写库。

## 验证与评审

- `npm run typecheck`：通过。
- `npm test`：**6 个测试文件、74 项全部通过**。覆盖数据完整性、组牌/余数、战力/伤害/治疗/护盾、Pass/补牌/强行军、空营封锁、四层反制链、诱敌/调虎、战略政令/月结/战后所有分支、API 三档/并发409/重启、AI 饱和预备池回归、3 种子×18月全 AI 闭环。
- `npm run e2e`：**38 项检查全部通过**，真实 Edge 1600×1000 与390×844；完成立国、内政、点将、整场牌局14次玩家UI动作、战报、两浏览器共享与409冲突、三档、覆盖确认、图鉴、月结、重启持久。E2E生成截图20张在 [docs/screenshots](docs/screenshots/)，另有公网生产实拍 `21-remote-production.png`。
- `npm run sim -- --seeds 8 --months 72 --all-ai`：8 个种子各 72 个月，0 异常；详见 [docs/VALIDATION.md](docs/VALIDATION.md)。
- **独立异源评审**：由 `dsh-opencode-go/glm-5.3`（high）只读评审，无 P0；发现 1 项 P1（AI 整编未校验20牌上限导致烧令）与6项P2。P1及P2-1/2/3/4/6已修复并加回归测试；P2-5（单人体验全量状态/无鉴权）作为部署边界明确记录。详见 [docs/REVIEW.md](docs/REVIEW.md)。

## 原创与边界

- 本作是原创实现：所有界面、SVG 纹样、文字印章卡图、牌名/牌面、武将数值表、城市初始值、AI 与代码均为本项目生成；**没有下载、打包或复制《霸王的大陆》ROM、商业美术、字体、程序，也没有复制《巫师3》昆特牌卡图/牌表**。
- 参考的是公开可见的玩法类型：经典三国战略的内政/征兵/粮饷/郡县，以及三列卡牌的手牌、Pass、反制、天气与资源管理。本作按规则书采用**单局定胜负**与三兵种列，不采用三局两胜，也不设领导技能或自由构筑。
- 开局为虚构化初平元年，城池归属与地理坐标只取大势，不承诺严格史实；数值为本作自有平衡表，经模拟调参，不是旧游戏原始数据。
- v1.0 未包含：外交条约/贸易、装备/宝物、单挑、在野武将搜索、玩家自由组牌、多语言/音效。规则书标【待定】的强制替换机制预留但初始牌表未启用。

## 文档索引

- [docs/00-blueprint.md](docs/00-blueprint.md) — 模块拆分、边界、卡口、交接、风险
- [docs/01-impact-analysis.md](docs/01-impact-analysis.md) — 战斗替换对原战略机制的影响、删除/保留/替换
- [docs/02-rules-v1.0.md](docs/02-rules-v1.0.md) — 冻结规则与待定项关闭索引
- [docs/03-validation-plan.md](docs/03-validation-plan.md) — 验收计划
- [docs/VALIDATION.md](docs/VALIDATION.md) — 实际验证结果与截图索引
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — 公网服务器 systemd 部署、隔离边界与上线验收记录
- [docs/REVIEW.md](docs/REVIEW.md) — 异源评审发现与处置
- [docs/PROGRESS.md](docs/PROGRESS.md) — 分阶段进度与交接
- [docs/reference/](docs/reference/) — 用户规则书 v0.9 归档及提取文本
