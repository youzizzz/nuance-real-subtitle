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
// @name         Nuance 双语字幕
// @match        https://app.nuancelabs.ai/*
// @run-at       document-start
// @inject-into  page
// ==/UserScript==
`;
fs.writeFileSync(path.join(dist, 'nuance-subtitle.user.js'), header + src);

// 只去掉整行注释（行内的 https:// 不能动），缩短书签长度
const code = src.split('\n').filter(l => !l.trim().startsWith('//')).map(l => l.trim()).join('\n');
fs.writeFileSync(path.join(dist, 'bookmarklet.txt'), 'javascript:' + encodeURIComponent(code));

console.log('built', fs.readdirSync(dist));
