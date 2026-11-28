// ==UserScript==
// @name         Nuance Real Subtitle
// @match        https://app.nuancelabs.ai/*
// @run-at       document-start
// @inject-into  page
// ==/UserScript==
// Nuance 实时双语字幕（老师 + 我，英文原文 + 翻译）
// 原理：页面 SDK 通过 LiveKit 数据通道(topic "nuance_live")收到 JSON 事件，
// 事件格式见 https://docs.nuancelabs.ai/server-events ，这里在 RTCDataChannel 层把它们抠出来显示。
// 必须在通话开始前运行（扩展/用户脚本在 document_start 自动注入；书签要在点「开始」之前点）。
(() => {
  // 书签提示里会显示版本号，用来确认手机上跑的是不是新版
  const VERSION = '1.4';
  if (window.__nuanceSubtitle) return;
  window.__nuanceSubtitle = VERSION;

  // 翻译成哪种语言：默认跟浏览器/系统语言；手动指定就在这个网站上执行
  //   localStorage.nuanceSubtitleLang = 'ja'   （改回默认：localStorage.removeItem('nuanceSubtitleLang')）
  // 然后刷新页面。英语不翻译，只显示原文
  let lang = navigator.language || 'en';
  try { lang = localStorage.getItem('nuanceSubtitleLang') || lang; } catch {}
  lang = lang.toLowerCase();
  const base = lang.split('-')[0];
  const hant = base === 'zh' && /^zh-(tw|hk|mo|hant)/.test(lang);
  const TARGET = hant ? 'zh-Hant' : base;               // Chrome 内置翻译用的语言码
  const GOOGLE_TL = base === 'zh' ? (hant ? 'zh-TW' : 'zh-CN') : base;
  const LABELS = {
    zh: ['老师：', '我：'], 'zh-Hant': ['老師：', '我：'], ja: ['先生：', '私：'], ko: ['선생님: ', '나: '],
    es: ['Profesora: ', 'Yo: '], fr: ['Prof : ', 'Moi : '], de: ['Lehrerin: ', 'Ich: '],
  };
  const [AI_LABEL, ME_LABEL] = LABELS[TARGET] || ['Teacher: ', 'Me: '];
  const dec = new TextDecoder();
  const seenTypes = new Set();

  // ---------- 字幕面板 ----------
  const turns = [];
  const remoteTracks = new Set();
  let list = null;
  let wrap = null;
  let panel = null;
  let avatar = null;
  let selfVideo = null;
  const clips = new Map();

  function mountUI() {
    // wrap 是一层不拦点击的定位框：盖在说话人的视频上，字幕贴底；找不到视频就铺满屏幕，字幕在屏幕底部
    wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;' +
      'display:flex;align-items:flex-end;justify-content:center';
    panel = wrap.appendChild(document.createElement('div'));
    // 盖在老师画面上不加底色，靠描边保证在亮背景上也看得清
    panel.style.cssText = 'box-sizing:border-box;overflow:hidden;padding:8px 12px;border-radius:10px;' +
      'color:#fff;display:flex;flex-direction:column;justify-content:flex-end;' +
      'text-shadow:0 0 2px #000,0 0 4px #000,0 1px 3px #000';
    list = panel.appendChild(document.createElement('div'));
    document.body.appendChild(wrap);
  }

  // 字幕框只在对话中存在：收到第一条对话事件时出现，session.closed 或数据通道关闭时消失
  let active = false;
  let finder = null;
  function startSession() {
    if (active) return;
    active = true;
    if (!wrap) mountUI();
    wrap.style.display = 'flex';
    finder = setInterval(() => {
      avatar = findVideo(true);
      selfVideo = findVideo(false);
      clips.clear();
      for (const v of [avatar, selfVideo]) if (v) clips.set(v, clipAncestors(v));
    }, 500);
    place();
    render();
  }
  function endSession() {
    if (!active) return;
    active = false;
    clearInterval(finder);
    wrap.style.display = 'none';
    turns.length = 0;
    avatar = selfVideo = null;
    clips.clear();
  }

  // 老师视频 = 面积最大的、在播远端轨（WebRTC 收到的轨，见下方 remoteTracks）的 <video>；
  // 我的视频 = 面积最大的、正开着的本地摄像头轨的 <video>（关了摄像头就找不到，我的字幕退回老师画面）
  function findVideo(remote) {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      const track = v.srcObject?.getVideoTracks?.()[0];
      if (!track || remoteTracks.has(track.id) !== remote) continue;
      if (!remote && (track.readyState !== 'live' || !track.enabled)) continue;
      const r = v.getBoundingClientRect();
      if (r.width * r.height > area) { best = v; area = r.width * r.height; }
    }
    return best;
  }

  // 老师视频是「裁切」显示的：<video> 本身比看得见的圆角框大，靠外层 overflow:hidden 剪掉。
  // 记下这些会裁切它的祖先，定位时取交集，得到真正看得见的那块
  function clipAncestors(el) {
    const out = [];
    for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out.push(p);
    }
    return out;
  }
  function visibleRect(el) {
    let { left, top, right, bottom } = el.getBoundingClientRect();
    for (const p of clips.get(el) || []) {
      const c = p.getBoundingClientRect();
      left = Math.max(left, c.left); top = Math.max(top, c.top);
      right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
    }
    left = Math.max(left, 0); top = Math.max(top, 0);
    right = Math.min(right, innerWidth); bottom = Math.min(bottom, innerHeight);
    return { left, top, width: right - left, height: bottom - top };
  }

  // 每帧跟着说话人视频的位置走（页面滚动、横竖屏切换都跟得上）
  function place() {
    if (!active) return;
    const me = turns[turns.length - 1]?.who === 'me';
    const target = me && selfVideo?.isConnected ? selfVideo : avatar;
    const r = target?.isConnected && visibleRect(target);
    const mobile = innerWidth <= 600;
    panel.style.fontSize = `${mobile ? 15 : 17}px`;
    panel.style.lineHeight = '1.45';
    panel.style.fontFamily = 'system-ui,sans-serif';
    if (r && r.width > 0 && r.height > 0) {
      Object.assign(wrap.style, {
        left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', padding: '8px',
      });
      Object.assign(panel.style, { width: '100%', maxHeight: '45%', background: 'none' });
    } else {
      Object.assign(wrap.style, {
        left: '0', top: '0', width: '100%', height: '100%', padding: `0 0 ${mobile ? 110 : 24}px`,
      });
      Object.assign(panel.style, { width: 'min(94vw,760px)', maxHeight: '45vh', background: 'rgba(0,0,0,.72)' });
    }
    requestAnimationFrame(place);
  }

  function render() {
    if (!list) return;
    if (!turns.length) {
      list.replaceChildren();
      return;
    }
    // 只显示最新的一句（谁在说就显示谁）
    const t = turns[turns.length - 1];
    const en = document.createElement('div');
    en.textContent = (t.who === 'me' ? ME_LABEL : AI_LABEL) + t.en;
    const tr = document.createElement('div');
    tr.style.cssText = 'color:#ffd666;font-size:.9em';
    tr.textContent = t.tr;
    list.replaceChildren(en, tr);
  }

  // ---------- 翻译 ----------
  // 优先 Chrome 内置 Translator(离线)；首次下载模型必须有用户点击，所以挂到第一次 pointerdown 上。
  // 内置不可用（Safari、手机 Chrome）时用 Google 网页翻译接口，需要能访问 Google。
  const google = async text => {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${GOOGLE_TL}&dt=t&q=` +
      encodeURIComponent(text);
    const r = await (await fetch(url)).json();
    return r[0].map(x => x[0]).join('');
  };
  let translate = google;
  async function initTranslator() {
    try {
      const translator = await Translator.create({
        sourceLanguage: 'en', targetLanguage: TARGET,
      });
      translate = t => translator.translate(t);
    } catch (e) {
      console.warn('[字幕] 内置翻译不可用，用 Google：', e);
    }
  }
  if (base !== 'en' && 'Translator' in self) {
    Translator.availability({ sourceLanguage: 'en', targetLanguage: TARGET }).then(a => {
      if (a === 'available') initTranslator();
      else if (a !== 'unavailable') addEventListener('pointerdown', initTranslator, { once: true, capture: true });
    });
  }

  async function translateTurn(t) {
    clearTimeout(t.timer);
    const text = t.en.trim();
    if (!text || text === t.src || base === 'en') return;
    t.src = text;
    try {
      const out = await translate(text);
      if (t.src === text) { t.tr = out; render(); }
    } catch (e) {
      console.warn('[字幕] 翻译失败', e);
    }
  }
  // 说话中途停顿 0.8 秒就先翻一版，长句子不用等说完
  function translateSoon(t) {
    clearTimeout(t.timer);
    t.timer = setTimeout(() => translateTurn(t), 800);
  }

  // ---------- 事件 → 字幕 ----------
  function openTurn(who) {
    const last = turns[turns.length - 1];
    if (last && last.who === who && !last.closed) return last;
    const t = { who, en: '', tr: '' };
    turns.push(t);
    if (turns.length > 20) turns.shift();
    return t;
  }

  function onEvent(ev) {
    if (!seenTypes.has(ev.type)) { seenTypes.add(ev.type); console.log('[字幕] 新事件类型', ev.type, ev); }
    if (ev.type === 'session.closed') return endSession();
    startSession();
    switch (ev.type) {
      case 'session.output_transcript.delta': {
        const t = openTurn('ai');
        t.en += ev.delta ?? '';
        translateSoon(t);
        break;
      }
      case 'session.output_audio.done':
        for (const t of turns) if (t.who === 'ai' && !t.closed) { t.closed = true; translateTurn(t); }
        break;
      case 'session.input_transcript.delta': {
        const t = openTurn('me');
        t.en += ev.delta ?? '';
        translateSoon(t);
        break;
      }
      case 'session.input_transcript.done': {
        // done 是定稿：有 replaces_event_id 就替换那一轮，否则落到最近一轮还没定稿的「我」
        let t = ev.replaces_event_id && turns.find(x => x.id === ev.replaces_event_id);
        if (!t) t = [...turns].reverse().find(x => x.who === 'me' && !x.final);
        if (!t) t = openTurn('me');
        Object.assign(t, { en: ev.transcript ?? t.en, id: ev.event_id, final: true, closed: true });
        translateTurn(t);
        break;
      }
      default:
        return;
    }
    render();
  }

  // ---------- 抓 RTCDataChannel ----------
  // LiveKit 包是 protobuf，JSON 载荷原样嵌在里面：解码成文本后截取第一个 { 到最后一个 }
  function sniff(data, channel) {
    if (typeof data !== 'string') data = dec.decode(data);
    if (!data.includes('session.')) return;
    const i = data.indexOf('{'), j = data.lastIndexOf('}');
    if (i < 0 || j < i) return;
    let ev;
    try { ev = JSON.parse(data.slice(i, j + 1)); } catch { return; }
    // 没收到 session.closed 就断开（离开页面、掉线）时，靠通道关闭收起字幕
    if (!watched.has(channel)) { watched.add(channel); channel.addEventListener('close', endSession); }
    onEvent(ev);
  }
  const watched = new WeakSet();

  const desc = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage');
  Object.defineProperty(RTCDataChannel.prototype, 'onmessage', {
    configurable: true,
    get() { return desc.get.call(this); },
    set(fn) {
      const channel = this;
      desc.set.call(this, function (e) {
        try { sniff(e.data, channel); } catch {}
        return fn && fn.apply(this, arguments);
      });
    },
  });
  console.log('[字幕] 已挂载');

  // 记下 WebRTC 收到的远端轨 id，用来认出哪个 <video> 是老师（本地摄像头不会出现在这里）
  const PC = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends PC {
    constructor(...args) {
      super(...args);
      this.addEventListener('track', e => remoteTracks.add(e.track.id));
    }
  };
})();
