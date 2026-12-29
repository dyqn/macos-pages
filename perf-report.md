# macOS Pages 生产构建与首屏加载分析

- 测量对象：`d:\网站相关\dyqn\macos-pages`（Vite 8 + React 19 + Tailwind 4 + GSAP + Zustand）
- 测量时间：2026-11-04
- 测量方式：`npm run build` + Chrome 156 无头模式（DevTools Protocol，关闭缓存，1440×900，DPR 1），`npm run preview`（`http://localhost:4173`）
- 未修改任何业务代码，未提交 git

---

## 1. 结论（先看这里）

| 项目 | 实测结果 |
| --- | --- |
| 构建 | **成功**，vite 8.0.10（Rolldown），1767 modules，**1.56s** |
| `dist` 总体积 | **48,304,154 B ≈ 46.07 MiB**（其中图片 + 音频 **47,133,083 B，占 97.6%**） |
| 首屏关键路径 | **约 634,973 B ≈ 620 KiB**（34 个请求；解压后 1,040,934 B ≈ 1.02 MiB） |
| 首屏 JS | 122,952 B（React 59,268 + GSAP 39,954 + 业务外壳 23,730） |
| 本地首屏实测 | FCP **192 ms** / LCP **476 ms**（`folder.svg`）/ DCL **71 ms** / load **793 ms** |
| 3G 限速实测 | FCP **1.98 s** 后 **页面白屏**（DOM 节点 0），LCP 未产生 |

**最值得做的 3 件事：**

1. **先修 P0 竞态**：3G 限速下首屏会稳定白屏。根因是 `Home` 在 GSAP `Draggable` 注册完成前调用了 `Draggable.create()`，抛 `TypeError: ha is not a function`，React 整棵树被卸载。这是当前最严重的首屏问题（与体积无关，任何 RTT 偏高网络都可能触发）。
2. **压三张图**：`wallpaper1.jpg`（195,414 B）+ `trash.svg`（257,372 B）+ `overlay.gif`（83,377 B）占首屏总字节的 **74.4%**。实测在 Chrome 内转 WebP(q80，最长边 1920) 后合计只需 **41,334 B**，首屏可直接少 **431,271 B（-67.9%）**。
3. **把 GSAP 和“全窗口预取”移出首屏**：GSAP 占首屏 JS 的 **32.5%**（39,954 B）；`App` 在 `requestIdleCallback` 里无条件预取 12 个窗口组件，额外 **19,216 B gzip / 18 个请求** 与首屏抢带宽。改成“首次交互/打开窗口时再加载”，首屏 JS 可降到约 83 KB。

**Astro 结论（估算，非实测）**：如果只是把现有 React App 原样放进 Astro 岛，首屏 JS **一个字节都不会少**，只省 1 个串行请求往返（约 0.5–1.1 s）；只有把桌面外壳改成静态 HTML + 少量原生 JS、React 延后到开窗时才加载，首屏 JS 才能从 122,952 B 降到约 5–15 KB。结合图片优化，首屏可从 634,973 B 降到 **约 90–100 KB**。

---

## 2. 构建结果

```text
npm run build
vite v8.0.10 building client environment for production...
✓ 1767 modules transformed.
✓ built in 1.56s
EXIT=0
```

说明：

- `vite.config.js` 的 visualizer 配了 `open: true`，构建时自动打开 `dist/stats.html` 属于预期行为，未改动配置。
- `dist/stats.html` 630,593 B 是分析产物，**不应随站点部署**。
- `public/preview.png` 919,530 B 仅在 `README.md` 里引用，**部署包里属于冗余**。去掉这两项后，实际部署体积为 **46,754,031 B ≈ 44.59 MiB**。

---

## 3. 产物体积明细

### 3.1 分类汇总

| 类别 | 文件数 | 原始体积 (B) | gzip 体积 (B) |
| --- | --- | --- | --- |
| JS（`assets/*.js`） | 32 | 403,426 | 140,653 |
| CSS | 1 | 80,434 | 11,068 |
| HTML + stats.html | 2 | 636,259 | 74,359 |
| 图片（`images/` + 根目录） | 68 | 23,344,495 | 22,642,298 |
| 音频（3 个 mp3） | 3 | 23,788,588 | 23,705,812 |
| 图标（`icons/*.svg`） | 23 | 50,608 | 18,903 |
| 合计 | — | 48,304,154 | 46,593,416 |

> JPEG/MP3/PNG 已是压缩格式，gzip 对它们基本无收益（部分甚至变大），媒体类的 gzip 列仅供参考。

### 3.2 全部 JS chunk（按原始体积降序）

| Chunk | 原始 (B) | gzip (B) | 是否首屏必需 |
| --- | --- | --- | --- |
| vendor-react | 189,644 | 58,861 | 是 |
| vendor-gsap | 104,848 | 39,538 | 是（当前） |
| vendor-zustand | 9,812 | 4,025 | 是 |
| index（入口） | 9,430 | 2,818 | 是 |
| ControlPanel | 9,165 | 2,429 | 是 |
| constants | 8,751 | 2,406 | 是 |
| NavBar | 8,500 | 2,937 | 是 |
| Music | 6,839 | 2,396 | 否（开窗时） |
| Game | 5,867 | 2,389 | 否（开窗时） |
| Dock | 5,734 | 2,163 | 是 |
| Portfolio | 5,285 | 2,336 | 否（开窗时，未预取） |
| WindowWrapper | 4,960 | 1,993 | 否（首个窗口打开时） |
| Safari | 3,767 | 1,580 | 否 |
| Terminal | 3,650 | 1,578 | 否 |
| audio（store） | 3,193 | 1,257 | 否（Music/Game 用） |
| VSCode | 3,046 | 1,369 | 否 |
| Wallpaper | 2,794 | 1,014 | 否（开窗时，未预取） |
| Sucai | 2,278 | 980 | 否 |
| Welcome | 2,121 | 1,063 | 是（但组件返回空片段） |
| Finder | 1,829 | 866 | 否 |
| Trash | 1,644 | 773 | 否 |
| Photos | 1,597 | 732 | 否 |
| About | 1,573 | 907 | 否 |
| createLucideIcon | 1,430 | 804 | 否 |
| Home | 1,249 | 713 | 是 |
| Text | 1,107 | 599 | 否 |
| Image | 1,071 | 626 | 否 |
| src（GSAP Draggable 包装） | 893 | 526 | 是 |
| rolldown-runtime | 694 | 422 | 是 |
| location（store） | 268 | 186 | 是 |
| mail | 213 | 200 | 否 |
| search | 174 | 167 | 否 |

首屏 13 个 JS chunk 合计 **118,087 B gzip / 122,952 B 实测传输**；其余 19 个合计 **22,566 B gzip**（其中窗口/工具类 20,230 B，Portfolio 2,336 B）。

### 3.3 非 JS 文本资源

| 文件 | 原始 (B) | gzip (B) | 说明 |
| --- | --- | --- | --- |
| `index.html` | 5,666 | 1,953 | 实际传输 2,257 B（含响应头） |
| `assets/index-*.css` | 80,434 | 11,068 | Tailwind 产物 |
| `stats.html` | 630,593 | 72,406 | 分析报告，勿部署 |
| `sitemap.xml` / `robots.txt` / `BingSiteAuth.xml` | 226 / 65 / 53 | — | 与首屏无关 |

### 3.4 音频（3 个文件，均不参与首屏）

| 文件 | 原始 (B) | gzip (B) |
| --- | --- | --- |
| `audio/银河列车.mp3` | 11,916,693 | 11,885,643 |
| `audio/两个寂寞.mp3` | 8,928,909 | 8,894,026 |
| `audio/Black_Sheep.mp3` | 2,942,986 | 2,926,143 |
| 合计 | 23,788,588 | 23,705,812 |

音频只在点击播放时才请求，首屏未加载，这点当前做得是对的。但它们占了部署包 **49.3%**，若在意 CDN 成本，可移出主包/按需流式加载。

### 3.5 图片（按体积降序）

**壁纸 25 张，合计 19,637,770 B：**

| 文件 | 原始 (B) | gzip (B) |
| --- | --- | --- |
| wallpaper17.png | 2,541,833 | 2,498,054 |
| wallpaper23.jpg | 1,826,688 | 1,817,122 |
| wallpaper9.jpg | 1,469,444 | 1,467,082 |
| wallpaper13.jpg | 1,445,856 | 1,421,441 |
| wallpaper16.jpg | 1,398,172 | 1,380,341 |
| wallpaper20.jpg | 1,178,559 | 1,169,061 |
| wallpaper11.jpg | 1,069,828 | 1,060,586 |
| wallpaper14.jpg | 990,443 | 966,956 |
| wallpaper22.jpg | 960,466 | 684,762 |
| wallpaper12.jpg | 725,978 | 719,242 |
| wallpaper7.jpg | 718,727 | 714,471 |
| wallpaper18.jpg | 705,619 | 666,753 |
| wallpaper21.jpg | 652,189 | 648,815 |
| wallpaper24.jpg | 549,052 | 545,983 |
| wallpaper19.png | 499,923 | 485,892 |
| wallpaper6.jpg | 496,595 | 493,793 |
| wallpaper25.jpg | 439,133 | 436,867 |
| wallpaper15.jpg | 366,428 | 364,531 |
| wallpaper8.jpg | 279,210 | 271,001 |
| wallpaper2.jpg | 278,512 | 264,310 |
| wallpaper10.jpg | 229,922 | 220,532 |
| wallpaper5.jpg | 228,790 | 218,931 |
| wallpaper4.jpg | 208,309 | 194,602 |
| wallpaper1.jpg | **195,414** | 184,725 |
| wallpaper3.jpg | 182,680 | 169,749 |

**其他图片（含首屏 3 张关键图）：**

| 文件 | 原始 (B) | gzip (B) | 备注 |
| --- | --- | --- | --- |
| preview.png | 919,530 | 919,732 | 仅 README 引用 |
| music_yhlc.jpg | 432,447 | 430,730 | Music 封面 |
| trash-1.png | 269,932 | 267,150 | Trash 窗口 |
| **trash.svg** | **257,372** | 192,914 | **首屏 Dock 图标（512×512，内嵌 base64 PNG）** |
| music_blacksheep.jpg | 255,537 | 254,819 | Music 封面 |
| slapner.png | 244,703 | 243,967 | Game |
| ShopKar.webp | 216,012 | 215,024 | Finder |
| cyberpunk.png | 203,336 | 202,312 | Finder |
| tidytask.png | 130,181 | 129,934 | Finder |
| vscode.png | 115,918 | 115,720 | Finder |
| **overlay.gif** | **83,377** | 79,137 | **首屏导航 hover 动图（CSS 背景）** |
| trash-2.jpg | 78,233 | 74,218 | Trash 窗口 |
| pEntaggo.png | 75,668 | 75,607 | Game |
| trash-4.jpg | 65,911 | 65,216 | Trash 窗口 |
| qtx.png | 57,025 | 56,580 | About |
| pentagoonline.png | 54,743 | 54,391 | Finder |
| music_lgjm.jpg | 46,237 | 45,319 | Music 封面 |
| trash-3.jpg | 40,670 | 39,762 | Trash 窗口 |
| wallpaper.webp | 31,064 | 30,631 | — |
| logo.png | 27,281 | 25,256 | — |
| image.png | 10,916 | 10,939 | 文件图标 |
| website.svg | 10,434 | 1,953 | Finder 图标 |
| chess.jpg | 10,118 | 4,902 | Game |
| favicon.ico | 9,915 | 9,883 | — |
| game.svg | 8,886 | 3,013 | Dock 图标 |
| photos.svg | 6,479 | 1,255 | Dock 图标 |
| pdf.png | 5,435 | 5,458 | 文件图标 |
| mfzt.svg | 5,025 | 1,639 | Dock 图标 |
| folder.svg | 4,880 | 1,604 | **首屏文件夹图标（LCP 元素）** |
| figma.png | 4,754 | 4,653 | Finder |
| sucai.svg | 3,825 | 1,165 | Dock 图标 |
| txt.png | 3,798 | 3,821 | 文件图标 |
| blog.svg | 3,185 | 1,025 | Dock 图标 |
| plain.png | 2,244 | 2,267 | 文件图标 |
| dsxdh-cover.svg | 1,965 | 644 | Portfolio |
| sucai-cover.svg | 1,943 | 597 | Portfolio |
| music.svg | 1,656 | 793 | Dock 图标 |
| ps-cover.svg | 1,591 | 551 | Portfolio |
| logo-cover.svg | 1,496 | 524 | Portfolio |
| ziti-cover.svg | 1,171 | 504 | Portfolio |
| logoxz.svg | 762 | 441 | Dock 图标 |
| portfolio.svg | 638 | 393 | Dock 图标 |
| logo.svg | 432 | 253 | 导航 logo |

图标目录 `icons/*.svg` 共 23 个、50,608 B，最大为 `icons/music.svg` 8,444 B、`icons/mode.svg` 6,192 B，整体不是瓶颈。

---

## 4. 首屏关键路径

### 4.1 `dist/index.html` 实际引用

```html
<script type="module" crossorigin src="/assets/index-BLQ22lFY.js"></script>
<link rel="modulepreload" crossorigin href="/assets/rolldown-runtime-S-ySWqyJ.js">
<link rel="modulepreload" crossorigin href="/assets/vendor-react-C2-y3YxS.js">
<link rel="modulepreload" crossorigin href="/assets/vendor-zustand-CrfduuTz.js">
<link rel="modulepreload" crossorigin href="/assets/constants-CepJRMUq.js">
<link rel="stylesheet" crossorigin href="/assets/index-C0G17ocp.css">
```

`index.html` **没有**为 `NavBar / Dock / Home / ControlPanel / Welcome` 这些“首屏必然渲染”的 chunk 做 modulepreload，它们全部要等入口 JS 执行后由动态 import 发起，形成**第二轮瀑布**。首屏 3 个关键图（`wallpaper1.jpg` 由 CSS 发现、`trash.svg` 由 Dock 渲染发现、`overlay.gif` 由 CSS 发现）也不在 preload 列表里。

### 4.2 首屏必需字节（本地实测传输值，含 HTTP 头）

| 分组 | 请求数 | 传输 (B) | 解压后 (B) | 占比 |
| --- | --- | --- | --- | --- |
| JS（13 个 chunk） | 13 | 122,952 | 351,109 | 19.4% |
| CSS（1 个） | 1 | 11,442 | 80,434 | 1.8% |
| 图片/动图（18 个） | 18 | 497,282 | 596,509 | 78.3% |
| HTML | 1 | 2,257 | 5,666 | 0.4% |
| 外部字体 CSS（`fonts.loli.net`） | 1 | 1,040 | 7,216 | 0.2% |
| **合计** | **34** | **634,973** | **1,040,934** | — |

图片内部的集中度极高：

| 资源 | 传输 (B) | 占首屏总量 |
| --- | --- | --- |
| `images/wallpaper1.jpg` | 195,714 | 30.8% |
| `images/trash.svg` | 193,214 | 30.4% |
| `images/overlay.gif` | 83,677 | 13.2% |
| 其余 15 个图片/图标 | 24,677 | 3.9% |
| 三张合计 | **472,605** | **74.4%** |

> 首屏 JS 内部：`vendor-react` 59,268 B（48.2%）、`vendor-gsap` 39,954 B（32.5%）、业务外壳 23,730 B（19.3%）。

### 4.3 可以延后的内容

App 已经对窗口做了 `React.lazy`，方向是对的；但 `App.jsx` 在 `requestIdleCallback` 中**无条件预取 12 个窗口**，等于把“按需”变成了“首屏后立刻全量下载”。

| 按需 chunk | gzip (B) | 触发时机 |
| --- | --- | --- |
| Finder | 866 | 打开 Finder |
| Safari | 1,580 | 打开文章窗口 |
| Terminal | 1,578 | 打开多元青年窗口 |
| Text | 599 | 打开 txt 文件 |
| Image | 626 | 打开图片 |
| Sucai | 980 | 打开素材站窗口 |
| About | 907 | 打开关于 |
| Photos | 732 | 打开相册 |
| Music | 2,396 | 打开音乐 |
| Game | 2,389 | 打开游戏 |
| Trash | 773 | 打开废纸篓 |
| VSCode | 1,369 | 打开 LOGO 下载 |
| Wallpaper | 1,014 | 打开壁纸（未预取） |
| Portfolio | 2,336 | 打开项目（未预取） |
| WindowWrapper | 1,993 | 首个窗口 |
| createLucideIcon | 804 | 多个窗口 |
| search / mail | 167 / 200 | Safari·Photos / About·Photos |
| audio（store） | 1,257 | Music/Game |
| **窗口与工具类合计** | **20,230** | — |

另外：

- `Welcome` 组件最终 `return <></>`（[Welcome.jsx](file:///d:/网站相关/dyqn/macos-pages/src/components/Welcome.jsx#L138-L142)），但仍有 2,121 B 原始 / **1,063 B gzip** 的 chunk 且被首屏加载——纯浪费。
- 真正的图片大户在窗口内部：壁纸选择器会加载 25 张壁纸（19.6 MB），相册会加载 22 张（约 13 MB）。这些不影响首屏，但打开对应窗口时是明显峰值，列表应改缩略图 + 原图按需。

---

## 5. 真实加载测量

环境：Chrome 156.0.8078.74 无头，CDP 采集 `PerformanceResourceTiming` + `PerformanceObserver`，缓存关闭，`vite preview` HTTP/1.1。

### 5.1 本地无节流

| 指标 | 实测 |
| --- | --- |
| TTFB | 6.3 ms |
| First Paint | 192 ms |
| FCP | 192 ms |
| LCP | **476 ms**（元素：`IMG /images/folder.svg`，4,880 B） |
| DOMContentLoaded | 71 ms |
| load | 793 ms |

补充观察：

- `load` 被外部字体 CSS 拖到 793 ms：`fonts.loli.net` 的 CSS 请求 start 13.2 ms、duration **778.9 ms**。该请求用了 `media="print"` 的非阻塞写法，所以没有阻塞 FCP，但阻塞了 `load`。
- 字体二进制文件（woff2）在本次测量中**未发出请求**，因此字体实际字节数 **未测**。
- 百度统计脚本 `hm.js` 传输 0 B（本次环境未成功拉取），对首屏影响 **未测**。
- 首屏渲染完成（folders=5、dockIcons=9、navItems=7）在 440–476 ms 之间。

### 5.2 Fast 3G 限速（562.5 ms RTT / 209,715 B/s）

| 指标 | 实测（CPU 1×） | 实测（CPU 4×） |
| --- | --- | --- |
| FCP | 1,984 ms | 1,988–2,012 ms |
| DCL | 1,626 ms | 1,695 ms |
| load | 5,215 ms | 5,341 ms |
| LCP | **未测（无 LCP 条目）** | **未测（无 LCP 条目）** |
| 最终 DOM | **root 子节点 0 / folders 0 / dock 0 / 文本 0** | 同左 |

即：**限速下首屏没有渲染出来，是白屏**。CPU 1× 与 4× 均可复现，说明与 CPU 无关，是网络时序问题。

### 5.3 白屏根因（实测证据）

控制台时序（Fast 3G，CPU 1×）：

```
@1.5s ready=interactive root=1 folders=0 errs=[]
@3.0s ready=interactive root=0 errs=["Uncaught TypeError: ha is not a function
      @ /assets/vendor-gsap-qlfbea0t.js:1"]
```

异常栈：

```
t.create (vendor-gsap-qlfbea0t.js:103571)
  ← Home-DSZfJdJM.js:902
```

同时 GSAP 打出警告：`Please gsap.registerPlugin(Draggable)`。

链路还原：

1. [App.jsx](file:///d:/网站相关/dyqn/macos-pages/src/App.jsx#L72-L80) 在 `useEffect` 里动态 `import('gsap')`，再串行 `import('gsap/Draggable')`，然后 `registerPlugin`；
2. [Home.jsx](file:///d:/网站相关/dyqn/macos-pages/src/components/Home.jsx#L21-L26) 在 `useGSAP` 中**同步**调用 `Draggable.create('.folder')`，而 `Draggable` 是静态 import，只保证“模块已加载”，不保证“已注册”；
3. 本地 RTT 低时注册先完成，侥幸不报错；3G 下 `Home` chunk 先执行，`registerPlugin` 的第二次 import 还没返回，于是抛错并导致整棵 React 树卸载。

结论：这不是性能问题，是**生产环境的时序 bug**；网络稍慢（RTT 数百毫秒）的用户会直接看到白屏。修复方向（仅建议）：在 `Home/NavBar/Dock/Welcome` 各自的模块作用域内先 `gsap.registerPlugin(Draggable)` 再使用，或把 GSAP 初始化改成可 await 的单例，避免依赖 App 的副作用顺序。

---

## 6. 优化建议（按收益排序）

### 6.1 P0：修掉 3G 白屏竞态

优先级高于一切体积优化。可按上面的方向改，不需要改构建配置。

### 6.2 图片：首屏唯一的大头（实测转码数据）

在 Chrome 内用 canvas 重新编码为 WebP（quality 0.8，最长边 1920，实测结果）：

| 文件 | 现状 (B) | WebP q80 (B) | 节省 |
| --- | --- | --- | --- |
| `wallpaper1.jpg`（3000×1922） | 195,414 | **18,384**（1920×1230） | -90.6% |
| `trash.svg`（512×512 内嵌 PNG） | 257,372 | **17,142** | -93.3% |
| `overlay.gif`（1280×720，静态首帧） | 83,377 | **5,808** | -93.0% |
| `wallpaper17.png`（3000×1688） | 2,541,833 | **35,494**（1920×1080） | -98.6% |
| `wallpaper23.jpg`（3840×2160） | 1,826,688 | **57,324**（1920×1080） | -96.9% |
| `folder.svg`（1024×1024，对照） | 4,880 | 8,334 | 不建议转 |

要点：

- 首屏三张图转码后合计 **41,334 B**，首屏总量 634,973 → **203,702 B（-67.9%）**。
- `trash.svg` 实际上是一张 base64 PNG 包在 SVG 里，改为 `.webp` 图标即可；`overlay.gif` 是导航 hover 用的动画，建议改成惰性加载的动画 WebP/APNG，或直接用 CSS 动画替代。
- `wallpaper1.jpg` 是 `html/body` 的 CSS 背景（[index.css](file:///d:/网站相关/dyqn/macos-pages/src/index.css#L43)），属于首屏可见内容，转 WebP 后应加 `<link rel="preload" as="image">`，否则仍要等 CSS 解析后才发现。
- 全量壁纸（25 张 19.6 MB）未逐张转码，整体收益 **未测**；仅按已测 3 张的比例看，收益会非常大，但需注意“壁纸”场景对画质更敏感，建议 AVIF/WebP q80–q90 并保留原图按需下载。

### 6.3 React.lazy / 动态 import 的调整点

当前 `React.lazy` 粒度已经合理，问题在于“哪些该首屏同步加载、哪些不该预取”：

| 内容 | 现状 | 建议 |
| --- | --- | --- |
| NavBar / ControlPanel / Dock / Home | 也走 `lazy`，产生第二轮瀑布 | 改为静态 import（首屏必然需要）；同时给它们加 `modulepreload` |
| Welcome | 空组件，仍被 lazy 加载 | 删除或补回真实内容 |
| GSAP（`vendor-gsap` 40 KB gzip，首屏 32.5%） | App 首屏就加载、Home 静态依赖 | 只在 Dock hover / 文件夹拖动 / 窗口拖拽时动态加载；Home 的 `Draggable.create` 改成用户首次按下时再初始化。CSS/WAAPI 可实现 Dock 放大动效，能完全去掉首屏 GSAP |
| 12 个窗口预取 | `requestIdleCallback` 无条件执行，19,216 B gzip / 18 请求 | 改为 `pointerdown`/首次开窗时预取，或用 `<link rel="prefetch">` 在 load 之后低优先级进行 |
| Portfolio / Wallpaper | 未预取 | 保持现状即可 |
| WindowWrapper | 在预取集合里 | 第一个窗口打开时再加载，避免首屏后立刻拉取 |

预期：首屏 JS 从 122,952 B 降到 **约 82,998 B**（去掉 GSAP 后，-32.5%）；若进一步把外壳改静态，见 6.4。

### 6.4 迁移到 Astro 能省多少（基于本次数据估算，非实测）

| 方案 | 首屏 JS 字节 | 首屏总量 | 说明 |
| --- | --- | --- | --- |
| 现状 | 122,952 B（118,087 gzip） | 634,973 B | 含 React 59,268 + GSAP 39,954 |
| A：现有 React App 作为单个 `client:load` 岛 | **不变**（~122,952 B） | ~635 KB | 只把 HTML 变成预渲染；省掉入口→外壳 chunk 的一轮串行请求（3G 实测该间隔约 **447 ms**，按 562.5 ms RTT 估算整体可省 **0.5–1.1 s**），FCP 从 1.98 s 提前到约 0.6–0.9 s（估算）；**字节收益 0** |
| B：外壳静态化（NavBar/Dock/Home/ControlPanel 用静态 HTML + 少量原生 JS），React 仅开窗时加载 | **约 5–15 KB（估算）** | 634,973 → 约 90–100 KB（估算，配合 6.2 图片优化） | 省首屏 JS **约 108–118 KB**；React 与 GSAP 都可以推迟到第一次开窗/拖动。代价是要重写外壳交互，开发量最大 |

因此：**Astro 的价值不在压缩现有 React 包，而在“首屏不加载 React”**。如果保留 React 岛，体积几乎不变；如果重写外壳，首屏可省约 17%–19% 的总字节（JS 维度 -88%～-96%），叠加图片优化后首屏约为现在的 1/6。真正的大头（46 MB 的图片/音频）与框架无关。

### 6.5 其他可直接落地的小项

1. **deploy 排除** `dist/stats.html`（630,593 B）和 `public/preview.png`（919,530 B，仅 README 用）。
2. `images/trash.svg`（257 KB）不只用于 Dock，也是首个窗口图标资源；单独修复这一张就能让首屏少 30% 的字节。
3. 外部字体：CSS 请求本地耗时 778.9 ms 并阻塞 `load`；建议自托管 woff2 子集，或至少保留 `display=swap` 并把字体请求放到 `load` 之后。
4. 音频 23.8 MB 未进首屏是正确设计；若要进一步降低部署体积，可把它们移到对象存储/CDN，按播放按钮触发。
5. CSS 80 KB → 11 KB gzip，属于正常水平，不需要拆分。

---

## 7. 未测项与口径说明

- **未测**：字体 woff2 实际字节（本次未发请求）、全部 25 张壁纸逐张转码后的总体积、AVIF 编码收益、移动端/真实公网数据、CDN 压缩（br）差异、HTTP/2 下的请求瀑布差异。
- 首屏“传输字节”来自 `PerformanceResourceTiming.transferSize`（含响应头），与磁盘 gzip 值略有差异；本地测试 HTTP/1.1、缓存关闭。
- 磁盘 gzip 用 `zlib level 9` 计算；`vite preview` 实际响应可能使用不同级别，两者差异在 ±1–2% 内。
- 3G 限速参数：RTT 562.5 ms，下行 209,715 B/s（约 1.6 Mbps），上行 93,750 B/s，禁用缓存；CPU 1× 与 4× 各测一次。
- 所有“估算”字样均表示未经过专门构建验证的推算，其余数字均为实际测量值。
