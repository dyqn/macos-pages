# macOS 风格主页

一个 macOS 桌面体验的交互式网站，基于 React 构建。包含 Dock 栏、多窗口管理系统，以及音乐播放器、相册、终端等多个虚拟应用。

![Portfolio Preview](./public/preview.png)

## 功能特性

- **macOS 桌面体验** - 还原 macOS 窗口控制、Dock 栏与动画效果
- **多窗口管理** - 支持拖拽、最小化、最大化等操作
- **虚拟应用**：
  - 音乐播放器（支持播放列表）
  - 瀑布流相册
  - 项目展示
  - 关于与联系
  - 素材站入口
  - 文章浏览器（Safari）
  - 在线 VS Code 编辑器
  - 技术栈终端
  - 文件管理器（Finder，含废纸篓目录）
  - 壁纸切换
  - 小游戏
- **流畅动画** - 基于 GSAP 的过渡与交互效果
- **响应式设计** - 适配桌面端与移动端

## 快速开始

### 环境要求

- Node.js 18 或更高版本
- npm 或 yarn 包管理器

### 安装

1. 克隆项目
```bash
git clone https://github.com/dyqn/macos-pages.git
cd macos-pages
```

2. 安装依赖
```bash
npm install
```

3. 启动开发服务器
```bash
npm run dev
```

4. 浏览器访问 http://localhost:5173

## 构建

```bash
npm run build
```

构建产物将输出至 dist 目录。

## 技术栈

| 技术 | 用途 |
|------|------|
| React 19 | 前端框架 |
| Vite 8 | 构建工具 |
| Tailwind CSS 4 | 样式框架 |
| GSAP + Draggable | 动画引擎（空闲时按需加载） |
| Zustand 5 + Immer | 状态管理（支持不可变更新） |
| Lucide React | 图标库 |
| clsx | 条件类名合并 |
| Google Fonts（中科大镜像） | 字体（Georama、Roboto Mono） |

## 项目结构

```
src/
├── components/          # 可复用 UI 组件
│   ├── Clock.jsx        # 时钟组件
│   ├── ControlPanel.jsx # 控制面板
│   ├── Dock.jsx         # macOS Dock 栏
│   ├── Home.jsx         # 桌面主页（含桌面应用图标）
│   ├── NavBar.jsx       # 顶部菜单栏
│   ├── NavLink.jsx      # 导航链接
│   └── WindowControls.jsx # 窗口控制按钮（红黄绿）
├── constants/           # 静态数据与配置
│   └── index.js         # Dock 应用、文章、画廊、歌曲、Finder 目录等
├── hoc/                 # 高阶组件
│   └── WindowWrapper.jsx # 窗口外壳封装（拖拽、缩放、移动端适配）
├── lib/                 # 工具模块
│   ├── appLauncher.js   # Dock / 桌面图标的打开规则
│   ├── dockDrop.js      # Dock 与桌面拖拽计算
│   └── gsap.js          # GSAP 空闲加载
├── store/               # Zustand 状态管理
│   ├── audio.js         # 音频播放状态
│   ├── dock.js          # Dock 顺序与桌面图标位置（持久化）
│   ├── location.js      # 当前位置（Finder 导航）
│   ├── settings.js      # 系统设置
│   ├── theme.js         # 主题配置
│   └── window.ts        # 窗口状态（打开、关闭、层级等）
├── windows/             # 各虚拟窗口组件
│   ├── About.jsx        # 关于
│   ├── Finder.jsx       # 文件管理器
│   ├── Game.jsx         # 小游戏
│   ├── Image.jsx        # 图片查看器
│   ├── Music.jsx        # 音乐播放器
│   ├── Photos.jsx       # 相册
│   ├── Portfolio.jsx    # 作品集
│   ├── Safari.jsx       # Safari 浏览器
│   ├── Sucai.jsx        # 素材站
│   ├── Terminal.jsx     # 终端
│   ├── Text.jsx         # 文本编辑器
│   ├── VSCode.jsx       # VS Code 编辑器
│   ├── Wallpaper.jsx    # 壁纸设置
│   └── registry.ts      # 窗口注册表、动态 import 与预取缓存
├── App.jsx              # 主应用入口（窗口调度）
├── index.css            # 全局样式
└── main.jsx             # React 挂载入口
```

## 常用命令

| 命令 | 说明 |
|------|------|
| npm run dev | 启动开发服务器 |
| npm run build | 生产环境构建 |
| npm run preview | 预览生产构建 |
| npm run lint | 代码规范检查 |
| npm run typecheck | TypeScript 类型检查 |

## 自定义配置

### 添加音乐

将音频放入 `public/audio`，并编辑 `src/constants/index.js` 中的 `songs`。

### 添加相册图片

将图片放入 `public/images`，并更新 `src/constants/index.js` 中的 `gallery` 与 `photosLinks`。

### 更换壁纸

修改 `src/index.css` 中 `--wallpaper-url` 的默认路径（`/images/wallpaper1.jpg`），或在「壁纸设置」窗口中切换并持久化到 `localStorage`。

### 新增虚拟窗口

窗口 key 与组件名保持一致（如 `image` → `Image.jsx`）：

1. 在 `src/windows` 下创建新组件，并用 `WindowWrapper(Component, '<key>')` 包裹
2. 在 `src/windows/registry.ts` 的 `WINDOW_KEYS` 和 `WINDOWS` 中注册动态 `import()`
3. 在 `src/constants/index.js` 的 `dockApps` 中添加同 key 的图标项（如需桌面图标）
4. 在 `src/index.css` 中补充 `#<key>` 窗口尺寸与位置样式

## 部署

支持部署到以下平台：
- [Vercel](https://vercel.com)
- [Netlify](https://netlify.com)
- [腾讯 EdgeOne](https://edgeone.ai)
- [阿里云 ESA](https://www.aliyun.com/product/esa)
- 任意静态托管服务

### 腾讯 EdgeOne 部署

1. 先执行构建：`npm run build`
2. 将 `dist` 目录上传至 EdgeOne Pages
3. 或通过 GitHub 仓库关联自动构建部署

### 阿里云 ESA 部署

1. 先执行构建：`npm run build`
2. 在阿里云控制台创建 ESA 站点
3. 将 `dist` 目录上传至站点根目录
4. 配置 CDN 加速与 HTTPS 证书

> 如部署到子目录，请配置 `vite.config.js` 中的 `base` 路径。

## 作者

**乔同学**
- 站点：多元青年 https://dyqn.com

## 致谢

- 本项目基于开源项目 [Portfolio-macOS](https://github.com/SwastikSharma15/Portfolio-macOS) 二次开发
- 图标来自 [Lucide](https://lucide.dev)
- 字体通过 [Google Fonts 中科大镜像](https://fonts.loli.net) 加载

---

如果喜欢这个项目，欢迎在 GitHub 上点个 Star！
