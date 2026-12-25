# 公网生产部署记录 · 2026-12-25

## 访问地址

**<http://142.111.211.129:8787>**

三个公共存档位现为干净初始状态（`occupied:0`），可直接打开选择势力开局。生产规则版本 `1.0.0`，schema `1`。

## 主机与隔离边界

| 项目 | 实际值 |
|---|---|
| 主机 | `142.111.211.129`，SSH 端口 22，Ubuntu 26.04 LTS x86_64，2 vCPU / 1.9GiB RAM / 45GiB 可用磁盘 |
| 运行时 | 系统 `/usr/bin/node` v22.22.1，内置 `node:sqlite`（SQLite 3.46.1），无需远端 npm 依赖 |
| 应用目录 | `/opt/fenyan-jiuzhou`，root:fenyan，目录750/文件640，服务用户只读 |
| 持久化数据 | `/var/lib/fenyan-jiuzhou/fenyan.sqlite`（WAL/SHM 同目录），fenyan:fenyan，目录750/文件640 |
| 服务账号 | 专用系统账号 `fenyan`，shell `nologin`，无 home 创建 |
| systemd 单元 | `/etc/systemd/system/fenyan-jiuzhou.service`，`enabled`、`active(running)`，`Restart=always`、`RestartSec=3` |
| 监听 | `0.0.0.0:8787`，pid变化见验证记录 |
| 日志 | `journalctl -u fenyan-jiuzhou.service`（SyslogIdentifier `fenyan-jiuzhou`） |
| 现有服务 | `/opt/zai-lai-yi-ju` 的80端口 Node 服务、sing-box 443/8443均未修改，验收时仍 active |

远端没有安装 Docker，因此本次采用**自包含生产包 + systemd + 专用非特权用户**，没有改动系统 Node 或安装额外软件包/服务。`Dockerfile`、`docker-compose.yml`仍保留供支持 Docker 的主机使用。

## 构建产物与发布方式

- 本地 `npm run build` 生成 `dist/client`、服务器 ESM 包，以及新增的 `dist/server/standalone.cjs`。
- `standalone.cjs` 由 esbuild 以 `platform=node, format=cjs, target=node22` 打成单一自包含文件（约1.35MB），只引用 Node 内置模块，包括 `node:sqlite`。因此远端只需系统 Node22 与前端静态资源，不用上传 `node_modules` 或在服务器安装依赖。
- 发布压缩包只包含 `dist/client`、`dist/server/standalone.cjs`、`package.json`。远端通过 SFTP 上传后用 SHA-256 校验（`cf0e03a5c0e65af9653c40991eb171cc383a9353ba90bd393050c81ba7ffcfbd`），解压到新目录、修正属主权限、替换应用目录，再 `daemon-reload` + `restart`。
- 部署凭据仅从临时进程环境读取，用于当次 SSH/SFTP；未写入源码、单元文件、数据库、日志或文档。所有临时传输脚本已清理。

### systemd 单元要点

```ini
[Service]
Type=simple
User=fenyan
Group=fenyan
WorkingDirectory=/opt/fenyan-jiuzhou
Environment=NODE_ENV=production
Environment=HOST=0.0.0.0
Environment=PORT=8787
Environment=DATA_DIR=/var/lib/fenyan-jiuzhou
ExecStart=/usr/bin/node /opt/fenyan-jiuzhou/dist/server/standalone.cjs
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/fenyan-jiuzhou
```

`ProtectSystem=strict` 使应用代码与系统只读，唯一可写路径为持久化数据目录；服务以非特权 `fenyan` 运行。

## 远端运维速查（在服务器 root shell 执行）

```bash
systemctl status fenyan-jiuzhou.service --no-pager
systemctl restart fenyan-jiuzhou.service
systemctl stop fenyan-jiuzhou.service
systemctl start fenyan-jiuzhou.service
journalctl -u fenyan-jiuzhou.service -n 80 --no-pager
curl -fsS http://127.0.0.1:8787/api/health
ss -ltnp | grep 8787
```

更新版本：本地重新 `npm run build`，重新上传新 `dist` 自包含包并按相同校验/替换流程部署，`systemctl restart`。数据目录在 `/var/lib/fenyan-jiuzhou`，不随代码目录替换丢失。备份时建议在停服后复制 `fenyan.sqlite`（及当时 WAL/SHM），或使用 SQLite 在线备份命令。

## 上线实测证据（2026-12-25）

以下均从**开发机经公网 `http://142.111.211.129:8787`**或远端 systemd 实际执行，不是仅本机测试：

1. **健康与静态资源**：`GET /api/health` → 200，UTF-8 正确解码 `name=烽烟九州`、`rulesVersion=1.0.0`、`slots=[1,2,3]`；首页标题「烽烟九州 · 山河为局，名将为牌」；JS `index-C-IgNiF3.js` 379450 bytes、CSS `index-BECBrpiY.css` 95253 bytes，均200且 MIME 正确。
2. **公网写入与乐观锁**：经公网 `POST /api/saves/1/new {factionId:"cao"}` → 201，版本v1、金800；经公网执行许昌劝农 → 200，v2、农业62→71、金800→720、政令4→3；再用旧v1提交结束月令 → **409 VERSION_CONFLICT**并带最新v2，未覆盖进度。
3. **公网真实浏览器**：Edge 无头模式访问公网地址，HTTP200、无JS异常/控制台错误；看到1号档「曹操、190年正月、进度v2」；点「继续逐鹿」进入朝堂，HUD显示金720、政令3/4，24个城池节点、默认选中许昌。验收用存档已清理，最终再次打开公网只剩三个空档，真实浏览器截图存 [screenshots/21-remote-production.png](screenshots/21-remote-production.png)。
4. **systemd 显式重启**：重启前 MainPID 314535 → 重启后314809，`active/enabled`；重启后在公网读取1号档仍 v2、农业71、金720，证明数据已落盘到 `/var/lib/fenyan-jiuzhou`。
5. **模拟崩溃自动拉起**：对314809发送 `SIGKILL`；systemd 日志显示 `Failed with result 'signal'` → `Scheduled restart job` → 新 MainPID **314831** active(running)；随后公网读取仍 v2、农业71、金720。再清理测试库并启动新进程 **314949**。
6. **交付状态**：删除仅用于验收的测试 SQLite 后重启，`GET /api/health` `occupied:0`，`GET /api/saves` 三档全部 `occupied:false,version:0`；真实浏览器显示在线徽标与三个空档。持久目录重新生成 `fenyan.sqlite`、`-wal`、`-shm`，属主fenyan。
7. **隔离**：现有 `zai-lai-yi-ju.service`（80端口）与 `sing-box.service`（443/8443）验收前后均 active，未修改其代码、配置或端口。新服务只监听8787并新增 `/opt/fenyan-jiuzhou`、`/var/lib/fenyan-jiuzhou`、对应 systemd unit/账号。

机器可读摘要在 `state/remote-deployment.json`。

## 安全建议

- 本次按用户明确指示使用 root 密码 SSH。该口令不会写入文件；建议部署后改为 SSH 密钥登录并轮换 root 口令、关闭口令认证。
- 应用本身无账号鉴权，三档为公共协作存档；任何能访问 URL 的人均可读取/继续/二次确认覆盖。公网 HTTP 为明文传输，若后续有真实玩家，建议加域名、HTTPS、反向代理限流或访问控制。
- `GAME_SEED` 未设置，线上使用加密随机种子，QA 固定种子不进入生产。
