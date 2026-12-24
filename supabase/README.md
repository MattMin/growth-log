# Growth Log 云端权限切换

适用于新项目和按旧版 README 建表的项目。全程在目标项目的 SQL Editor 中以管理员身份执行。前端只需要项目 URL 和公开 Key。不要把数据库密码、secret Key 或 service_role 放进前端。本目录不需要 CLI、Edge Functions 或 Realtime。

**已完成首次配置的项目** 直接按 [第二批同步升级指南](VERSIONING.md) 进行，无需重新绑定。新项目按下文配置时也需在启动客户端前执行 04，启动新版后执行 05 和 08。

## 1. 备份与检查

1. 已上线的项目先暂停写入，备份数据库并验证可恢复性。保存旧宝宝 UUID 和各设备对应关系，保留原浏览器站点数据。CSV 只能备份测量值，不能替代数据库备份。建议先在独立测试项目演练。
2. 分段执行 [00-preflight.sql](00-preflight.sql)。新项目无结果正常。旧项目请核对两个原表的列、UUID 默认值、记录外键与 [01-access.sql](01-access.sql) 开头一致，记下宝宝和测量记录总数。若缺 avatar 列、存在自定义策略、同名函数/表、独立列授权或已有 growth_private 用途，先人工核对，勿直接覆盖。检查其他视图或提权函数有无绕过这两张表的权限。旧库若曾公开，收紧权限不能撤回已被复制的数据。
3. 确认 Data API 已启用并暴露 public，**不要暴露 growth_private**。若项目还有其他应用，先检查它们面向 authenticated 的策略。Supabase 匿名登录用户也使用 authenticated 角色。只允许已注册用户的其他业务需另行限制。
4. 选定维护窗口。旧客户端在权限切换后会失去原有直接访问能力。不要让旧版客户端与新版数据库长期混用。

## 2. 切换权限及客户端

1. 将 [01-access.sql](01-access.sql) 整份一次执行。脚本在单个事务中安装表、索引、RLS、列权限和 RPC。仅移除已知旧策略并重建本项目策略，遇到未识别策略会中止。失败时如仍在事务中先执行 `rollback;`，排查后重试。重复执行保留已有成员、凭证和业务数据。脚本不会自动认领历史宝宝。
2. 分段运行 [03-verify.sql](03-verify.sql)。记录数应与备份前一致。三张公开表的 rls_enabled 均为 true，anonymous_access 与 client_truncate 均为 false。策略只应有 own_membership、member_read、member_update、member_records。三个 public RPC 的 elevated 和 anon_execute 为 false，authenticated_execute 为 true。异常时保持维护状态。
3. 在 Supabase Dashboard 的 **Authentication → Sign In / Providers** 开启允许新用户注册及 **Allow anonymous sign-ins**，保存。确认 Auth 的匿名注册频率限制适合家庭设备数量。公开部署前配置防滥用措施。当前客户端没有验证码组件，若 Auth 强制 CAPTCHA，先接入验证码并向 signInAnonymously 传入 captchaToken，再开放入口。不要为此关闭既有安全保护。
4. 在项目设置中取得项目 URL 和 publishable Key（已有 legacy anon Key 也可）。保持应用原环境变量名 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY`。切换环境变量后重新构建客户端。两项均不配置时继续用本地模式。使用 HTTPS 或 localhost，确保浏览器允许站点存储。不同域名、浏览器和隐私窗口会产生不同身份。
5. 按 [同步升级指南](VERSIONING.md) 执行 04，再启用新版应用，刷新页面，展开首页「本机身份与恢复」，复制本机用户 ID，在 Authentication → Users 核对。注册或网络出错时先修复配置，勿清除站点数据。执行 05 和 08 后，新项目可直接跳至第 4 节。

## 3. 绑定旧宝宝

旧数据没有可信的创建者字段。升级后未分配所有者的宝宝会暂时不可见，数据仍在库中。旧 UUID 和浏览器保存的 ID 仅用于定位，**不能证明归属**。

1. 在已核实的所有者设备上打开新版首页。展开「本机身份与恢复」，核对旧宝宝 ID 和该设备的本机用户 ID。若旧 ID 已丢失，可从 03 的待绑定清单定位，再由管理员独立确认原始归属。不要按第一位提交 ID 的人自动分配。
2. 复制 [02-bind-owner.sql](02-bind-owner.sql)，把 REPLACE_BABY_UUID 替换为旧宝宝 ID，REPLACE_AUTH_USER_UUID 替换为已核实的本机用户 ID。保留单引号。每个宝宝执行一次。同一绑定可重复执行，已有其他所有者会报错。不要将替换后的文件提交到 Git。
3. 所有者刷新首页，核对头像、出生日期和历史记录，进入「共享与恢复」生成恢复 ID 并存入密码管理器。旧设备和家人通过新的分享 ID 分别导入，选择「同步数据」。不要给每个设备重复分配 owner。
4. 再执行 03。逐一核实待绑定清单，暂时无法确认的保持未绑定。身份存在成员关系时外键会阻止删除对应 Auth 用户，勿批量清理匿名用户。

## 4. 使用规则和验收

| 操作 | 预期结果 |
| --- | --- |
| A 新建宝宝 | A 成为唯一 owner，可保存恢复 ID。新建独立副本也需单独生成恢复 ID |
| B 在另一浏览器打开 | 初始看不到 A 的数据。仅粘贴宝宝 UUID 不能预览或加入 |
| A 生成分享 ID，B 预览并选择同步 | 预览只返回姓名。成功导入后 B 为 editor，可共同编辑资料、增删改测量记录、导入导出 CSV，不能管理成员。双方刷新查看变化 |
| A 再次生成分享 ID，C 选独立副本 | 在一次数据库事务中复制资料、头像和全部记录。C 只取得副本的所有权，编辑不影响原记录 |
| 本机左滑移除 | 只在本机隐藏。用宝宝 UUID 同步导入或在「本机身份与恢复」重新显示。不会退出共享 |
| A 作废分享 ID 或移除成员 | 作废仅影响待用 ID。移除成员还会作废待用分享 ID。被移除者下一次数据库访问被拒，刷新后不再显示。已下载或导出的数据无法撤回 |
| 用恢复 ID 换设备 | 在「通过 ID 导入」粘贴恢复 ID 并确认。新设备接管所有权，原所有者失去权限，待用分享 ID 作废，共同编辑者保留。立即保存新恢复 ID，检查成员列表 |

每个宝宝同时最多有一个有效分享 ID 和一个恢复 ID。分享 ID 在 24 小时内可用一次，预览不消耗。恢复 ID 无固定到期时间，重置或使用后旧值失效。数据库仅存摘要。凭证仅在生成时显示，复制后注意剪贴板同步，不要写入 URL、日志或工单。若响应中断，先刷新确认是否已加入或成为所有者，再由所有者重新生成凭证。每个登录身份每个自然分钟最多 30 次预览、导入及恢复请求合计，另需配置网关和 Auth 限流。

如果浏览器身份和恢复 ID 同时丢失，必须走管理员人工核验流程。02 不允许覆盖当前所有者。不要把恢复 ID 当作家庭分享 ID，或将原始 UUID 当作恢复凭证。

## 故障与回退

- 如果列表空白，先核实环境、当前 Auth 用户、成员关系和本机隐藏列表。接口报找不到函数或关系时检查 Data API 暴露的 schema 及缓存，可在 SQL Editor 执行 `notify pgrst, 'reload schema';`。
- 切换后有故障先暂停客户端写入，保留 RLS。优先修正配置或新版客户端。需要恢复备份时先在隔离环境恢复并比对切换后的增量数据，重新收紧权限后再开放。不要恢复原先的全开放策略或单独回滚旧客户端。
- 运行 `npm ci`、`npm test`。权限测试使用内存 PostgreSQL，模拟 Supabase 角色和 auth.uid()，不会读取线上数据。真实 Auth、Data API 与浏览器多设备验收须在配置后按第 4 节完成。

参考 [匿名登录](https://supabase.com/docs/guides/auth/auth-anonymous)、[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)、[Data API 权限](https://supabase.com/docs/guides/api/securing-your-api)、[数据库函数](https://supabase.com/docs/guides/database/functions)。
