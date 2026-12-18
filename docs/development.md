# 开发与部署

## 主要目录

| 路径 | 职责 |
| --- | --- |
| `src/core/` | 数据类型、几何计算、材质、排样、导入导出和单元测试 |
| `src/components/` | 项目列表、编辑面板、2D 画布、3D 预览和采购页 |
| `src/hooks/` | 编辑历史、选区、键盘操作、自动保存和采购计算 |
| `src/storage/` | IndexedDB 读写 |
| `src/workers/` | 采购排样 Worker |
| `src/styles/` | 基础样式和响应式布局 |
| `scripts/` | 桌面和移动端浏览器测试 |

## 测试

按 [README](../README.md) 安装依赖。使用 `npm test` 运行核心测试，使用 `npm run test:watch` 监测文件变化并重跑。

浏览器测试使用 `playwright-core` 和本机 Chrome 或 Chromium。先运行 `npm run dev`，再在另一个终端执行以下命令。

```bash
npm run test:e2e:desktop
npm run test:e2e:mobile
```

| 环境变量 | 默认值 |
| --- | --- |
| `APP_URL` | `http://127.0.0.1:5173/` |
| `CHROME_PATH` | `C:/Program Files/Google/Chrome/Application/chrome.exe` |

如果服务端口或浏览器位置不同，请设置对应环境变量。移动端脚本使用 Chromium 模拟触摸和手机视口。脚本生成的截图、JSON 和 CSV 位于 `artifacts/`，该目录已由 Git 忽略。

## 静态部署

```bash
npm run build
npm run preview
```

构建先执行 TypeScript 检查，再由 Vite 输出静态文件。预览通过后，将 `dist/` 内的所有文件按原目录结构部署到静态服务器。`vite.config.ts` 使用相对资源路径 `base: './'`，支持部署到子目录。

请通过 HTTP 或 HTTPS 访问站点。直接以 `file://` 打开 HTML 可能导致模块和 Worker 加载失败。生产环境无需运行 Node.js。
