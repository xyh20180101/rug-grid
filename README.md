# 织格 · Rug Grid

织格是一个在浏览器中运行的模块地毯拼花设计工具。用户可以在 2D 网格中裁切和铺设方毯，在 3D 场景中预览效果，并按材质生成裁切排样和采购清单。

项目使用 React 19、TypeScript 和 Vite。2D 编辑器使用 SVG，3D 预览使用 Three.js，排样计算在 Web Worker 中执行。项目数据保存在浏览器的 IndexedDB 中，无需后端服务。

## 本地开发

需要 Node.js `^20.19.0 || >=22.12.0` 和 npm。3D 预览需要浏览器支持 WebGL。

```bash
npm ci
npm run dev
```

打开终端显示的地址，默认为 `http://localhost:5173/`。

## 测试与构建

| 命令 | 用途 |
| --- | --- |
| `npm test` | 运行 Vitest 单元测试 |
| `npm run build` | 检查 TypeScript 类型并生成 `dist/` |
| `npm run preview` | 本地预览构建结果 |

部署时将 `dist/` 的内容发布到静态站点，通过 HTTP 或 HTTPS 访问。更换站点地址或清除浏览器数据前，请先导出项目 JSON。

## 文档

- [使用指南](docs/usage.md) · 房间设置、编辑快捷键、预览与导出
- [技术设计](docs/architecture.md) · 数据模型、几何计算、渲染与排样
- [开发与部署](docs/development.md) · 源码目录、端到端测试与静态托管
