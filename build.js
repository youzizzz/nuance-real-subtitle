// 从 subtitle.js 生成手机用的两个版本：
//   dist/nuance-subtitle.user.js  Safari「Userscripts」App 用，打开页面自动加载
//   dist/bookmarklet.txt          书签小工具，iPhone 上 Safari / Chrome 都能用
// 用法：node build.js
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, 'subtitle.js'), 'utf8');
const dist = path.join(__dirname, 'dist');
fs.mkdirSync(dist, { recursive: true });

const header = `// ==UserScript==
// @name         Nuance Real Subtitle
// @match        https://app.nuancelabs.ai/*
// @run-at       document-start
// @inject-into  page
// ==/UserScript==
`;
fs.writeFileSync(path.join(dist, 'nuance-subtitle.user.js'), header + src);

// 只去掉整行注释（行内的 https:// 不能动），缩短书签长度
const code = src.split('\n').filter(l => !l.trim().startsWith('//')).map(l => l.trim()).join('\n');
// 字幕框要到通话开始才出现，书签点完给个 2 秒提示，免得不知道点没点上。
// 页面里已经有旧版（网站切页不刷新，旧版还在）时新版不会生效，提示刷新
const version = src.match(/const VERSION = '(.+?)'/)[1];
const wrapped = `(() => { const prev = window.__nuanceSubtitle;
${code}
let lang = navigator.language; try { lang = localStorage.getItem('nuanceSubtitleLang') || lang; } catch {}
const M = /^zh/i.test(lang) ? ['字幕 ${version} 已加载，可以开始通话了', '字幕 ${version} 已经加载过了', '页面里还是旧版字幕，请刷新页面后再点书签']
  : /^ja/i.test(lang) ? ['字幕 ${version} を読み込みました。通話を始めてください', '字幕 ${version} は読み込み済みです', '古いバージョンが動いています。ページを再読み込みしてからもう一度ブックマークを押してください']
  : ['Subtitles ${version} loaded, you can start the call', 'Subtitles ${version} already loaded', 'An older version is running. Reload the page, then tap the bookmark again'];
const msg = !prev ? M[0] : prev === '${version}' ? M[1] : M[2];
const d = document.createElement('div'); d.textContent = msg;
d.style.cssText = 'position:fixed;left:50%;top:20px;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:8px;background:rgba(0,0,0,.75);color:#fff;font:14px system-ui,sans-serif';
document.body.appendChild(d); setTimeout(() => d.remove(), prev && prev !== '${version}' ? 5000 : 2000); })();`;
fs.writeFileSync(path.join(dist, 'bookmarklet.txt'), 'javascript:' + encodeURIComponent(wrapped));

console.log('built', fs.readdirSync(dist));
