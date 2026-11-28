# nuance-real-subtitle

给 [Nuance Labs](https://app.nuancelabs.ai/) 的 AI 英语视频对话加上**实时双语字幕**：
老师说的、你自己说的，都显示英文原文 + 中文翻译。支持电脑 Chrome 扩展、iPhone Safari、iPhone Chrome（书签）。

> 非官方项目，与 Nuance Labs 无关。

## 原理

网站本身就会把双方说的话以文字形式实时推给浏览器（LiveKit 数据通道上的 `nuance_live` 话题，
事件格式见[官方文档](https://docs.nuancelabs.ai/server-events)），只是页面没显示。
本项目在 `RTCDataChannel` 层读取这些事件并叠加字幕，**不做语音识别、不上传音频**，网站原有功能不受影响。
翻译优先用 Chrome 内置离线翻译，不可用时用 Google 翻译接口。

## 文件

- `subtitle.js`：核心脚本，三种安装方式共用
- `manifest.json`：电脑 Chrome 扩展
- `build.js`：`node build.js` 生成 `dist/` 下手机用的两个版本（改了 subtitle.js 要重新跑）

## 电脑 Chrome（扩展）

1. 打开 `chrome://extensions`，右上角打开「开发者模式」
2. 「加载已解压的扩展程序」→ 选本仓库目录（含 `manifest.json` 的那一层）
3. 刷新 nuancelabs 页面，开始通话后字幕框自动出现在老师视频底部

翻译优先用 Chrome 内置离线翻译（第一次需点一下页面下载模型），不可用时用 Google。

## iPhone Safari（推荐，自动加载）

1. App Store 装免费的「Userscripts」（作者 Justin Wasack / quoid）
2. 设置 → App → Safari → 扩展 → Userscripts：打开，并允许在 app.nuancelabs.ai 上运行
3. 把 `dist/nuance-subtitle.user.js` 放进 Userscripts 的脚本文件夹（可以用「文件」App；或在 Safari 里点地址栏左侧的扩展图标 → Userscripts → 新建 JS，粘贴全文保存）
4. 打开 nuancelabs 开始通话，字幕框自动出现

## iPhone Chrome / Safari（书签）

iOS 上的 Chrome 不支持扩展，只能用书签：

1. 随便收藏一个网页，编辑这个书签：名字改成 `字幕`，网址换成 `dist/bookmarklet.txt` 的全部内容
   （电脑 Chrome 登录同一个账号的话，书签加在电脑上会自动同步到手机 Chrome）
2. 打开 nuancelabs，**在点开始通话之前**：
   - Chrome：地址栏输入「字幕」，点下拉里那个书签
   - Safari：书签栏里点「字幕」
3. 顶部提示「字幕 x.x 已加载」后再开始通话；刷新页面后要重新点。如果提示「页面里还是旧版字幕」，刷新页面再点一次

## 已知限制

- 手机上没有 Chrome 内置翻译，只能用 Google 翻译接口，手机网络需要能访问 Google
- 你打字发的消息不在转写事件里，不会出字幕
- 字幕框只在对话中显示：对话开始时出现，结束后消失；首页、录制回放页不显示
- 字幕框只显示最新一句（老师或我，谁在说显示谁），贴在老师画面底部，不拦截点击
