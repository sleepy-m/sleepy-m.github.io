# 个人博客

使用 Hexo + Field + GitHub Pages。文章以 Markdown 保存。

## 写作室（/studio/）

入口：https://sleepym-blog-studio.2036681827.workers.dev/studio/ 。旧地址和本地静态预览会转到此入口。未验证所有者身份前不会启动编辑器。
采用 Vditor 3.11.2 即时渲染，依赖随博客托管，不依赖第三方编辑器 CDN。参考飞书文档、Notion、Typora 的写法：

- [写作室](https://sleepym-blog-studio.2036681827.workers.dev/studio/) 的文档树集中管理草稿和公开笔记；置顶、排序、标签页和回收站只作用于当前浏览器。回收站不会删除云端数据或撤下文章。
- 在全部笔记的文档树中，拖到文件夹或可编辑文档中间可移入，拖到行的上下边缘可排序。右键或“…”菜单可搜索移动目标、重命名、创建副本。移动后可撤销最近一次操作。
- 文件夹使用独立的草稿记录，和普通文档共享父子关系；非空文件夹须先移出内容才能回收。尚未打开编辑的公开文章只在当前浏览器记录整理位置，不改仓库原文。
- 写作室内 Ctrl/⌘ + P 快速切换笔记。编辑器支持源码、发布预览、排版设置和可折叠的文档树、大纲与属性。
- 通过 [[唯一标题]] 建立笔记链接。公开站点只解析已发布的目标，重名、未找到和代码示例保持原样。
- 代码块提供语言、行号、折叠和独立编辑；表格支持右键菜单。图片宽度、对齐信息存放在 Markdown 图片说明末尾。
- 本机版本历史使用 IndexedDB，每篇保留最多 25 个快照；编辑、切换和手动保存时记录，可查看差异并恢复。旧地址和云端域名不共享浏览器数据。
- 选中任意文字浮出格式条：加粗、斜体、删除线、行内代码、链接，以及标题、引用、列表、待办。
- 行首输入 `/` 打开插入菜单（标题、表格、公式、图片、摘要分隔……），支持中文输入法筛选。
- 标题、日期、分类和标签可在正文上方填写。父文档和 Markdown 导出状态在“更多属性”中。
- 粘贴网页富文本自动转成干净 Markdown；粘贴图片自动压缩到 1600px / 2MB 以内再内嵌。
- 粘贴或拖入带 front matter 的 `.md` 会回填标题、日期、分类、标签，其它字段（如 `math: true`）原样保留。
- 外观可切换“跟随系统 / 浅色 / 深色”，另有专注写作、宽屏、打字机模式和大纲开关。
- 导出得到带完整 front matter 的 `日期-标题.md`，可直接放进 `source/_posts`。

草稿自动保存在当前浏览器的 localStorage；`Ctrl/⌘ + S` 立即保存，`?` 查看快捷键。
它不会写入仓库：正式发布仍用云端写作室或本机发布脚本。存储空间不足会提示备份，不会丢弃旧草稿。

代码块编辑与高亮使用一致的字体、行高和自动换行，长代码块不单独截断高度。代码块中 Tab 缩进，Shift+Tab 取消缩进，选中多行可一起调整；回车沿用缩进，花括号等成对括号之间回车会展开。Ctrl/⌘+Enter 在代码块后继续正文，按住 Shift 则在前面插入正文。

列表的 Tab / Shift+Tab 调整层级并保留选区。表格支持末格 Tab 自动增行，多单元格粘贴，并在调整结构和尺寸后保留单元格换行及行内格式。大纲支持全部六级标题及同名标题定位。

同一次打开写作室期间，最近八篇文档分别保留撤销历史、选区和阅读位置；刷新、关闭页面或文档内容被外部更新后不保留该编辑历史，草稿正文仍按原有方式保存。

文档树底部提供查找替换、图片管理、关系图与双栏阅读。批量替换只作用于可编辑笔记，不自动发布。发布前检查站内资源、标题层级及未解析的笔记链接，不向第三方发起外链探测。

## 登录与同步

新版 Worker 部署后，收藏支持跨设备同步，数据库为每篇文档保留最近 12 个变化前的云端版本；已部署的旧 API 不支持这两项。部署前先执行 `pnpm exec wrangler whoami` 核实身份，部署命令为 `pnpm exec wrangler deploy --config cloud/wrangler.jsonc`。

`cloud/` 下的 Cloudflare Worker 提供 GitHub 登录、跨电脑草稿和直接发布，`/studio/` 在云端域名下会自动接管登录与发布按钮。
未登录或无法验证身份时不加载写作室。登录后用“更多 → 导入旧浏览器草稿”，在原来保存草稿的同一浏览器确认迁移。旧数据保留，已存在的 ID 和回收站内容跳过。

## 博客外观

主题在 `themes/field`，公开页布局和交互在 `source/css/field.css`、`source/js/field.js`。正文排版与写作室预览共享 `source/studio/reading.css`。
`scripts/field.js` 在构建期间生成公开文章目录、全文索引、反向链接和浏览器脚本。字体和 KaTeX 由 `scripts/fluid-assets.js` 从锁定依赖生成。
原 NexT 配置保留在 `_config.next.yml`，可通过历史版本恢复。

## 日常使用

写作室支持 Shift+方向键选字；Ctrl+Shift+K 删除、Ctrl+Shift+D 复制、Ctrl+Alt+↑/↓ 移动当前代码行、正文段落或表格正文行。选中多行时一起处理，表头固定；复制和移动保留行内格式。表格浮动工具条的“插入图片”保留原单元格和插入位置，也支持图片粘贴、拖放。内嵌图片以图片显示，不展开 base64 地址；点击后可以删除。

打开 https://sleepy-m.github.io/admin/ ，按需要选择写作方式。

- 云端写作室支持 GitHub 登录、跨设备草稿、编辑旧文章和发布。
- 断网时已经打开的写作室会保留本地修改；恢复联网后重新同步。
- Pages CMS 是云端写作室无法访问时的备用后台。

### 使用 Pages CMS
使用 GitHub 账号 sleepy-m 登录。该账号已连接 Pages CMS，后台按 GitHub 仓库权限验证编辑资格。不要额外邀请协作者或授权其他账号。
进入“写文章”，点击 Add new 新建文章；正文可视化编辑，图片可以直接上传。
新文章默认“保存后发布到博客”打开：写完点一次 Save 就自动构建发布；日期自动填写，分类和标签可留空。
已有草稿不会自动公开。只保存草稿时关闭开关并 Save；已有草稿发布时打开开关并 Save。
草稿和文章都在 source/_posts，区别是 published: false/true。Hexo 不生成 published:false 的文章、索引或搜索记录。
后台还提供“关于我”“博客名称与简介”，并使用 merge 模式保留其他 Hexo 配置。
源码仓库公开，草稿只是从博客页面隐藏，原稿仍可从仓库查看。私人内容不要上传。图片保存在 source/uploads。
跨电脑在线编辑无需安装 Node.js、Git 或本机管理工具。

### 可选的本地编辑方式

本机可视化工具保留为备用：双击“打开博客管理.cmd”。它只监听回环地址，不是跨电脑访问入口。
`.local/drafts`、`.local/uploads`、`.local/backups` 是本机私有草稿和备份，不会自动迁移到线上，请单独备份。

1. 双击 `新建文章.cmd`，填写标题，用编辑器修改生成的 Markdown 文件。
2. 双击 `本地预览.cmd`，打开 http://127.0.0.1:4000 。预览窗口保持运行，停止时按 Ctrl+C。
3. 双击 `发布博客.cmd`，核对修改并确认发布。GitHub Actions 成功后网站更新。

文章在 `source/_posts`，个人介绍在 `source/about/index.md`。
博客名称、作者和网址在 `_config.yml`，导航在 `themes/field/layout/layout.ejs`。
示例文章可以直接修改或删除。

## 网站与发布

Markdown 由 hexo-renderer-markdown-it 渲染，数学公式使用 KaTeX。支持 `$...$` 行内公式和 `$$...$$` 独立公式，不需要逐篇开启。公式字体和样式随本站托管。
写法与示例见 https://sleepy-m.github.io/writing/ 。写作室的插入菜单支持公式，Pages CMS 可在 Source 模式输入公式。

已于 2026-10-13 发布到 https://sleepy-m.github.io/ ，仓库为 https://github.com/sleepy-m/sleepy-m.github.io 。
账号使用本机已登录的 `sleepy-m`。GitHub Pages 已设置为 GitHub Actions 自动构建。
`.github/workflows/pages.yml` 已配置自动构建发布，不需要手工上传 public。
所有推送到公开仓库的文件均可被别人查看。

## 本地开发环境恢复（在线写作不需要）

安装 Node.js 24 LTS、Git 和 pnpm 11，克隆源码后运行：

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm preview
```

本机快捷脚本也可以使用 Codex 自带的 Node.js，不修改全局环境。
本机使用 Windows PowerShell 5.1 时，脚本文件采用 UTF-8 BOM 编码以正确显示中文。

## 备份和迁移

保留整个源码目录（不需要 node_modules 和 public），尤其是 source、配置文件及 pnpm-lock.yaml。
更换托管平台时，重新生成 public 并上传即可。更换博客框架时，Markdown 和图片可以继续使用。
草稿可放在 source/_drafts，默认不生成网页；但推送到公开仓库后草稿源文件仍是公开的。
发布前会检查远程更新，并在本地干净时自动同步。发生并行修改会保留草稿并提示处理，避免覆盖其他修改。
