# 技术设计

## 数据流

```text
Project → effectiveDesign() → EffectiveDesign
  ├─ CanvasStage                SVG 编辑与命中检测
  ├─ ThreePreview               WebGL 场景
  └─ calculatePurchaseReport    采购分组与裁切排样
```

`src/core/types.ts` 定义项目结构。`room` 保存房间尺寸、网格偏移和禁铺区。`cells` 使用 `"col,row"` 索引格子，记录裁切方式、旋转和各分区的材质。未记录的格子视为空格，材质为 `null` 的分区保留几何形状，采购统计会跳过这些分区。

## 几何与渲染

`geometry.ts` 在单位正方形内定义六种裁切方式。`GeoShape` 由线段和圆弧组成。四分之一圆的圆心位于格角，半径为一个格边长。转换为房间厘米坐标时，端点、圆心和半径同步缩放。

`design.ts` 根据房间和禁铺区计算有效裁片。标准格保留原始分区。边缘格和与禁铺区相交的格子按剩余矩形计料。跨房间边缘的格子取第一分区材质，完整位于室内的禁铺区相交格通过采样确定各剩余矩形的材质。

`texture.ts` 和 `floorTextures.ts` 使用 Canvas 2D 生成并缓存纹理。2D 画布采用 SVG 路径和图案填充。3D 视图将厘米换算为米，将裁片挤出为厚 12 mm 的网格，按材质合并并按需渲染。地板缩放通过调整贴图重复次数和偏移量实现，旧项目缺少该字段时使用 100%。

## 采购与排样

1. `purchase.ts` 按颜色和纹理分组。完整方毯直接计数，裁片交给 `packing.ts` 排样。
2. 每块原毯使用统一的纹理方向。有方向的裁片必须满足安装方向约束，无方向裁片可按 90° 的倍数旋转。
3. 矩形裁片使用 MaxRects 启发式算法。三角形按互补关系配对，四分之一圆扇形与对应的圆弧互补区配对。无法配对的异形片单独占用一块原毯。
4. 每组建议采购量为 `ceil(复用后块数 × (1 + 损耗比例))`，各组分别取整后求和。

每个项目使用一种方毯规格。排样结果用于估算，算法不保证全局最优。`validatePackingInvariants()` 检查裁片归属、旋转、边界和面积，测试还会采样检查重叠与覆盖率。

`usePurchaseReport` 将计算提交给 Web Worker，通过请求序号丢弃过期结果。Worker 不可用时，主线程调用同一计算函数。

## 编辑历史与存储

`useProjectEditor` 保留最多 60 步历史。画笔和地板滑条在拖动期间实时预览，结束后合并为一次修改。

`useAutosave` 在编辑后等待 320 ms 再写入 IndexedDB，返回项目列表前会等待待保存数据写入。数据库名为 `zhige-rug-grid`，对象仓库为 `projects`，主键为 `id`。

JSON 文件包含 `app`、`version`、`exportedAt` 和 `project`。导入时校验字段并生成新 ID。数据仅保存在当前浏览器和站点来源下。
