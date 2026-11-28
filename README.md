# nuance-real-subtitle

**中文** | [English](README.en.md)

给 [Nuance Labs](https://app.nuancelabs.ai/) 的 AI 英语视频对话加上**实时双语字幕**：
老师说的、你自己说的，都显示英文原文 + 翻译，字幕直接叠在说话人的画面底部。
支持电脑 Chrome、iPhone Safari、iPhone Chrome。

![效果示意](docs/demo-zh.png)

> 非官方项目，与 Nuance Labs 无关。

## 先试试最简单的办法：Chrome 自带实时字幕

如果你用电脑 Chrome，而且**只需要看老师说的话**，不用装任何东西：

1. 地址栏打开 `chrome://settings/accessibility`
2. 打开「实时字幕」；想要翻译再打开「实时翻译」，选目标语言
3. 回到 nuancelabs 通话，老师说话时屏幕上会出现一个字幕浮窗

![Chrome 实时字幕设置](docs/live-caption-zh.png)

它的局限：只识别网页播放出来的声音，所以**没有你自己说的话**；字幕是 Chrome 的独立浮窗，不在老师画面上；
手机 Chrome 没有这个功能。满足不了的话再用下面的方案。

## 本项目比实时字幕多做了什么

| | Chrome 实时字幕 | 本项目 |
|---|---|---|
| 老师说的话 | ✅ | ✅ |
| 我说的话 | ❌ | ✅ |
| 翻译 | ✅（需开实时翻译） | ✅ |
| 字幕位置 | 独立浮窗 | 叠在说话人的画面底部 |
| 手机（iPhone Safari / Chrome） | ❌ | ✅ |
| 准确度 | Chrome 自己做语音识别 | 用网站自己的转写文字，和网站一致 |

## 原理

```mermaid
flowchart LR
  A["Nuance 服务器"] -- "转写文字事件<br/>(nuance_live)" --> B["浏览器里的<br/>WebRTC 数据通道"]
  B --> W["网站原有功能<br/>照常工作"]
  B --> C["本脚本读出<br/>老师 / 我的原文"]
  C --> D["翻译<br/>Chrome 内置离线 / Google"]
  D --> E["字幕叠在<br/>说话人的画面底部"]
```

网站本身就会把双方说的话以文字形式实时推给浏览器（LiveKit 数据通道上的 `nuance_live` 话题，
事件格式见[官方文档](https://docs.nuancelabs.ai/server-events)），只是页面没显示。
本项目在 `RTCDataChannel` 层读取这些事件并叠加字幕，**不做语音识别、不上传音频**，网站原有功能不受影响。

- 只在对话中显示：对话开始时出现，结束后消失；首页、录制回放页不显示
- 只显示最新一句：老师说话贴在老师画面上，你说话贴在你的画面上（没开摄像头就显示在老师画面上）
- 字幕不拦截点击，不影响操作网页

## 安装

### 电脑 Chrome（扩展）

1. 下载本仓库（绿色 Code 按钮 → Download ZIP）并解压
2. 打开 `chrome://extensions`，右上角打开「开发者模式」
3. 「加载已解压的扩展程序」→ 选解压出来的目录（含 `manifest.json` 的那一层）
4. 刷新 nuancelabs 页面，开始通话后字幕自动出现

翻译优先用 Chrome 内置离线翻译（第一次需要点一下页面来下载模型），不可用时用 Google。

### iPhone Safari（推荐，自动加载）

1. App Store 装免费的「Userscripts」（作者 Justin Wasack / quoid）
2. 设置 → App → Safari → 扩展 → Userscripts：打开，并允许在 app.nuancelabs.ai 上运行
3. 打开 [dist/nuance-subtitle.user.js](dist/nuance-subtitle.user.js) → Raw，全选复制；
   在 Safari 里点地址栏左侧的扩展图标 → Userscripts → 新建 JS，粘贴全文保存
4. 打开 nuancelabs 开始通话，字幕自动出现

### iPhone Chrome / Safari（书签）

iOS 上的 Chrome 不支持扩展，只能用书签：

1. 打开 [dist/bookmarklet.txt](dist/bookmarklet.txt) → Raw，全选复制
2. 随便收藏一个网页，编辑这个书签：名字改成 `字幕`，网址换成刚复制的内容
   （电脑 Chrome 登录同一个账号的话，书签加在电脑上会自动同步到手机 Chrome）
3. 打开 nuancelabs，**在点开始通话之前**：
   - Chrome：地址栏输入「字幕」，点下拉里那个书签
   - Safari：书签栏里点「字幕」
4. 顶部提示「字幕 x.x 已加载」后再开始通话；刷新页面后要重新点。
   如果提示「页面里还是旧版字幕」，刷新页面再点一次

## 切换翻译语言

默认翻译成**你的浏览器 / 系统语言**：中文系统翻成中文，日语系统翻成日语。浏览器语言是英语时不翻译，只显示原文。

想手动指定，在 nuancelabs 页面上执行下面这句，然后刷新页面：

```js
localStorage.nuanceSubtitleLang = 'ja'
```

- **电脑**：在 nuancelabs 页面按 F12 → Console，粘贴回车
- **手机**：新建一个书签，网址填 `javascript:localStorage.nuanceSubtitleLang='ja';location.reload()`，
  在 nuancelabs 页面点一次（用书签方式的，刷新后再点一次「字幕」书签）

常用语言代码：`zh` 简体中文、`zh-TW` 繁体中文、`ja` 日语、`ko` 韩语、`es` 西班牙语、`fr` 法语、`de` 德语，
其他语言填 Google 翻译支持的代码即可。改回默认：`localStorage.removeItem('nuanceSubtitleLang')`。

## 已知限制

- 手机上没有 Chrome 内置翻译，只能用 Google 翻译接口，手机网络需要能访问 Google
- 你打字发的消息不在转写事件里，不会出字幕
- 网站改版（比如改了事件格式或页面结构）后可能失效

## 开发

- `subtitle.js`：核心脚本，三种安装方式共用
- `manifest.json`：电脑 Chrome 扩展
- `build.js`：`node build.js` 生成 `dist/` 下手机用的两个版本（改了 subtitle.js 要重新跑）

## 写在最后

Nuance Labs 目前还是 **Preview（预览版）**，官方以后很可能会自己加上字幕和翻译功能。
本项目只是在那之前给大家临时用的小工具，官方功能上线后就可以不用它了。

## License

MIT
