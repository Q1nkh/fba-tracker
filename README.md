# FBA 货件全链路追踪管理系统

支持多人协作的 FBA 货件追踪 Web 应用，覆盖从创建到入仓的 9 阶段全链路管理。

## 功能特性

- 🔐 **多人登录**：Supabase Auth 邮箱密码认证，支持 2-5 人团队
- 📦 **货件管理**：手动录入 / CSV 批量导入 / Excel 导入
- 📅 **9 阶段追踪**：已创建→已发货→已到货代仓→ETD离港→ETA到港→清关中→陆运中→已提柜→已入仓
- 🔍 **搜索筛选**：按货件编号、SKU、追踪码搜索；按状态/国家/渠道/日期筛选
- ⚠️ **超时预警**：红色高亮超时货件 + 浏览器桌面通知
- 🔄 **货代同步**：对接樱桃国际货代系统 (cherry.nextsls.com) 自动拉取状态
- 📥 **数据导出**：一键导出 CSV

## 快速部署

### 第一步：创建 Supabase 项目

1. 访问 [supabase.com](https://supabase.com) 注册/登录
2. 点击 **"New project"** 创建新项目
3. 记住项目名称，设置数据库密码
4. 创建完成后，进入 **Settings → API**，复制：
   - `Project URL`（格式：https://xxxxx.supabase.co）
   - `anon public` key

### 第二步：配置数据库

1. 在 Supabase 控制台进入 **SQL Editor**
2. 点击 **"New query"**
3. 将本项目 `supabase-schema.sql` 的全部内容粘贴进去
4. 点击 **"Run"** 执行（会创建表、索引、触发器、RLS 策略）

### 第三步：配置前端

1. 打开 `app.js`
2. 修改第 6-7 行：
   ```js
   const SUPABASE_URL = "https://你的项目ID.supabase.co";
   const SUPABASE_ANON_KEY = "你的anon key";
   ```

### 第四步：关闭邮箱确认（可选，方便测试）

1. Supabase 控制台 → **Authentication → Settings**
2. 取消勾选 **"Enable email confirmations"**（测试阶段建议关闭）
3. 点击 **Save**

### 第五步：部署到 Vercel

1. 将整个项目文件夹上传到 GitHub 仓库
2. 访问 [vercel.com](https://vercel.com) 用 GitHub 登录
3. 点击 **"Add New → Project"**，选择你的仓库
4. 无需修改任何配置，直接点击 **"Deploy"**
5. 部署完成后获得链接（如 https://xxx.vercel.app）

### 本地测试

直接用浏览器打开 `index.html` 即可本地使用（需先完成 Supabase 配置）。

## 项目结构

```
├── index.html          # 主页面（登录 + 主应用）
├── style.css           # 样式
├── app.js              # 应用逻辑（需配置 Supabase 密钥）
├── supabase-schema.sql # 数据库建表脚本
├── api/
│   └── forwarder.js    # 货代系统 API 代理（Vercel Serverless）
├── vercel.json         # Vercel 部署配置
└── README.md
```

## 使用说明

### 注册账号
打开网页后，点击「立即注册」，输入邮箱和密码创建账号。团队成员各自注册即可。

### 新增货件
点击「+ 新增货件」，填写货件信息。必填项：**货件编号**。各状态日期可在「各阶段实际日期」部分填写。

### CSV 导入
1. 准备好 CSV 或 Excel 文件，表头使用中文（如"货件编号""追踪码""SKU"等）
2. 点击侧边栏「导入 CSV/Excel」，选择文件
3. 预览确认后点击「确认导入」

### 货代同步
1. 部署到 Vercel 后，点击顶部「🔄 同步货代」按钮
2. 系统会自动登录 cherry.nextsls.com 拉取最新状态
3. 自动匹配追踪码更新对应货件

### 超时提醒
- 黄色背景：即将超时
- 红色背景：已超时
- 打开页面 2 秒后自动弹出浏览器桌面通知（需授权）

## 技术栈

- **前端**：原生 HTML/CSS/JS（Vanilla JS）
- **后端/数据库**：Supabase（PostgreSQL + Auth）
- **部署**：Vercel（静态站点 + Serverless Functions）
- **第三方库**：Supabase JS SDK、Papa Parse（CSV）、SheetJS（Excel）

## 许可

MIT License
