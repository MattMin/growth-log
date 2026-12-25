# Growth Log - 宝宝成长记录

[English](README.md) | 中文

一款用于记录和追踪宝宝成长数据的 Web 应用，支持身高、体重、头围的记录与可视化，并可在 WHO / CDC 生长曲线上查看宝宝的发育百分位。

## 功能特性

- **宝宝管理** — 添加多个宝宝，记录姓名、出生日期、性别，支持早产儿矫正月龄，支持自定义头像
- **成长数据记录** — 记录体重 (kg)、身高 (cm)、头围 (cm)，支持编辑和删除
- **BMI** — 由同一条记录的身高和体重计算，在概览、曲线和历史记录中展示，支持历史记录和 CSV 导入的数据。
- **生长曲线图** — 基于 Chart.js，叠加 WHO / CDC 百分位参考线 (P1–P99)，图表右侧直接标注 P3/P50/P97 数值，X 轴自动适配数据范围
- **生长标准** — WHO（体重 0–10 岁，身长/身高 0–18 岁，头围 0–5 岁）和 CDC（体重、身长/身高 0–18 岁，头围 0–3 岁）
- **CSV 导入/导出** — 批量导入历史数据或导出备份，格式：`Date, Weight (kg), Height (cm), Head Circumference (cm)`
- **通过 ID 导入** — 在新设备使用一次性分享 ID 导入数据，支持同步模式（共享数据）和独立副本模式
- **深色 / 浅色模式** — 跟随系统偏好或手动切换
- **Supabase 云同步** — 通过 Supabase 存储数据，支持跨平台数据同步；未配置时自动使用 localStorage
- **Vercel 部署** — 开箱即用，支持一键部署到 Vercel

## 测量记录与 CSV

日期使用 YYYY-MM-DD，范围从出生当天到本机今天。CSV 也支持 YYYY/M/D 和 M/D/YYYY。表头须包含 Date 和至少一个测量列，数值须为正数，单位写在表头。空白单元格保留已有值。

同一天的互补行会合并，重复导入不变的记录会跳过。同日同一指标有冲突或已有多条历史记录时，整天跳过并提示核对，不删除历史数据。导入前会重新读取记录，若预览变化需再次确认。逐条写入中途出错会停止，已保存部分保留，核对后可重选文件重试。

## 生长参考数据与验证

参考数据来自 [WHO 儿童生长标准](https://www.who.int/tools/child-growth-standards/standards)、[WHO 2007](https://www.who.int/tools/growth-reference-data-for-5to19-years) 和 [CDC 2000](https://www.cdc.gov/growthcharts/cdc-data-files.htm)。项目保留 18 岁的展示上限。原始文件链接和 SHA-256 见 [来源清单](scripts/growth-sources.json)。

- 图表和列表将出生日至测量日的实际天数除以 30.4375，按实际月龄计算。首页按日历显示年龄，早产儿另显示从预产日起算的校正年龄。
- WHO 前 60 个月使用逐日及整月 LMS 参数，此后使用月表。CDC 保留半月节点，体重和身高在 24 月龄切换到儿童表。两套标准均假定 24 月龄前测量卧位身长，之后测量站立身高。历史记录未存储测量姿势。
- 节点间线性插值 L、M、S，再计算标准正态百分位。超出参考年龄或数据无效时显示「—」。低于 P1 或高于 P99 仅标记范围。
- BMI 的参考范围为 WHO 出生至 18 岁、CDC 2 至 18 岁，2 岁和 18 岁的边界以生日为准。2 岁前选择 CDC 时，聚焦测量区间只显示个人曲线。CDC 高于 P95 时采用 2022 扩展算法。BMI 与百分位在展示时计算，无需数据库迁移。[WHO 儿童 BMI 标准](https://www.who.int/toolkits/child-growth-standards/standards/body-mass-index-for-age-bmi-for-age) · [WHO 5–19 岁 BMI 参考](https://www.who.int/tools/growth-reference-data-for-5to19-years/indicators/bmi-for-age/) · [CDC 扩展数据与算法](https://www.cdc.gov/growthcharts/extended-bmi-data-files.htm)
- 使用 Node.js 22.12+ 运行 `npm test` 进行离线测试。使用 Python 3.9+ 和 openpyxl 运行 `python3 scripts/generate-growth.py --check` 下载原表、校验摘要及官方百分位列，并对照仓库内的 JSON。去掉 `--check` 可重新生成。已有按清单命名的源文件时可加 `--cache 目录` 离线验证。

## 技术栈

- **框架**: Next.js 16 (App Router, TypeScript)
- **样式**: Tailwind CSS v4
- **图表**: Chart.js + react-chartjs-2
- **数据解析**: PapaParse
- **云存储**: Supabase
- **部署**: Vercel

## 快速开始

### 安装依赖

```bash
npm install
```

### 本地开发

```bash
npm run dev
```

访问 [http://localhost:3000](http://localhost:3000) 查看应用。

### 构建

```bash
npm run build
```

## Supabase 配置（可选）

如需启用云存储与跨设备同步，在 [Supabase](https://supabase.com/) 创建项目后，配置环境变量：

```bash
cp .env.local.example .env.local
```

填入以下变量：

- `NEXT_PUBLIC_SUPABASE_URL` — 项目 URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — 匿名密钥 (anon key)

### 权限与旧数据迁移

请按 [Supabase 配置和迁移指南](supabase/README.md) 操作。维护期间执行 [01-access.sql](supabase/01-access.sql)，开启匿名登录并按下方升级顺序切换客户端。已有宝宝需核实归属后逐个执行 [02-bind-owner.sql](supabase/02-bind-owner.sql)。旧 UUID 仅供已有成员重新显示。新设备使用分享 ID，所有者另存恢复 ID。

云端多设备同步请同时按 [第二批升级指南](supabase/VERSIONING.md) 操作。部署前执行 04，部署后执行 05 并用 08 验证。07 为可选的单组历史数据合并，需先人工核对。

未配置 Supabase 时，应用会自动使用浏览器 localStorage 存储数据。

## 项目结构

```
src/
├── app/                    # Next.js App Router 页面
│   ├── dashboard/
│   │   ├── baby/[id]/      # 宝宝详情（曲线图/数据列表）
│   │   └── page.tsx        # 宝宝管理列表
│   ├── layout.tsx          # 根布局
│   └── page.tsx            # 登录/首页
├── components/             # UI 组件
│   ├── BabyCard.tsx        # 宝宝信息卡片（左滑编辑/删除）
│   ├── BabyForm.tsx        # 添加/编辑宝宝表单
│   ├── CsvImport.tsx       # CSV 数据导入
│   ├── GrowthChart.tsx     # 生长曲线图
│   ├── GrowthRecordForm.tsx # 记录成长数据表单
│   ├── GrowthRecordList.tsx # 成长数据列表
│   ├── Header.tsx          # 页头导航
│   ├── ImportById.tsx      # 通过ID导入宝宝
│   └── ThemeToggle.tsx     # 主题切换按钮
├── contexts/               # React Context
│   ├── DataContext.tsx     # 数据层（Supabase / localStorage）
│   └── ThemeContext.tsx    # 主题管理
└── lib/                    # 工具库
    ├── cloudkit.ts         # CloudKit JS 封装（已废弃）
    ├── growth-standards.ts # WHO & CDC 生长标准数据
    ├── local-storage.ts    # localStorage 存储
    ├── supabase.ts         # Supabase 客户端
    └── types.ts            # TypeScript 类型定义
```

## 部署到 Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/MattMin/growth-log)

或通过 CLI：

```bash
npx vercel
```

## License

MIT
