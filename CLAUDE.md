# sugar-quay/
独立发布的姜饼港口布置游戏。HTML + CSS + JavaScript + SVG。

成员清单
art.js: 全部图形的唯一来源，普通脚本挂载 window.SugarQuayArt，提供 building/tile/decor 三个出图函数，输出 viewBox 64x64 的内联 SVG 字符串，无 id 属性
index.html: 页面入口与静态骨架，按 style.css → art.js → app.js 顺序加载，可由 file:// 直接打开
style.css: 全部版式与状态高亮，桌面左侧工具栏、720px 以下底部工具条，小格点击区扩到 44px，prefers-reduced-motion 下关闭动画
app.js: 交互内核，IIFE，地图数据表 LAYOUT/DECOR 为唯一事实源；初始展示三栋可移除建筑。管理 tool 与 built 两份状态，实现放置规则（码头只落岸边地块，其余只落内陆地块）、移除、二次确认清空、方向键网格导航与朗读提示

法则: 成员完整·一行一文件·独立成篇·技术词前置
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
