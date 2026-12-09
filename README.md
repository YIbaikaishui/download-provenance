# 下载溯源 · Download Provenance

**解决的问题**：文件下载完就忘了是哪个网页下的。装上这个插件，每一次下载的"来源"都会被自动记在本地。

它会为每次下载记下：

- 来源页面（网址 + 网页标题）
- 文件名、文件类型、大小、时间
- 你自己补充的备注和标签

点浏览器右上角的插件图标，就是一个可以搜索的下载档案库。所有数据只存在你电脑的浏览器里，不上传、无统计、无网络请求。

## 安装（3 步，约 1 分钟）

1. 解压 zip 包（如果还没解压）
2. 打开 Chrome / Edge，地址栏输入 `chrome://extensions`（Edge 是 `edge://extensions`）回车
3. 打开右上角的「开发者模式」，点左上角「加载已解压的扩展程序」，选择解压出来的文件夹

装好后右上角工具栏会出现一个蓝色下载图标，建议点拼图图标 → 旁边的图钉把它固定在工具栏上。

## 日常怎么用

- **平时什么都不用做**：正常下载，后台自动记录，不打扰你
- **下载完成的那一刻**：来源网页右下角会出现一条「已记录来源」提示，3 秒内点提示里的「查看记录」就能直接进入整页档案库；不点它会自动消失
- **想查"这文件哪来的"**：点右上角图标（或按快捷键 `Alt+Shift+D`）→ 用文件名、网站、网页标题、备注或标签搜索
- **回到当时的网页**：记录上点「打开来源页」
- **打开文件所在位置**：记录上点「打开文件位置」
- **备注 / 打标签**：点「备注与标签」，比如记下"报销要用"、"账号是哪个"
- **备份**：「导出 JSON」导出全部记录；换电脑后「导入 JSON」恢复

## 看记录的三个入口

入口不藏在设置里，而是放在你真正会想起它的三个时刻：

| 入口 | 位置 | 说明 |
| --- | --- | --- |
| 页面内浮层 | 来源网页右下角 | 下载完成后出现「已记录来源 · 文件 ← 域名」，附一个「查看记录」按钮，点击打开整页记录页并置前；浮层照常 3 秒后自动淡出 |
| 全局快捷键 | 任意页面 | `Alt+Shift+D` 打开工具栏弹窗。可在 `chrome://extensions/shortcuts` 里改成你顺手的组合 |
| 工具栏图标 | 浏览器右上角 | 点插件图标打开弹窗；弹窗适合快速搜索，整页记录页适合翻长列表 |

**关于 `chrome://downloads`**：它是浏览器内部页面，Chrome 不允许任何扩展向其中注入脚本、读取 DOM 或修改样式，所以"在浏览器自带下载列表里直接标注来源、加按钮"在技术上做不到（不是权限没申请，而是设计上就禁止）。因此本扩展把入口放在上面三个贴近使用时刻的位置，并用扩展自己的整页 `records.html` 提供全宽的搜索、筛选、备注与备份界面。

### 自定义快捷键

1. 地址栏打开 `chrome://extensions/shortcuts`
2. 找到「下载溯源 Download Provenance」
3. 点「打开下载溯源弹窗」旁的输入框，按下你想要的组合键

若 `Alt+Shift+D` 已被系统或其他扩展占用，Chrome 会保留空白，同样在上面的页面里指定即可。

## 数据与隐私

- 全部记录存在 `chrome.storage.local`，容量上限 2000 条，满了自动淘汰最旧的
- 不读取网页正文，只记网址、标题和下载信息
- 无任何后端、账号、统计上报

## 它不做什么

- 不拦截、不改写下载本身
- 不上传任何东西

---

## 开发者

TypeScript · Vite · Vitest · Chrome Extension Manifest V3。

```sh
npm install
npm test        # Vitest: storage, search, background handlers, toast 消息流
npm run typecheck
npm run build   # 产出 dist/（popup + records 整页 + background + icons）
```

```
src/shared/      types, storage adapter, search/filter, formatting, toast, 消息常量
src/background/  下载监听、页面上下文提取、浮层注入、「查看记录」消息处理
src/popup/       工具栏弹窗 HTML/CSS/TS
src/records/     整页记录页：复用 popup 的列表逻辑，只加载不同的布局样式
public/          manifest.json、icons/（含 source.svg 源文件），复制进 dist/
tests/           Vitest 单元测试（mock chrome API）
```

改动后：`npm run build`，再到 `chrome://extensions` 点扩展卡片上的刷新按钮。
