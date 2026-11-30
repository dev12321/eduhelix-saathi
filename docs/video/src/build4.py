# Saathi walkthrough v2: logo opener, section titles, callouts on real footage, a how-it-works
# diagram, stat cards, end card. Voices and SFX are placed here; the music bed is mixed after render.
import json, subprocess, html
A = 'film4/assets'
def dur(p): return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'{A}/{p}']).decode())
f2 = lambda x: f'{x:.2f}'
els, tw, audios, voice_spans = [], [], [], []
t = 0.0
uid = [0]
def nid(p): uid[0] += 1; return f'{p}{uid[0]:02d}'
def audio(src, s, vol=1.0, track=6):
    d = dur(src); i = nid('a')
    els.append(f'<audio id="{i}" class="clip" src="assets/{src}" data-start="{f2(s)}" data-duration="{f2(d)}" data-volume="{vol}" data-track-index="{track}"></audio>')
    return d
def say(name, at=None, gap=0.3):
    global t
    s = t if at is None else at
    d = audio(f'audio/{name}.m4a', s, 1.0, 5)
    voice_spans.append((s, s + d)); t = s + d + gap
    return s, s + d
def sfx(name, s, vol=0.5): audio(f'sfx/{name}.mp3', s, vol, 7)
def shot(src, s, e, cam=None):
    """A still or a video of the real app. cam = (x%, y%, scale): slow push toward that point."""
    i = nid('v'); d = e - s
    if src.endswith('.mp4'):
        els.append(f'<video id="{i}" class="clip shot vid" src="assets/{src}" muted playsinline data-start="{f2(s)}" data-duration="{f2(d)}" data-track-index="1"></video>')
        tgt = f'#{i}'
    else:
        els.append(f'<div id="{i}" class="clip shot" data-start="{f2(s)}" data-duration="{f2(d)}" data-track-index="1"><img src="assets/{src}" alt=""></div>')
        tgt = f'#{i} img'
    x, y, sc = cam or (50, 45, 1.04)
    tw.append(f'gsap.set("{tgt}", {{transformOrigin: "{x}% {y}%"}}); tl.fromTo("{tgt}", {{scale: 1}}, {{scale: {sc}, duration: {f2(d)}, ease: "sine.inOut"}}, {f2(s)});')
    tw.append(f'tl.fromTo("#{i}", {{opacity: 0}}, {{opacity: 1, duration: 0.35, ease: "power1.out"}}, {f2(s)});')
def cap(text, s, e):
    i = nid('c')
    els.append(f'<div id="{i}" class="clip cap-host" data-start="{f2(s)}" data-duration="{f2(e - s)}" data-track-index="4"><p class="cap"><b>Saathi</b> {html.escape(text)}</p></div>')
    tw.append(f'tl.from("#{i} .cap", {{opacity: 0, y: 14, duration: 0.3, ease: "power2.out"}}, {f2(s)});')
def callout(label, s, e, box, side='right', pop=True):
    """A drawn highlight around a region of the footage plus a label, with a soft pop."""
    x, y, w, h = box; i = nid('k')
    lx, ly = (x + w + 28, y + 10) if side == 'right' else (x, y + h + 22) if side == 'below' else (x - 28, y + 10)
    anchor = 'left' if side in ('right', 'below') else 'right'
    pos = f'left:{lx}px' if anchor == 'left' else f'right:{1920 - lx}px'
    els.append(f'<div id="{i}" class="clip callout" data-start="{f2(s)}" data-duration="{f2(e - s)}" data-track-index="3" data-layout-allow-overlap>'
               f'<svg class="ring" width="1920" height="1080" viewBox="0 0 1920 1080"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="22" pathLength="100"/></svg>'
               f'<span class="label" style="{pos}; top:{ly}px">{html.escape(label)}</span></div>')
    tw.append(f'tl.fromTo("#{i} rect", {{strokeDashoffset: 100}}, {{strokeDashoffset: 0, duration: 0.6, ease: "power2.inOut"}}, {f2(s)});')
    tw.append(f'tl.from("#{i} .label", {{opacity: 0, x: {-24 if anchor == "left" else 24}, scale: .9, duration: 0.4, ease: "back.out(2)"}}, {f2(s + 0.35)});')
    if pop: sfx('pop', s + 0.35, 0.35)
def section(num, title, s, d=2.0):
    i = nid('s')
    els.append(f'<div id="{i}" class="clip section" data-start="{f2(s)}" data-duration="{f2(d)}" data-track-index="2"><div class="wipe"></div><div class="stxt"><span class="num">{num}</span><span class="title">{html.escape(title)}</span></div></div>')
    tw.append(f'tl.fromTo("#{i} .wipe", {{clipPath: "inset(0 100% 0 0)"}}, {{clipPath: "inset(0 0% 0 0)", duration: 0.35, ease: "power3.inOut"}}, {f2(s)});')
    tw.append(f'tl.from("#{i} .num", {{opacity: 0, y: 40, duration: 0.4, ease: "power3.out"}}, {f2(s + 0.2)});')
    tw.append(f'tl.from("#{i} .title", {{opacity: 0, x: -40, duration: 0.45, ease: "power3.out"}}, {f2(s + 0.3)});')
    tw.append(f'tl.to("#{i} .stxt", {{opacity: 0, x: 60, duration: 0.3, ease: "power2.in"}}, {f2(s + d - 0.32)});')
    sfx('swipe', s, 0.45)

MARK = open('logo/saathi-mark.svg').read().split('\n', 1)[1].rsplit('</svg>', 1)[0]
# ---------- 1. Logo opener (0 - 6.6 s) ----------
INTRO = 6.6
els.append(f'''<div id="intro" class="clip intro" data-start="0" data-duration="{INTRO}" data-track-index="2">
  <div class="rules"></div><div class="margin"></div>
  <div class="lockup"><svg id="mark" viewBox="0 0 240 240" width="300" height="300">{MARK}</svg>
    <div class="words"><div class="word">{"".join(f'<span class="ch">{c}</span>' for c in "Saathi")}<span class="dev">साथी</span></div>
    <div class="tagline">A patient older brother who listens.</div></div></div></div>''')
tw += [
 'gsap.set("#mark path:nth-of-type(1)", {transformOrigin: "50% 60%"});',
 'tl.fromTo(".intro .margin", {scaleY: 0}, {scaleY: 1, duration: 0.6, ease: "power2.out"}, 0);',
 'tl.fromTo(".intro .rules", {opacity: 0}, {opacity: 1, duration: 0.6}, 0);',
 'tl.from("#mark path:nth-of-type(1)", {scale: 0, rotation: -12, duration: 0.7, ease: "back.out(1.8)"}, 0.45);',
 'tl.from("#mark rect", {y: 40, opacity: 0, duration: 0.45, ease: "back.out(2)"}, 0.9);',
 'tl.fromTo("#mark path:nth-of-type(2), #mark path:nth-of-type(3)", {strokeDasharray: 200, strokeDashoffset: 200}, {strokeDashoffset: 0, duration: 0.5, ease: "power2.out"}, 1.15);',
 'tl.fromTo("#mark path:nth-of-type(4)", {opacity: 0, scale: .6, transformOrigin: "0% 50%"}, {opacity: 1, scale: 1, duration: 0.3, ease: "back.out(3)"}, 1.6);',
 'tl.fromTo("#mark path:nth-of-type(5)", {opacity: 0, scale: .6, transformOrigin: "0% 50%"}, {opacity: .7, scale: 1, duration: 0.3, ease: "back.out(3)"}, 1.8);',
 'tl.from(".intro .ch", {y: 60, opacity: 0, duration: 0.45, stagger: 0.06, ease: "back.out(2)"}, 2.0);',
 'tl.from(".intro .dev", {opacity: 0, x: -20, duration: 0.5, ease: "power2.out"}, 2.55);',
 'tl.from(".intro .tagline", {opacity: 0, y: 20, duration: 0.6, ease: "power2.out"}, 3.1);',
 'tl.to(".intro .lockup", {scale: 1.04, duration: 2.4, ease: "sine.inOut"}, 3.6);',
 f'tl.to(".intro .lockup", {{opacity: 0, scale: 1.25, duration: 0.45, ease: "power2.in"}}, {INTRO - 0.45});',
]
sfx('whoosh-logo', 0.25, 0.4); sfx('hit-logo', 0.75, 0.6); sfx('ticks-waves', 1.55, 0.45); sfx('swipe', INTRO - 0.4, 0.45)

# ---------- 2. Hook: kinetic type over narration ----------
t = INTRO + 0.2
a = say('n01')
els.append(f'<div id="hook" class="clip kinetic" data-start="{f2(INTRO)}" data-duration="{f2(a[1] + 0.3 - INTRO)}" data-track-index="2">'
           '<p class="k1">Riya.</p><p class="k2">Class 7, a small town in India.</p><p class="k3">Stuck on photosynthesis.</p><p class="k4">No one at home to ask.</p></div>')
for k, off in (('k1', 0.15), ('k2', 1.2), ('k3', 3.4), ('k4', 5.3)):
    tw.append(f'tl.from("#hook .{k}", {{opacity: 0, y: 50, duration: 0.5, ease: "power3.out"}}, {f2(a[0] + off)});')
b = say('n02'); shot('shots/wide-00-home.png', b[0] - 0.1, b[1] + 0.3, (50, 60, 1.08))
callout('Voice first · 9 Indian languages', b[0] + 1.2, b[1] + 0.3, (660, 700, 600, 260), 'right')

# ---------- 3. Ask out loud ----------
section('01', 'Ask out loud', t); t += 2.1
s = t; a = say('n03'); shot('shots/wide-02a-typing.png', s - 0.1, a[1] + 0.3, (25, 60, 1.06))
shot('shots/wide-02b-thinking.png', a[1] + 0.3, a[1] + 1.0); t = a[1] + 1.0
a = say('s02b'); cap('“Great question, Riya! Plants make their own food, glucose, in their leaves from sunlight, water and carbon dioxide.”', a[0], a[1])
b = say('n04')
shot('video/wide-sim-02.mp4', a[0], b[1] + 0.3, (78, 40, 1.12))
callout('Simulation from the library · instant', a[0] + 1.0, b[1] + 0.3, (1100, 130, 780, 545), 'below')
s = t; a = say('n05'); shot('shots/wide-04a-typing.png', s - 0.1, a[1] + 0.3, (20, 40, 1.08))
callout('A follow-up question, not an answer', s + 0.6, a[1] + 0.3, (88, 340, 470, 80), 'right')
a2 = say('s03b', at=a[1] + 0.4); cap('“Sunlight is energy, like the electricity a phone needs to charge.”', a2[0], a2[1])
shot('video/wide-sim-03.mp4', a[1] + 0.3, a2[1] + 0.3, (30, 35, 1.08))
callout('Answered first, then back to the lesson', a2[0] + 0.8, a2[1] + 0.3, (80, 90, 960, 330), 'below', pop=True)
a = say('s04', at=t); cap('“Exactly right, Riya! Without sunlight the leaf can’t catch energy, so making glucose stops.”', a[0], a[1])
shot('shots/wide-04a-typing.png', a[0] - 0.1, a[1] + 0.2, (20, 60, 1.05))
callout('Tap a card, or just say it', a[0] + 0.2, a[1] + 0.2, (92, 470, 480, 140), 'right')
a = say('s06'); shot('shots/wide-06c-reply.png', a[0] - 0.1, a[1] + 0.6, (30, 30, 1.05))
cap('“Recap: the plant makes glucose from sunlight, water and carbon dioxide, and gives out oxygen.”', a[0], a[1])
i = nid('star')
els.append(f'<div id="{i}" class="clip starburst" data-start="{f2(a[0] + 0.6)}" data-duration="{f2(a[1] - a[0] - 0.2)}" data-track-index="3"><div class="star">★</div><div class="stxt2">+1 star · topic done</div></div>')
tw.append(f'tl.from("#{i} .star", {{scale: 0, rotation: -90, duration: 0.6, ease: "back.out(2.5)"}}, {f2(a[0] + 0.6)});')
tw.append(f'tl.from("#{i} .stxt2", {{opacity: 0, y: 20, duration: 0.4, ease: "power2.out"}}, {f2(a[0] + 0.9)});')
sfx('star', a[0] + 0.6, 0.5); t += 0.3

# ---------- 4. Draw once, reuse ----------
section('02', 'Draw once, reuse forever', t); t += 2.1
s = t; a = say('m19'); shot('shots/ta4-02a-typing.png', s - 0.1, a[1] + 0.3, (45, 30, 1.05))
callout('Natural Tamil, translated by Sarvam', s + 1.2, a[1] + 0.3, (496, 96, 880, 378), 'below')
b = say('sta4'); shot('shots/ta4-02c-reply.png', b[0] - 0.1, b[1] + 0.3, (40, 30, 1.05))
cap('“Good question, Kavin! Plants make the food they need using sunlight, water and a gas from the air.” (Tamil)', b[0], b[1])
callout('ஒளிச்சேர்க்கை · the school-book term', b[0] + 0.4, b[0] + 5.2, (92, 38, 540, 70), 'right')
callout('A new simulation is being drawn', b[0] + 5.2, b[1] + 0.3, (1100, 30, 780, 400), 'below')
s = t; a = say('m09')
shot('shots/magnet-02a-typing.png', s - 0.1, s + 3.2, (25, 50, 1.05))
shot('video/magnet-sim-02.mp4', s + 3.2, a[1] + 0.3, (78, 35, 1.1))
callout('Saved once · served to every child', s + 3.6, a[1] + 0.3, (1100, 130, 780, 545), 'below')

# ---------- 5. How it works (diagram) ----------
section('03', 'How it works', t); t += 2.1
a = say('m15'); b = (a[1] - 5.2, a[1])  # hosting row lands during the last seconds of m15
D = 'dg'
els.append(f'''<div id="{D}" class="clip diagram" data-start="{f2(a[0] - 0.2)}" data-duration="{f2(b[1] + 1.6 - a[0] + 0.2)}" data-track-index="2">
  <svg class="wires" width="1920" height="1080" viewBox="0 0 1920 1080">
    <path id="w1" d="M420 330 H560" pathLength="100"/><path id="w2" d="M940 330 H1080" pathLength="100"/>
    <path id="w3" d="M1460 330 C1520 330 1520 230 1560 230" pathLength="100"/><path id="w4" d="M1460 330 C1520 330 1520 450 1560 450" pathLength="100"/>
    <path id="w5" d="M560 800 H680" pathLength="100"/><path id="w6" d="M1060 800 H1180" pathLength="100"/>
  </svg>
  <div class="node n1" style="left:100px;top:250px">🎙️<b>Child's voice</b><span>any of 9 languages</span></div>
  <div class="node n2" style="left:560px;top:250px">💬<b>Live AI turn</b><span>remembers the conversation</span></div>
  <div class="node n3" style="left:1080px;top:250px">🔎<b>Library search</b><span>by meaning, on-device model</span></div>
  <div class="node n4 small good" style="left:1560px;top:160px">⚡<b>Found</b><span>shows instantly</span></div>
  <div class="node n5 small" style="left:1560px;top:395px">✏️<b>New</b><span>drawn once, saved</span></div>
  <p class="row2">Hosting</p>
  <div class="node n6 cf" style="left:180px;top:720px">☁️<b>Cloudflare Worker</b><span>in front</span></div>
  <div class="node n7 cf" style="left:680px;top:720px">📦<b>Container</b><span>the Saathi app</span></div>
  <div class="node n8 cf" style="left:1180px;top:720px">🗄️<b>R2 storage</b><span>its data</span></div>
</div>''')
seq = [('.n1', 0.2), ('#w1', 1.4), ('.n2', 1.8), ('#w2', 4.6), ('.n3', 5.0), ('#w3', 9.0), ('.n4', 9.4), ('#w4', 11.3), ('.n5', 11.7)]
for sel, off in seq:
    if sel.startswith('#w'): tw.append(f'tl.fromTo("#{D} {sel}", {{strokeDashoffset: 100}}, {{strokeDashoffset: 0, duration: 0.5, ease: "power2.inOut"}}, {f2(a[0] + off)});')
    else: tw.append(f'tl.from("#{D} {sel}", {{opacity: 0, y: 30, scale: .92, duration: 0.45, ease: "back.out(1.8)"}}, {f2(a[0] + off)});'); sfx('pop', a[0] + off, 0.25)
tw.append(f'tl.from("#{D} .row2", {{opacity: 0, x: -30, duration: 0.4}}, {f2(b[0])});')
for sel, off in [('.n6', 0.3), ('#w5', 1.2), ('.n7', 1.5), ('#w6', 2.7), ('.n8', 3.0)]:
    if sel.startswith('#w'): tw.append(f'tl.fromTo("#{D} {sel}", {{strokeDashoffset: 100}}, {{strokeDashoffset: 0, duration: 0.5, ease: "power2.inOut"}}, {f2(b[0] + off)});')
    else: tw.append(f'tl.from("#{D} {sel}", {{opacity: 0, y: 30, scale: .92, duration: 0.45, ease: "back.out(1.8)"}}, {f2(b[0] + off)});'); sfx('pop', b[0] + off, 0.25)
tw.append(f'tl.fromTo("#{D}", {{scale: 1}}, {{scale: 1.03, duration: {f2(b[1] - a[0] + 1.8)}, ease: "none"}}, {f2(a[0] - 0.2)});')
t = b[1] + 1.6

# ---------- 6. Parents and teachers ----------
section('04', 'For parents and teachers', t); t += 2.1
s = t; a = say('n10'); shot('shots/web-parent-1.png', s - 0.1, a[1] + 0.3, (30, 40, 1.06))
s = t; a = say('n11')
shot('shots/web-lib-2-search.png', s - 0.1, s + 5.0, (30, 25, 1.06))
callout('Search by meaning', s + 0.6, s + 5.0, (25, 300, 760, 60), 'below')
shot('shots/web-lib-4-improve.png', s + 5.0, a[1] + 0.4, (55, 40, 1.02))
callout('Pick who redraws it, and how carefully', s + 6.0, a[1] + 0.4, (612, 218, 1092, 424), 'below')

# ---------- 7. Stat cards ----------
a = say('m17b', at=t + 0.2)
els.append(f'''<div id="stats" class="clip stats" data-hold="true" data-start="{f2(a[0] - 0.4)}" data-duration="{f2(a[1] + 0.7 - a[0] + 0.4)}" data-track-index="2">
  <div class="card s1"><b><span class="num" data-to="9">9</span></b><span>Indian languages</span></div>
  <div class="card s2"><b>~<span class="num" data-to="5">5</span> paise</b><span>of AI per turn</span></div>
  <div class="card s4"><b>0 keys</b><span>needed to run it</span></div></div>''')
for k, off in (('s1', 0.0), ('s2', 1.7), ('s4', 4.6)):
    tw.append(f'tl.from("#stats .{k}", {{opacity: 0, y: 60, scale: .9, duration: 0.5, ease: "back.out(1.7)"}}, {f2(a[0] + off)});')
    sfx('pop', a[0] + off, 0.3)
    pass
    tw.append(f'(() => {{ const el = document.querySelector("#stats .{k} .num"); if (!el) return; const o = {{v: 0}}; const to = +el.dataset.to; tl.to(o, {{v: to, duration: 0.9, ease: "power2.out", onUpdate: () => {{ el.textContent = Math.round(o.v); }}}}, {f2(a[0] + off)}); }})();')

tw.append(f'tl.fromTo("#stats", {{scale: 1}}, {{scale: 1.04, duration: {f2(a[1] + 0.7 - a[0] + 0.4)}, ease: "none"}}, {f2(a[0] - 0.4)});')
# ---------- 8. What's next ----------
t0 = a[1] + 0.6
a = say('m18', at=t0 + 0.5)
t = t0  # say() advanced the clock; the scene starts before its line
NX = 'next'
els.append(f'''<div id="{NX}" class="clip nextup" data-start="{f2(t - 0.05)}" data-duration="{f2(a[1] + 0.9 - t + 0.05)}" data-track-index="2">
  <h2>What's next</h2>
  <div class="ncards">
   <div class="ncard c1"><i>📶</i><b>Works offline</b><span>On-device speech for villages with weak internet</span></div>
   <div class="ncard c2"><i>🧑‍🏫</i><b>Class view</b><span>Weak topics and unanswered doubts across a class</span></div>
   <div class="ncard c3"><i>📚</i><b>NCERT aligned</b><span>Lessons chapter by chapter</span></div>
   <div class="ncard c4"><i>🏫</i><b>NGO pilot</b><span>About 500 students in one Hindi-belt district</span></div>
  </div></div>''')
tw.append(f'tl.from("#{NX} h2", {{opacity: 0, y: -30, duration: 0.5, ease: "power3.out"}}, {f2(t + 0.1)});')
for k, off in (('c1', 1.4), ('c2', 3.4), ('c3', 5.3), ('c4', 9.7)):
    tw.append(f'tl.from("#{NX} .{k}", {{opacity: 0, y: 60, scale: .9, duration: 0.5, ease: "back.out(1.7)"}}, {f2(a[0] + off)});')
    tw.append(f'tl.from("#{NX} .{k} i", {{rotation: -25, scale: .4, duration: 0.6, ease: "back.out(3)"}}, {f2(a[0] + off + 0.1)});')
    sfx('pop', a[0] + off, 0.3)
tw.append(f'tl.fromTo("#{NX} .ncards", {{scale: 1}}, {{scale: 1.03, duration: {f2(a[1] + 0.9 - t)}, ease: "none"}}, {f2(t)});')
sfx('swipe', t - 0.1, 0.4)
# ---------- 9. End card ----------
t0 = a[1] + 0.6
a = say('n14', at=t0 + 0.5)
t = t0
END = a[1] + 3.2
els.append(f'''<div id="end" class="clip endcard" data-start="{f2(t)}" data-duration="{f2(END - t)}" data-track-index="3">
  <div class="rules"></div><div class="margin"></div>
  <div class="lockup"><svg viewBox="0 0 240 240" width="220" height="220">{MARK}</svg>
    <div class="words"><div class="word">Saathi<span class="dev">साथी</span></div>
    <div class="tagline">Every child gets a patient older brother who listens.</div>
    <div class="links">saathi.devbhushan.in &nbsp;·&nbsp; github.com/dev12321/eduhelix-saathi<br><span>docker compose up · works with no keys · bring your own key</span></div></div></div></div>''')
tw.append(f'tl.from("#end .lockup > *", {{opacity: 0, y: 30, duration: 0.6, stagger: 0.2, ease: "power3.out"}}, {f2(t + 0.1)});')
tw.append(f'tl.from("#end .words > *", {{opacity: 0, y: 20, duration: 0.5, stagger: 0.35, ease: "power2.out"}}, {f2(t + 0.4)});')
tw.append(f'tl.fromTo("#end .lockup", {{scale: 1}}, {{scale: 1.04, duration: {f2(END - t)}, ease: "none"}}, {f2(t)});')
sfx('swipe', t - 0.1, 0.4); sfx('hit-logo', t + 0.3, 0.5)

TOTAL = round(END, 2)
page = open('film4-template.html').read().replace('%TOTAL%', str(TOTAL)).replace('%ELEMENTS%', '\n      '.join(els)).replace('%TWEENS%', '\n      '.join(tw))
open('film4/index.html', 'w').write(page)
json.dump({'total': TOTAL, 'voice': voice_spans}, open('timeline4.json', 'w'), indent=1)
print('total', TOTAL)
