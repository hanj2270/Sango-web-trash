# 项目进度与交接日志

> 对应机器可读检查点：`state/progress.json`。本文件随阶段追加。

## 2026-12-24

- **M0 规则冻结**：完整提取工作区规则书 v0.9（223段、10表），归档 `docs/reference/`；完成蓝图、影响分析、冻结规则 v1.0、验证计划。明确删除体力/自动战棋/士气/单挑等，保留战略骨架，新增共享地形天气、64本命牌、响应栈、真实兵力牌与战后联动。
- **M1 数据/组牌**：8势力、24城、64将、102牌目录；原创数值表；属性/本命/余数牌生成；数据与组牌测试通过。
- **M2 卡牌引擎**：行动/Pass/轮补牌/强行军/响应栈/空营/火攻/天时/诱敌/调虎/伤害治疗护盾/战力；AI战术；规则测试通过。
- **M3 战略引擎**：月令经济、内政、征兵、整编、招降、出征、战后占城/被俘/撤退/下野、月结、AI大战略；多轮模拟调参（金粮系数、征兵成本、AI招募优先级）；AI整编上限缺陷由异源评审发现并修复。
- **M4 持久化/API**：SQLite三档、CAS乐观锁、覆盖单调版本、REST API、错误映射；集成/并发/重启测试通过。
- **M5 客户端**：原创水墨金铜UI；大厅三档/八势力；舆图24节点；内政/征兵/整编/出征对话框；武将/俘虏页；卡牌战场/目标高亮/响应窗口/战报；规则典籍102牌图鉴；桌面与移动端响应式；真实Edge E2E通过。
- **M6 联调/部署**：生产构建；E2E 38项；模拟8种子×72月0错误；独立GLM-5.3评审处置；Docker/Compose/守护脚本/README/验证报告落盘；启动本地生产守护服务并实测杀进程后自动拉起（新PID健康、三档空）。

## 交接要点

- 生产入口：`npm start` 或 `scripts/guardian.ps1`；默认8787，数据 `data/fenyan.sqlite`。
- 测试：`npm test`（74）、`npm run e2e`（38，需build与Edge）、`npm run sim -- --seeds 8 --months 72 --all-ai`。
- 未决/边界：Docker本机未实跑；公网托管需外部入口；P2-5全量状态/无鉴权为设计边界；v1.0不含外交/装备/在野搜索等扩展。

## 2026-12-25 · 公网部署

- 按用户明确授权部署到 `142.111.211.129`（Ubuntu26.04，系统Node22.22.1），新增自包含CJS构建 `dist/server/standalone.cjs`，幂等 `build:standalone` 纳入 `npm run build`。
- 远端安装 `/opt/fenyan-jiuzhou`、数据目录 `/var/lib/fenyan-jiuzhou`、专用系统账号fenyan、systemd单元 `fenyan-jiuzhou.service`，监听 `0.0.0.0:8787`；未触碰已有80端口应用与sing-box。
- 上线验收通过：公网健康/静态资源/UTF-8；公网创建曹操档并劝农v1→v2；旧v1写409；Edge公网打开并读取HUD；显式重启与SIGKILL后新PID自动恢复且进度保持；清理测试库后交付三空档。证据见 `docs/DEPLOYMENT.md`、`state/remote-deployment.json`、`docs/screenshots/21-remote-production.png`。
