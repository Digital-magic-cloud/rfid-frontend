# RFID 实验室设备借用系统 - 前端

基于 React + Vite + Ant Design 构建的实验室设备借用管理系统前端。

## 功能特性

- 设备借用登记（刷卡）
- 设备归还登记（刷卡）
- 管理员后台
- 借用记录查询
- 设备状态监控
- 逾期提醒

## 技术栈

- React 19
- Vite 8
- Ant Design 6
- Axios
- ECharts
- React Router

## 开发

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 构建生产版本
npm run build
```

## 环境变量

| 变量名 | 说明 | 默认值 |
|--------|------|--------|
| VITE_API_BASE | 后端 API 地址 | 空（同源） |

## API 配置

开发环境下，Vite 会自动代理 `/api`、`/rfid-events` 等请求到 `http://localhost:8080`。

生产环境需设置 `VITE_API_BASE` 指向后端服务地址。

## 项目结构

```
frontend/
├── public/
│   └── index.html
├── src/
│   ├── App.jsx       # 主应用组件
│   ├── App.css       # 样式
│   └── main.jsx      # 入口文件
├── index.html
├── vite.config.js    # Vite 配置
└── package.json
```

## 部署

### Sealos Devbox

1. 将此仓库连接到 Sealos Devbox
2. 设置环境变量 `VITE_API_BASE` 为后端服务地址
3. 运行 `npm install && npm run build`
4. 使用 `npm run preview` 或配置 Nginx 托管静态文件

### 静态托管

构建后的文件位于 `dist/` 目录，可部署到任意静态托管服务（Vercel、Netlify、Nginx 等）。
