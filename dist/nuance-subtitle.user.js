// ==UserScript==
// @name         Nuance 双语字幕
// @match        https://app.nuancelabs.ai/*
// @run-at       document-start
// @inject-into  page
// ==/UserScript==
// Nuance 实时双语字幕（老师 + 我，英文原文 + 中文翻译）
// 原理：页面 SDK 通过 LiveKit 数据通道(topic "nuance_live")收到 JSON 事件，
// 事件格式见 https://docs.nuancelabs.ai/server-events ，这里在 RTCDataChannel 层把它们抠出来显示。
// 必须在通话开始前运行（扩展/用户脚本在 document_start 自动注入；书签要在点「开始」之前点）。
(() => {
  if (window.__nuanceSubtitle) return;
  window.__nuanceSubtitle = true;

  const TARGET = 'zh';
  const MAX_TURNS = 4;
  const dec = new TextDecoder();
  const seenTypes = new Set();

  // ---------- 字幕面板 ----------
  const turns = [];
  const remoteTracks = new Set();
  let list = null;
  let status = null;
  let wrap = null;
  let panel = null;
  let avatar = null;
  let collapsed = false;
  let statusText = '翻译：Google 网页接口';

  function mountUI() {
    // wrap 是一层不拦点击的定位框：找到老师视频就盖在视频上，字幕贴底；找不到就铺满屏幕，字幕在屏幕底部
    wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;' +
      'display:flex;align-items:flex-end;justify-content:center';
    panel = wrap.appendChild(document.createElement('div'));
    panel.style.cssText = 'pointer-events:auto;box-sizing:border-box;overflow:hidden;padding:8px 12px;' +
      'border-radius:10px;color:#fff;display:flex;flex-direction:column;justify-content:flex-end';
    list = panel.appendChild(document.createElement('div'));
    status = panel.appendChild(document.createElement('div'));
    status.style.cssText = 'color:#bfbfbf;font-size:11px;margin-top:4px';
    // 点面板在「最近几轮」和「只看最新一句」之间切换，手机上少挡画面
    panel.addEventListener('click', () => { collapsed = !collapsed; render(); });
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
    finder = setInterval(() => { avatar = findAvatarVideo(); }, 500);
    place();
    render();
  }
  function endSession() {
    if (!active) return;
    active = false;
    clearInterval(finder);
    wrap.style.display = 'none';
    turns.length = 0;
    avatar = null;
  }

  // 老师视频 = 面积最大的、在播远端轨（WebRTC 收到的轨，见下方 remoteTracks）的 <video>
  function findAvatarVideo() {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      const track = v.srcObject?.getVideoTracks?.()[0];
      if (!track || !remoteTracks.has(track.id)) continue;
      const r = v.getBoundingClientRect();
      if (r.width * r.height > area) { best = v; area = r.width * r.height; }
    }
    return best;
  }

  // 每帧跟着老师视频的位置走（页面滚动、横竖屏切换都跟得上）
  function place() {
    if (!active) return;
    const r = avatar?.isConnected && avatar.getBoundingClientRect();
    const mobile = innerWidth <= 600;
    panel.style.fontSize = `${mobile ? 15 : 17}px`;
    panel.style.lineHeight = '1.45';
    panel.style.fontFamily = 'system-ui,sans-serif';
    if (r && r.width > 0 && r.height > 0) {
      Object.assign(wrap.style, {
        left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', padding: '8px',
      });
      Object.assign(panel.style, { width: '100%', maxHeight: '45%', background: 'rgba(0,0,0,.55)' });
    } else {
      Object.assign(wrap.style, {
        left: '0', top: '0', width: '100%', height: '100%', padding: `0 0 ${mobile ? 110 : 24}px`,
      });
      Object.assign(panel.style, { width: 'min(94vw,760px)', maxHeight: '45vh', background: 'rgba(0,0,0,.72)' });
    }
    requestAnimationFrame(place);
  }

  function setStatus(text) {
    statusText = text;
    if (status) status.textContent = text + '（点字幕框可折叠）';
  }

  function render() {
    if (!list) return;
    setStatus(statusText);
    if (!turns.length) {
      list.textContent = '字幕已就绪';
      return;
    }
    list.replaceChildren(...turns.slice(collapsed ? -1 : -MAX_TURNS).map(t => {
      const me = t.who === 'me';
      const row = document.createElement('div');
      row.style.cssText = 'margin-top:6px';
      const en = row.appendChild(document.createElement('div'));
      en.style.color = me ? '#91caff' : '#fff';
      en.textContent = (me ? '我：' : '老师：') + t.en;
      const zh = row.appendChild(document.createElement('div'));
      zh.style.cssText = `color:${me ? '#95de64' : '#ffd666'};font-size:.9em`;
      zh.textContent = t.zh;
      return row;
    }));
    // 放不下时按整轮去掉最早的，别在顶部露出半句
    while (list.children.length > 1 && list.getBoundingClientRect().top < panel.getBoundingClientRect().top) {
      list.firstChild.remove();
    }
  }

  // ---------- 翻译 ----------
  // 优先 Chrome 内置 Translator(离线)；首次下载模型必须有用户点击，所以挂到第一次 pointerdown 上。
  // 内置不可用（Safari、手机 Chrome）时用 Google 网页翻译接口，需要能访问 Google。
  const google = async text => {
    const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=' +
      encodeURIComponent(text);
    const r = await (await fetch(url)).json();
    return r[0].map(x => x[0]).join('');
  };
  let translate = google;
  async function initTranslator() {
    try {
      const translator = await Translator.create({
        sourceLanguage: 'en', targetLanguage: TARGET,
        monitor: m => m.addEventListener('downloadprogress', e => {
          setStatus(`翻译模型下载中 ${Math.round(e.loaded * 100)}%`);
        }),
      });
      translate = t => translator.translate(t);
      setStatus('翻译：Chrome 内置(离线)');
    } catch (e) {
      console.warn('[字幕] 内置翻译不可用，用 Google：', e);
    }
  }
  if ('Translator' in self) {
    Translator.availability({ sourceLanguage: 'en', targetLanguage: TARGET }).then(a => {
      if (a === 'available') initTranslator();
      else if (a !== 'unavailable') {
        setStatus('点一下页面任意处，启用 Chrome 内置翻译(先用 Google)');
        addEventListener('pointerdown', initTranslator, { once: true, capture: true });
      }
    });
  }

  async function translateTurn(t) {
    clearTimeout(t.timer);
    const text = t.en.trim();
    if (!text || text === t.src) return;
    t.src = text;
    try {
      const out = await translate(text);
      if (t.src === text) { t.zh = out; render(); }
    } catch (e) {
      console.warn('[字幕] 翻译失败', e);
      setStatus('翻译失败：' + e.message);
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
    const t = { who, en: '', zh: '' };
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
