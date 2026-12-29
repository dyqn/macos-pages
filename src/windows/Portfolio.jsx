import { WindowControls } from "#components";
import WindowWrapper from "#hoc/WindowWrapper";
import React from "react";

const projects = [
  {
    title: "多元搜索",
    desc: "让 AI 搜索更快、更便捷——一次提问同时发给多个 AI 与搜索站点，在对比页并排查看回答。",
    img: "/images/search-cover.svg",
    liveUrl: "https://s.dyqn.com",
    codeUrl: "#",
  },
  {
    title: "多元编辑器",
    desc: "专为微信公众号打造的在线 Markdown 编辑器：左侧编写 Markdown，右侧实时预览公众号排版效果；内置多套精美主题与代码高亮，一键复制后可直接粘贴到微信编辑器。",
    img: "/images/editor-cover.svg",
    liveUrl: "https://md.dyqn.com",
    codeUrl: "#",
  },
  {
    title: "壁纸生成器",
    desc: "一键生成 iPhone、iPad、Mac 锁屏和桌面壁纸样机模板，一键上传壁纸即可套上样机，节省生成效果图的时间。",
    img: "/images/wallpaper-cover.svg",
    liveUrl: "https://yj.dyqn.com",
    codeUrl: "#",
  },
  {
    title: "轻图Pixlite",
    desc: "基于 Squoosh 的批量图片压缩工具，所有处理在浏览器本地完成，支持 JPEG、PNG、WebP、AVIF 格式。",
    img: "/images/pixlite-cover.svg",
    liveUrl: "https://qt.dyqn.com",
    codeUrl: "#",
  },
  {
    title: "刀模图生成器",
    desc: "参数化生成纸箱、纸盒刀模图与包装展开图，实时 2D / 3D 折叠预览，支持导出 SVG / DXF / PDF / AI，免费使用、无需安装。",
    img: "/images/dieline-cover.svg",
    liveUrl: "https://dm.dyqn.com",
    codeUrl: "#",
  },
  {
    title: "多元工具箱",
    desc: "免费在线工具集合，包含图片OCR识别、翻译、代码高亮、图片处理、PDF转PPT、提示词生成器等 77 个实用工具，纯前端实现，数据安全，无需注册。",
    img: "/images/toolbox-cover.svg",
    liveUrl: "https://tools.dyqn.com",
    codeUrl: "#",
  },
];

const ProjectCard = ({ project }) => {
  const [imgError, setImgError] = React.useState(false);

  return (
    <div className="project-card" style={{
      display: 'flex',
      flexDirection: 'column',
      background: '#fff',
      borderRadius: '16px',
      overflow: 'hidden',
      boxShadow: '0 4px 24px rgba(0,0,0,0.08)',
      border: '1px solid rgba(0,0,0,0.06)',
    }}>
      <div style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '8 / 5',
        background: '#1a1a2e',
        overflow: 'hidden',
        flexShrink: 0,
      }}>
        {!imgError ? (
          <img
            src={project.img}
            alt={project.title}
            loading="lazy"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
            onError={() => setImgError(true)}
          />
        ) : null}
        {imgError && (
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(135deg, #0f0c29, #302b63, #24243e)',
            color: 'white',
            gap: '12px',
          }}>
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.8">
              <polygon points="5 3 19 12 5 21 5 3" fill="rgba(255,255,255,0.2)" stroke="white" />
            </svg>
            <span style={{ fontSize: '0.9rem', fontWeight: 600, letterSpacing: '0.5px' }}>{project.title}</span>
          </div>
        )}
      </div>

      <div style={{
        padding: '28px 32px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}>
        <div>
          <h3 style={{
            fontSize: '1.5rem',
            fontWeight: 700,
            margin: '0 0 12px',
            color: '#1a1a2e',
            lineHeight: 1.3,
          }}>
            {project.title}
          </h3>
          <p style={{
            fontSize: '0.95rem',
            color: '#6b7280',
            lineHeight: 1.7,
            margin: '0 0 20px',
          }}>
            {project.desc}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px', marginTop: '20px' }}>
          <a href={project.liveUrl} target="_blank" rel="noopener noreferrer" style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: '8px', padding: '12px 20px', borderRadius: '12px', background: '#1a1a2e',
            color: '#fff', fontSize: '0.88rem', fontWeight: 600, textDecoration: 'none',
            cursor: 'pointer', border: 'none', transition: 'background 0.2s ease',
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
            立即前往
          </a>
        </div>
      </div>
    </div>
  );
};

const Portfolio = () => {
  return (
    <>
      <div id="window-header" className="window-drag-handle">
        <WindowControls target="portfolio" />
        <h2 className="font-bold flex-1 text-center">项目</h2>
      </div>
      <div style={{
        height: '100%',
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '45px 36px 80px 36px',
        background: '#fff',
      }}>
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <h1 style={{ fontSize: '2.25rem', fontWeight: 800, margin: '0 0 14px', color: '#1a1a2e' }}>
            精选项目
          </h1>
          <p style={{
            fontSize: '1.05rem', color: '#6b7280', margin: 0, maxWidth: '640px',
            marginLeft: 'auto', marginRight: 'auto', lineHeight: 1.7,
          }}>
            展示我最近的工作成果，包括全栈应用、Web 开发项目和创新解决方案。
          </p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '32px' }}>
          {projects.map((project) => (
            <ProjectCard key={project.title} project={project} />
          ))}
        </div>
      </div>
    </>
  );
};

const PortfolioWindow = WindowWrapper(Portfolio, "portfolio");

export { Portfolio };
export default PortfolioWindow;
