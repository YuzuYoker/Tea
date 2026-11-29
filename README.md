# 茶韵山林 · 古树茶商城

> 客来茶当酒，韵满山林古树茶。

茶叶电商演示项目：**原生微信小程序**（WXML/WXSS/JS）+ **零依赖 Node.js 服务端** + **`/admin` 运营后台** + **个人 / 企业 CRM**。重点在真实打通零售下单、库存并发、订单快照、权限隔离、企业询价与 CRM。

![运营概览](docs/screenshots/admin-dashboard.png)

## 1. 快速开始

环境要求：**Node.js ≥ 24**（使用内置 `node:sqlite`，无需 `npm install`，无第三方运行依赖）。仓库自带 `.nvmrc`，可用 `nvm use` / `fnm use` 切换版本。

从 GitHub 克隆后直接启动：

```bash
git clone <你的仓库地址> tea-shop
cd tea-shop
npm start
```

> 首次启动会自动创建 `data/tea.db` 并写入演示数据，不需要手动建库，也不需要执行 `npm install`。

启动后：

| 入口 | 地址 |
|---|---|
| 运营后台 | http://127.0.0.1:3000/admin/ |
| 产品规划 HTML | http://127.0.0.1:3000/docs/product-plan.html |
| API 健康检查 | http://127.0.0.1:3000/api/health |
| 小程序请求地址 | http://127.0.0.1:3000 |

演示账号：

| 账号 | 密码 | 角色 | 权限 |
|---|---|---|---|
| `admin` | `Shanlin@Tea2026` | 超级管理员 super | 全部菜单，含个人 / 企业 CRM |
| `ops` | `Shanlin@Tea2026` | 运营专员 operator | 商品、库存、首页、订单、售后、询价；CRM 返回 403 |

> 以上是仓库内置的默认演示密码。部署到公网前请通过 `SEED_ADMIN_PASSWORD` / `SEED_OPS_PASSWORD` 环境变量覆盖，或在 [server/seed-credentials.js](server/seed-credentials.js) 中修改；已有数据库需要先 `npm run reset` 重建才会使用新密码。

可选环境变量（均有默认值，直接 `npm start` 即可）：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3000` | 服务端口 |
| `HOST` | `127.0.0.1` | 监听地址；真机调试改为 `0.0.0.0` |
| `DB_PATH` | `data/tea.db` | SQLite 文件路径 |
| `SEED_ADMIN_PASSWORD` | `Shanlin@Tea2026` | `admin` 初始密码，仅首次建库 / 重建时生效 |
| `SEED_OPS_PASSWORD` | `Shanlin@Tea2026` | `ops` 初始密码，仅首次建库 / 重建时生效 |

演示数据包含 6 个分类、19 个商品、演示订单 / 企业 / 询价 / 售后。重建数据：

```bash
# 先停止服务，再执行
npm run reset
```

> 重置数据库会让已存在的访客 token 失效；小程序下一次请求会自动创建新访客。

## 2. 小程序运行

工程是可直接导入的原生小程序。2026-11-18 已在**微信开发者工具模拟器**中实际运行，并通过 `miniprogram-automator` 自动走查了首页、全部商品、商品详情、购物车、我的、地址编辑、订单列表、企业询价、售后申请、我的询价 10 个页面，验证了首页轮播点击跳转与表单聚焦不位移；截图见 [docs/screenshots/mp/](docs/screenshots/mp/)。下单、支付、发货、售后主链路已按第 3 节演示路径在开发者工具中验收通过，金额 / 库存 / 幂等同时由 `npm test` 的 API 端到端测试覆盖。

导入步骤：

1. 打开微信开发者工具 → 导入项目 → 选择克隆后的仓库根目录（`project.config.json` 已设置 `miniprogramRoot: miniprogram/`）。
2. 仓库中的 `project.config.json` 使用 `touristappid`（游客模式），可直接在模拟器中运行本地接口；如需真机预览，导入时替换为自己的测试号 AppID。仓库不包含任何真实账号的 AppID / AppSecret。
3. 确认“详情 → 本地设置 → **不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书**”已勾选（`setting.urlCheck` 已设为 `false`）。
4. 先启动后端 `npm start`，再编译小程序。
5. 如需改端口，修改 [miniprogram/config.js](miniprogram/config.js) 的 `baseUrl`。

真机 / 局域网：

```bash
HOST=0.0.0.0 node server/index.js
# 然后将 miniprogram/config.js 的 baseUrl 改为电脑的局域网 IP，例如 http://192.168.1.8:3000
```

真机需要开启调试模式，且正式环境必须使用 HTTPS 白名单域名；本地 `http://127.0.0.1` 只适用于开发者工具模拟器。

## 3. 演示路径

### 3.1 个人零售全流程

1. 小程序首页 → 分类 / 搜索 → 商品详情。
2. 选择规格与数量 → 加入购物车。
3. 购物车勾选 → 去结算 → 新增收货地址。
4. 结算页展示商品、规格、数量、单价、运费（满 ¥299 包邮，否则 ¥12）与应付合计；点击“提交订单”。
5. 订单详情点击“立即支付（演示）”：只标记支付成功，不调用微信支付，不产生真实扣款。
6. 后台 → 订单管理 → 打开待发货订单 → 登记物流公司与运单号。
7. 小程序订单详情查看物流 → 确认收货 → 申请售后。
8. 后台 → 售后管理 → 处理并填写商家反馈；小程序可查看反馈。

### 3.2 企业询价支流程

1. 小程序首页“企业采购 · 节礼定制”或“我的 → 企业采购询价”。
2. 填写企业名称、联系人、电话、采购类型、意向商品、数量、预算、期望交期与说明，提交。
3. 成功页显示询价单号与“已进入企业 CRM”。
4. 后台 → 询价单 → 跟进（新询价 → 已联系 → 已报价 → 成交 / 流失），记录写入企业 CRM。
5. 后台 → 企业客户：查看自动建立 / 复用的企业与联系人；联系人自动关联当前访客。
6. 后台 → 个人客户：同一位客户的档案中会出现“关联企业联系人”。
7. 小程序 → 我的 → 企业采购身份 / 我的询价：查看该询价单与后台更新后的跟进状态。

### 3.3 后台即时生效与并发

- 后台修改商品价格 / 上下架 / 库存，小程序重新进入商品列表或详情即可看到，不是静态截图。
- 自动化测试用 20 个并发请求抢 2 件库存，恰好 2 单成功、库存归零；重复 `client_token` 并发 5 次只生成 1 单。

## 4. 技术架构

```
原生小程序（14 页 + 3 组件）
        │  wx.request / Bearer 访客 token
        ▼
零依赖 Node.js（node:http + node:sqlite）
        ├── /api/*        小程序 API
        ├── /api/admin/*  后台 API（scrypt 密码 + 会话说 + 角色守卫）
        ├── /admin/*      Vanilla JS 运营后台 SPA
        └── /static/*     生成的产品图 / 横幅 / 分类图
        ▼
data/tea.db（SQLite，WAL，刷新 / 重启后保留）
```

### 目录

```
README.md                   本文件
package.json                start / reset / test / verify:mp / assets / package
.nvmrc                      Node.js 24
.gitattributes              换行符 / 二进制文件规则
project.config.json         小程序工程配置（touristappid）
docs/
  product-plan.html         产品规划 HTML
  demo-and-verification.md  演示脚本与验证记录
  screenshots/              后台浏览器验证截图
  screenshots/mp/           小程序模拟器走查截图
server/
  index.js  app.js  db.js  schema.sql  seed.js  seed-credentials.js
  auth.js  http.js  util.js  crypto.js  tx.js  presenters.js
  routes/                   公开 API + admin API
  services/                 订单事务 / CRM
  public/admin/             后台 SPA
  public/images/            生成的品牌图片资产
miniprogram/
  app.js  app.json  app.wxss  config.js
  utils/                    API 封装 / 格式化
  components/               product-card / spec-popup / empty-state
  pages/                    14 个原生页面
scripts/
  generate_assets.py         Pillow 生成图片
  verify-miniprogram.mjs     小程序静态校验
  reset.js                   重建演示数据库
  package_submission.py      生成提交压缩包（排除数据库与本地配置）
tests/api.test.mjs          端到端 API 测试
data/                       运行时数据库，首次启动自动生成（gitignore）
```

## 5. 关键设计

### 5.1 服务端计价与快照

- 结算预览与下单只传 `sku_id + qty` 或购物车行 ID，**不传成交价**；服务端按 `skus.price_cents` 重新计算。
- 运费：满 ¥299 包邮，否则 ¥12，服务端计算。
- 下单快照包含商品名、规格名、图片、成交单价、数量、小计与收货地址；后台之后改价 / 改名不影响历史订单。

### 5.2 库存与并发（防超卖）

- 下单事务 `BEGIN IMMEDIATE`：幂等检查 → 校验商品 / 规格 / 库存 → 条件扣减 → 订单 / 明细 / 库存流水 → 清理购物车 → 提交。
- 条件扣减：`UPDATE skus SET stock = stock - ? WHERE id = ? AND stock >= ? AND status = 'on'`，并检查 `changes === 1`；任一失败整单回滚。
- 取消待付款订单条件更新为 `cancelled`，只有成功推进状态的事务才回补库存，重复取消不会重复释放。
- `UNIQUE(user_id, client_token)` 保证重复点击 / 并发提交只生成一单；冲突时返回已存在订单。
- 单进程同步 SQLite 天然串行；条件更新 + 事务 + 唯一索引保证多进程 / 并发客户端下仍不超卖。

### 5.3 支付与身份

- **演示支付**：`payment_mode = 'demo'`，订单详情 / 后台 / 文档均标注“模拟”；不调用微信支付，不产生真实扣款。真实支付必须由服务端回调确认，客户端不能直接标记已支付。
- **设备访客会话**：首次进入生成随机 token，服务端只存 SHA-256 哈希，90 天有效；小程序保存 token。所有地址 / 订单 / 购物车按 session `user_id` 过滤，跨用户读取返回 404。
- 这**不是微信授权**：没有 openid，清缓存 / 换设备会生成新访客；正式版需 `wx.login` + `code2Session` + 手机号验证。

### 5.4 个人与企业 CRM

- 个人客户：访客与零售订单自动关联，可维护标签、备注、服务记录，查看订单与地址。
- 企业客户：企业、联系人、联系方式、询价、跟进状态；同一企业按规范化名称复用，同一企业下按手机号复用联系人。
- 同一人关联：`enterprise_contacts.user_id → users.id`。询价提交时自动绑定当前访客；后台也可手动把联系人绑定到个人客户。个人档案与企业档案双向展示这层关联。
- 客户侧查看：小程序「我的 → 企业采购身份」或「我的询价」进入询价记录页，展示自己的询价单号、状态、企业、数量、预算、交期、意向商品与需求说明；后台的内部跟进记录不暴露给客户。
- 权限：运营专员不可访问 CRM（服务端 403），超级管理员可见。

### 5.5 数据持久化

SQLite 文件 `data/tea.db`（WAL 模式），会话、订单、地址、标签、记录、询价全部落盘；重启后仍可读取。库存每次变动写入 `stock_movements`，可追溯下单、取消、后台调整。

## 6. 验证

```bash
npm test          # 12 个业务场景（Node 统计 13 项，含父套件）
npm run verify:mp # 原生小程序静态校验
```

实际结果（2026-11-18 复跑）：

```
✔ 公共目录、静态资源与后台入口
✔ 后台鉴权与角色权限
✔ 访客隔离与地址归属
✔ 服务端计价、订单快照与后台改价隔离
✔ 重复提交幂等
✔ 并发抢库存不超卖
✔ 取消释放库存与非法状态流转
✔ 发货、物流、确认收货与售后台账
✔ 购物车、服务端预览与失效商品
✔ 个人 CRM 识别同一用户并保存标签与记录
✔ 企业询价自动建企业与联系人并关联个人客户
✔ 重启后数据、会话与订单持久化
12 个场景全部通过（Node test runner 统计 13 / 13 项）

小程序静态校验：14 个页面 · 3 个组件 · 127 个事件绑定 · 15 个 JSON · 9 个图片引用
✓ 通过
```

后台还使用 Playwright 在真实浏览器中验证了：登录、概览、商品编辑、订单详情与发货、售后详情、个人客户档案、企业档案、询价详情、轮播与库存页面。截图见 `docs/screenshots/`，详细记录见 [docs/demo-and-verification.md](docs/demo-and-verification.md)。

小程序方面：已在微信开发者工具中完成完整功能验收，覆盖加购、结算、演示支付、后台发货、确认收货、售后反馈，以及企业询价提交与 CRM 关联；自动化走查、按钮与输入框校验、页面截图保存在 `docs/screenshots/mp/`。接口正确性同时由 `npm test` 覆盖。导入步骤见第 2 节。

## 7. 需求对照（摘要）

| 需求 | 实现 |
|---|---|
| 产品规划 HTML（主流程 / 支流程 / 菜单角色 / 数据结构 / 3 问 / 实施顺序） | [docs/product-plan.html](docs/product-plan.html) |
| 分类、详情、规格、购物车增删改 | 小程序 home / category / product / cart |
| 结算展示商品 / 规格 / 数量 / 价格 / 运费 / 合计；无企业字段 | checkout + `POST /api/orders/preview` |
| 收货人 / 电话 / 地址；服务端校验 / 快照 / 防重复下单 | address-*、订单事务、`UNIQUE(user_id, client_token)` |
| 演示支付；五种订单状态；物流 / 取消 / 确认收货 / 售后 | order-detail、orders、aftersale、admin 订单 / 售后 |
| 不得读取他人地址或订单 | 按 session `user_id` 过滤；测试覆盖 404 |
| 管理员登录 / 服务端权限 | `/admin` + scrypt + 会话 + 角色守卫 |
| 商品编辑、上下架、规格库存，客户端可见 | admin products / inventory + 公共 catalog API |
| 订单列表、发货、售后处理 | admin orders / aftersales |
| 库存扣减 / 释放 / 并发说明 | 条件更新 + 事务 + 唯一索引；测试；本文第 5.2 节 |
| 个人 CRM 自动关联同一用户 | users + orders + crm_records + admin customers |
| 企业 CRM / 联系人 / 询价 / 跟进 | enterprises / contacts / inquiries + admin 页面 |
| 独立企业询价表单 → 后台可见 | 小程序 inquiry + admin inquiries |
| 同一人零售 + 企业联系人关联 | `enterprise_contacts.user_id` + 双向展示 |
| 访客会话局限、数据持久化 | 设备 token + SQLite + 本文 5.3 / 5.5 |
| 客服 / 关于 / 首页内容 | 小程序“我的”、后台轮播 |

## 8. 已知限制

- 访客身份不是微信授权；清除缓存 / 换设备会生成新用户。
- 演示支付不接真实微信支付、不产生扣款；退款 / 发票未实现。
- 待付款没有超时自动取消（当前手动取消并释放库存），正式版建议 15 分钟 + 定时任务。
- 物流展示商家登记的发货信息与状态时间线，不接第三方快递轨迹查询。
- 多版本 PDF 报价属企业询价后续扩展。
- 小程序本地开发使用 `http://127.0.0.1`，真机需局域网 IP + 调试模式或 HTTPS 隧道；正式环境需 HTTPS 域名白名单。
- 工程默认使用 `touristappid` 游客模式；真机预览 / 正式发布时需替换为自己的 AppID，不能用于正式上线。
- 后台不提供管理员账号自助管理；两个角色以种子账号演示。
- 商品图片无上传功能，使用内置素材选择 + 自定义 URL；正式版应接对象存储。
- 地址 / 手机号等演示数据仅保存在本机 SQLite；正式上线需隐私政策、授权与合规处理。

## 9. 常见问题

**端口被占用**：`PORT=3001 node server/index.js`（PowerShell 用 `$env:PORT=3001; node server/index.js`），同时修改 `miniprogram/config.js` 的 `baseUrl`。

**小程序显示“无法连接后端服务”**：确认 `npm start` 正在运行、`baseUrl` 与端口一致、开发者工具已关闭合法域名校验。

**后台 401 / 登录过期**：后台 token 存 localStorage，7 天过期；重新登录即可。

**重置后小程序看不到原订单**：数据库重置会清空会话与数据，访客 token 失效；小程序会自动创建新访客，这是演示版身份局限。

**图片不显示**：确认后端已启动；产品图通过 `/static/images/...` 提供，开发者工具需关闭域名校验。真机需 HTTPS。

## 10. AI 协作与交付方式

AI 协作与验证是本项目的重点之一，这里如实记录工作方式：

- **需求拆分**：以需求文档为唯一需求源，先拆成 C 端购物、零售订单、运营后台、个人 CRM、企业 CRM、产品规划六块，再按「数据模型 → API → 小程序 / 后台 → 测试」的顺序实现。
- **AI 参与范围**：使用 Claude Code 生成脚手架、页面、服务端事务、种子数据、Pillow 图片与测试；所有生成结果经过阅读、运行和修正（例如库存并发扣减、输入框聚焦位移、后台头像居中）。
- **验证优先**：每个模块完成后运行 `npm test`（13/13）和 `npm run verify:mp`；后台用 Playwright 实际登录点击，小程序用 `miniprogram-automator` 在微信开发者工具中走查并截图。没有把「代码生成成功」当作「功能验证成功」。
- **如实标注边界**：演示支付、设备访客身份和未实现项都写在 README 与验证文档中，不冒充微信登录或真实支付。
- **交付包**：`npm run package` 生成 `dist/chayun-shanlin-submission-YYYYMMDD.zip`，包含源码、产品规划 HTML、README、测试与截图，排除 SQLite 数据库、`project.private.config.json` 和本地工具缓存；解压后 `npm start` 会自动重建演示数据。

## 11. 安全与隐私

本仓库按「可直接开源 / 可直接克隆运行」整理：

- **不包含任何密钥或凭据**：没有 `.env`、AppSecret、私钥、云服务 token；`project.config.json` 使用 `touristappid` 游客模式，不绑定真实小程序账号。
- **不提交本机运行状态**：`data/`（SQLite / WAL）、`project.private.config.json`（开发者工具本机配置）、`.playwright-mcp/`（浏览器缓存）、`dist/`、日志与编辑器配置均已写入 `.gitignore`。克隆后首次 `npm start` 会自动重建演示数据库。
- **演示数据均为虚构**：种子数据中的姓名、手机号、企业、地址仅用于本地演示，不对应真实个人或企业。
- **演示账号仅限本地**：`admin / Shanlin@Tea2026`、`ops / Shanlin@Tea2026` 是公开的默认演示凭据。若把服务部署到公网或用于真实业务，必须先通过 `SEED_ADMIN_PASSWORD` / `SEED_OPS_PASSWORD` 覆盖（或修改 [server/seed-credentials.js](server/seed-credentials.js)）并重建数据库，再接入真实登录、HTTPS、权限与隐私合规措施。
- **演示支付不代表真实交易**：所有支付均为本地状态标记，不调用微信支付，不产生扣款。

如果在自己的分支里曾提交过 `.env`、数据库或私钥，请先轮换对应凭据，再用 `git filter-repo` 等工具从历史中清除；仅删除文件或加入 `.gitignore` 不会清除已有提交历史。
