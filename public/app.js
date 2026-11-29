// Saathi client: voice in (Web Speech API), voice out (ElevenLabs or the browser
// voice), and a scripted demo player. The server owns the tutoring logic.
'use strict';

const $ = (id) => document.getElementById(id);
const els = {
  body: document.body, saathi: $('saathi'), heard: $('heard'), heardText: $('heardText'), cards: $('cards'),
  topic: $('topic'), topicEmoji: $('topicEmoji'), topicTitle: $('topicTitle'), topicHi: $('topicHi'), progress: $('progress'),
  mic: $('mic'), hint: $('hint'), wave: $('wave'), repeat: $('repeat'), slower: $('slower'), keyboard: $('keyboard'),
  typebox: $('typebox'), typed: $('typed'), lang: $('lang'), stars: $('stars'), starCount: $('starCount'), status: $('status'),
  demoSheet: $('demoSheet'), demoOpen: $('demoOpen'), demoStop: $('demoStop'),
};

const SPEECH_LANG = { hi: 'hi-IN', mr: 'mr-IN', ta: 'ta-IN', bn: 'bn-IN', en: 'en-IN' };
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const SILENCE_MS = 1500; // stop listening 1.5 s after the child stops talking
const SHY_WAIT_MS = 7000; // nothing said yet: reassure, then keep waiting

const app = {
  sessionId: null,
  lang: 'hi',
  status: { ai: 'key-not-set', voice: 'browser' },
  last: null,
  state: 'idle',
  demo: null, // { cancelled: boolean } while a demo runs
  rec: null,
  audio: null,
};

try { app.lang = localStorage.getItem('saathi.lang') || 'hi'; } catch { /* storage blocked */ }
els.lang.value = app.lang;

// ---------------- UI state ----------------

const HINTS = {
  idle: 'Mic dabao aur bolo',
  listening: 'Sun raha hoon… bolo',
  thinking: 'Soch raha hoon…',
  speaking: 'Saathi bol raha hai…',
};
const MIC_LABELS = {
  idle: 'Bolna shuru karo (start speaking)',
  listening: 'Bolna band karo (stop)',
  thinking: 'Saathi soch raha hai',
  speaking: 'Saathi ko roko aur bolo (interrupt and speak)',
};

function setState(state) {
  app.state = state;
  els.body.dataset.state = state;
  els.hint.textContent = HINTS[state];
  els.mic.setAttribute('aria-label', MIC_LABELS[state]);
}

function render(out) {
  app.last = out;
  const show = out.show || {};
  els.saathi.textContent = out.say;

  if (show.title) {
    els.topic.hidden = false;
    els.topicEmoji.textContent = show.emoji || '';
    els.topicTitle.textContent = show.title;
    els.topicHi.textContent = show.titleHi || '';
  } else if (show.emoji) {
    els.topic.hidden = false;
    els.topicEmoji.textContent = show.emoji;
    els.topicTitle.textContent = '';
    els.topicHi.textContent = '';
  } else {
    els.topic.hidden = true;
  }

  els.progress.replaceChildren();
  if (show.progress) {
    for (let i = 0; i < show.progress.total; i++) {
      const li = document.createElement('li');
      if (i < show.progress.done) li.className = 'done';
      else if (i === show.progress.done) li.className = 'now';
      li.setAttribute('aria-label', `Sawal ${i + 1}${i < show.progress.done ? ', ho gaya' : ''}`);
      els.progress.append(li);
    }
  }

  els.cards.replaceChildren();
  els.cards.classList.toggle('picker', (show.cards || []).length > 2);
  for (const c of show.cards || []) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'choice';
    b.dataset.value = c.value;
    b.innerHTML = `<span class="em" aria-hidden="true"></span><span><span class="lbl"></span>${c.sub ? '<small></small>' : ''}</span>`;
    b.querySelector('.em').textContent = c.emoji || '';
    b.querySelector('.lbl').textContent = c.label;
    if (c.sub) b.querySelector('small').textContent = c.sub;
    b.addEventListener('click', () => onCard(c));
    els.cards.append(b);
  }

  const stars = show.stars || 0;
  els.starCount.textContent = String(stars);
  els.stars.setAttribute('aria-label', `Stars earned: ${stars}`);
  els.repeat.disabled = false;
  els.slower.disabled = false;
}

function showHeard(text) {
  els.heard.hidden = !text && app.state !== 'listening';
  els.heardText.textContent = text || '';
}

// ---------------- talking to the server ----------------

async function sendTurn(payload) {
  setState('thinking');
  try {
    const res = await fetch('/api/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: app.sessionId, lang: app.lang, ...payload }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const out = await res.json();
    app.sessionId = out.sessionId;
    render(out);
    return out;
  } catch (err) {
    console.warn('[saathi] turn failed', err);
    const out = { say: 'Network thoda kamzor hai. Ek second ruko, phir mic dabao.', show: {}, listen: false, mood: 'calm' };
    render(out);
    return out;
  }
}

// ---------------- voice out ----------------

let voices = [];
function loadVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.addEventListener('voiceschanged', loadVoices); }

function pickVoice(prefer) {
  const by = (code) => voices.find((v) => v.lang.replace('_', '-').toLowerCase() === code.toLowerCase());
  const tries = prefer === 'child' ? ['en-IN', 'hi-IN'] : app.lang === 'hi' ? ['hi-IN', 'en-IN'] : [SPEECH_LANG[app.lang], 'hi-IN', 'en-IN'];
  for (const t of tries) { const v = by(t); if (v) return v; }
  return voices.find((v) => /-IN$/i.test(v.lang)) || null;
}

function browserSpeak(text, { rate = 1, pitch = 1, who = 'saathi' } = {}) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) return resolve();
    speechSynthesis.cancel();
    // Chrome cuts long utterances off, so speak sentence by sentence.
    const parts = text.match(/[^.!?।]+[.!?।]?/g) || [text];
    const voice = pickVoice(who);
    let i = 0;
    const next = () => {
      if (i >= parts.length || (app.demo && app.demo.cancelled)) return resolve();
      const u = new SpeechSynthesisUtterance(parts[i++].trim());
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'hi-IN';
      u.rate = (who === 'child' ? 1.05 : 0.95) * rate;
      u.pitch = pitch;
      u.onend = next;
      u.onerror = next;
      speechSynthesis.speak(u);
    };
    next();
  });
}

async function speak(out) {
  if (!out || !out.say) return;
  setState('speaking');
  const rate = out.rate || 1;
  if (app.status.voice === 'elevenlabs') {
    try {
      const res = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: out.say, mood: out.mood }) });
      if (res.ok) {
        const url = URL.createObjectURL(await res.blob());
        await new Promise((resolve) => {
          const a = new Audio(url);
          app.audio = a;
          a.playbackRate = rate;
          a.onended = a.onerror = () => { URL.revokeObjectURL(url); resolve(); };
          a.play().catch(resolve);
        });
        app.audio = null;
        return;
      }
    } catch { /* fall back to the browser voice */ }
  }
  await browserSpeak(out.say, { rate });
}

function stopSpeaking() {
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (app.audio) { app.audio.pause(); app.audio.onended && app.audio.onended(); }
}

// ---------------- level meter around the mic ----------------

const meter = { stream: null, ctx: null, analyser: null, raf: 0, data: null };

async function startMeter() {
  if (!navigator.mediaDevices || meter.stream) return;
  try {
    meter.stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
    meter.ctx = meter.ctx || new AudioContext();
    const src = meter.ctx.createMediaStreamSource(meter.stream);
    meter.analyser = meter.ctx.createAnalyser();
    meter.analyser.fftSize = 128;
    meter.data = new Uint8Array(meter.analyser.frequencyBinCount);
    src.connect(meter.analyser);
    drawMeter();
  } catch { /* no permission: recognition still works, just no meter */ }
}

function drawMeter() {
  const c = els.wave, g = c.getContext('2d');
  const W = c.width, H = c.height, cx = W / 2, cy = H / 2, bars = 36;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--margin').trim() || '#E2574C';
  g.clearRect(0, 0, W, H);
  if (meter.analyser && app.state === 'listening') {
    meter.analyser.getByteFrequencyData(meter.data);
    g.strokeStyle = color;
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 0; i < bars; i++) {
      const v = meter.data[(i * 2) % meter.data.length] / 255;
      const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
      const r0 = 64, r1 = r0 + 6 + v * 46;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      g.stroke();
    }
  }
  meter.raf = requestAnimationFrame(drawMeter);
}

function stopMeter() {
  cancelAnimationFrame(meter.raf);
  meter.raf = 0;
  if (meter.stream) meter.stream.getTracks().forEach((t) => t.stop());
  meter.stream = null;
  meter.analyser = null;
  const g = els.wave.getContext('2d');
  g.clearRect(0, 0, els.wave.width, els.wave.height);
}

// ---------------- voice in ----------------

function listen() {
  if (!Recognition) { openTypebox('Is browser mein bol kar poochna nahi chalta. Chrome mein kholo, ya yahan likho:'); setState('idle'); return; }
  if (app.rec) return;
  const rec = new Recognition();
  rec.lang = SPEECH_LANG[app.lang] || 'hi-IN';
  rec.interimResults = true;
  rec.continuous = true;
  rec.maxAlternatives = 1;
  app.rec = rec;

  let finalText = '';
  let confSum = 0, confN = 0;
  let silenceTimer = 0, shyTimer = 0, shyCount = 0, heardAnything = false;

  const armShy = () => {
    clearTimeout(shyTimer);
    shyTimer = setTimeout(async () => {
      if (heardAnything) return;
      shyCount += 1;
      if (shyCount === 1) {
        els.hint.textContent = 'Koi baat nahi, aaram se bolo…';
        browserSpeak('Koi baat nahi, aaram se bolo.', { rate: 0.95 });
        armShy();
      } else {
        rec.stop();
      }
    }, SHY_WAIT_MS);
  };

  rec.onstart = () => { setState('listening'); showHeard(''); startMeter(); armShy(); };
  rec.onresult = (e) => {
    heardAnything = true;
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        finalText += r[0].transcript + ' ';
        if (r[0].confidence > 0) { confSum += r[0].confidence; confN += 1; }
      } else interim += r[0].transcript;
    }
    showHeard((finalText + interim).trim());
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => rec.stop(), SILENCE_MS);
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      openTypebox('Mic ki permission nahi mili. Browser mein mic allow karo, ya yahan likho:');
    } else if (e.error === 'network') {
      els.saathi.textContent = 'Internet nahi mil raha, isliye awaaz pehchaan nahi pa raha. Thodi der mein phir try karo, ya likh kar poocho.';
      openTypebox();
    }
  };
  rec.onend = async () => {
    clearTimeout(silenceTimer);
    clearTimeout(shyTimer);
    app.rec = null;
    stopMeter();
    const text = finalText.trim() || els.heardText.textContent.trim();
    if (!text) { setState('idle'); showHeard(''); return; }
    // Chrome often reports 0 confidence for good results; treat "unknown" as fairly sure.
    const confidence = confN ? confSum / confN : 0.85;
    await converse({ text, confidence });
  };
  try { rec.start(); } catch { app.rec = null; setState('idle'); }
}

function stopListening() { if (app.rec) app.rec.stop(); }

// ---------------- the loop ----------------

async function converse(payload) {
  if (payload.text) showHeard(payload.text);
  const out = await sendTurn(payload);
  if (app.demo) return out; // the demo player drives speech itself
  await speak(out);
  if (out.listen && !els.typebox.hidden === false) listen();
  else setState('idle');
  return out;
}

function onMic() {
  if (app.demo) return;
  if (app.state === 'listening') return stopListening();
  if (app.state === 'speaking') { stopSpeaking(); return; }
  if (app.state === 'thinking') return;
  if (meter.ctx && meter.ctx.state === 'suspended') meter.ctx.resume();
  if (!app.sessionId) converse({ action: 'start' });
  else listen();
}

async function onCard(c) {
  if (app.demo) return;
  stopSpeaking();
  stopListening();
  showHeard(c.label);
  await converse({ card: c.value });
}

function openTypebox(label) {
  els.typebox.hidden = false;
  els.keyboard.setAttribute('aria-pressed', 'true');
  if (label) $('typeLabel').textContent = label;
}

// ---------------- demo player ----------------

const DEMOS = {
  clean: [
    { action: 'start' },
    { text: 'मेरा नाम रिया है' },
    { text: 'फ्रैक्शन क्या होता है?' },
    { text: 'हाँ' },
    { text: '2 बटा 4' },
    { text: '3 बटा 8' },
    { text: '1 बटा 2 बड़ा है' },
  ],
  noisy: [
    { action: 'start' },
    { text: 'Aman' },
    { text: '…tion kya…', confidence: 0.3, noise: true },
    { text: 'sir ye frection wala concept samjhao na', confidence: 0.62 },
    { card: 'topic:friction', label: 'Friction' },
    { text: 'kam hota hai' },
    { text: 'garam ho jaate hain' },
    { text: 'friction se' },
  ],
  recover: [
    { action: 'start' },
    { text: 'Priya' },
    { text: 'percentage kaise nikalte hain' },
    { text: 'haan' },
    { text: '30 percent' },
    { text: '100' },
    { text: '50' },
    { text: '10 rupaye' },
    { text: 'pata nahi' },
    { text: '100 rupaye' },
  ],
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function writeHeard(text) {
  els.heard.hidden = false;
  els.heard.classList.add('writing');
  els.heardText.textContent = '';
  for (const ch of text) {
    if (app.demo.cancelled) break;
    els.heardText.textContent += ch;
    await wait(38);
  }
  els.heard.classList.remove('writing');
}

async function runDemo(name) {
  stopSpeaking();
  stopListening();
  app.sessionId = null;
  app.demo = { cancelled: false };
  els.demoStop.hidden = false;
  try {
    for (const step of DEMOS[name]) {
      if (app.demo.cancelled) break;
      if (!step.action) {
        setState('listening');
        const shown = step.label || step.text;
        await writeHeard(shown);
        if (!app.demo.cancelled && !step.noise) await browserSpeak(shown, { who: 'child', pitch: 1.45 });
        await wait(300);
      }
      if (app.demo.cancelled) break;
      const out = await sendTurn(step);
      if (step.card) {
        const btn = els.cards.querySelector(`[data-value="${step.card}"]`);
        if (btn) btn.focus();
      }
      await speak(out);
      await wait(450);
    }
  } finally {
    app.demo = null;
    els.demoStop.hidden = true;
    setState('idle');
  }
}

// ---------------- wiring ----------------

els.mic.addEventListener('click', onMic);
els.repeat.addEventListener('click', async () => { stopListening(); const out = await sendTurn({ action: 'repeat' }); if (!app.demo) { await speak(out); setState('idle'); } });
els.slower.addEventListener('click', async () => { stopListening(); const out = await sendTurn({ action: 'slower' }); if (!app.demo) { await speak(out); setState('idle'); } });
els.keyboard.addEventListener('click', () => {
  const open = els.typebox.hidden;
  els.typebox.hidden = !open;
  els.keyboard.setAttribute('aria-pressed', String(open));
  if (open) els.typed.focus();
});
els.typebox.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = els.typed.value.trim();
  if (!text || app.demo) return;
  els.typed.value = '';
  stopSpeaking();
  if (!app.sessionId) await sendTurn({ action: 'start' });
  const out = await sendTurn({ text, confidence: 1 });
  showHeard(text);
  await speak(out);
  setState('idle');
});
els.lang.addEventListener('change', () => {
  app.lang = els.lang.value;
  try { localStorage.setItem('saathi.lang', app.lang); } catch { /* ignore */ }
  updateStatus();
});
els.demoOpen.addEventListener('click', () => els.demoSheet.showModal());
els.demoSheet.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => {
  els.demoSheet.close();
  runDemo(b.dataset.demo);
}));
els.demoStop.addEventListener('click', () => { if (app.demo) app.demo.cancelled = true; stopSpeaking(); });
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); onMic(); }
});

function updateStatus() {
  const bits = [];
  bits.push(app.status.ai === 'ready' ? 'AI tutor on' : 'AI key not set: offline lessons');
  if (app.lang !== 'hi' && app.status.ai !== 'ready') bits.push('offline lessons are in Hinglish');
  if (!Recognition) bits.push('voice needs Chrome');
  els.status.textContent = bits.join('. ');
}

fetch('/api/status').then((r) => r.json()).then((s) => { app.status = s; updateStatus(); }).catch(updateStatus);
if (!Recognition) openTypebox('Is browser mein bol kar poochna nahi chalta. Chrome mein kholo, ya yahan likho:');
setState('idle');
