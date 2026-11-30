# Builds film/index.html: a timeline of real Saathi screens, narration and Saathi's own voice.
import json, subprocess, html
A = 'film/assets'
def dur(p): return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'{A}/{p}']).decode())
GAP = 0.3
clips, audios, caps, chips, cards = [], [], [], [], []
t = 0.0
def say(name, at=None, gap=GAP):
    """Place a voice clip; returns its (start, end)."""
    global t
    s = t if at is None else at
    d = dur(f'audio/{name}.m4a')
    audios.append((name, s, d))
    t = s + d + gap
    return s, s + d
def shot(img, s, e, kind='img'): clips.append((kind, img, s, e - s))
def cap(text, s, e): caps.append((text, s, e - s))
def chip(text, s, e): chips.append((text, s, e - s))

# 1. Hook (title card, then the home screen)
t = 0.6
a = say('n01'); cards.append(('hook', 0, a[1] + 0.2))  # on screen from frame 0
b = say('n02'); shot('shots/wide-00-home.png', b[0] - 0.1, b[1] + 0.3)
chip('saathi.devbhushan.in  ·  9 languages', b[0] + 0.3, b[1] + 0.3)
# 2. Live demo
s = t; a = say('n03'); shot('shots/wide-02a-typing.png', s - 0.2, a[1] + 0.2); chip('She asks out loud (typed here for the demo)', s, a[1])
shot('shots/wide-02b-thinking.png', a[1] + 0.2, a[1] + 1.0); t = a[1] + 1.0
a = say('s02'); cap('“Great question, Riya! Plants make their own food, glucose, in their leaves from sunlight, water and carbon dioxide. They also give out oxygen.”', a[0], a[1])
b = say('n04'); shot('video/wide-sim-02.mp4', a[0], b[1] + 0.2, 'video'); chip('Live simulation, reused from the library', b[0], b[1])
s = t; a = say('n05'); shot('shots/wide-03a-typing.png', s - 0.1, a[1] + 0.2); chip('A follow-up question mid-lesson', s, a[1])
a2 = say('s03', at=a[1] + 0.5); cap('“Sunlight is energy, like the electricity a phone needs to charge. The leaf catches it and joins water and carbon dioxide into glucose.”', a2[0], a2[1])
b = say('n06'); shot('video/wide-sim-03.mp4', a[1] + 0.2, b[1] + 0.2, 'video')
s = t; a = say('n07'); chip('Answer cards, or just say it', s, a[1])
a = say('s04'); shot('shots/wide-04a-typing.png', s - 0.1, a[1] + 0.2); cap('“Exactly right, Riya! Without sunlight the leaf can’t catch energy, so making glucose stops.”', a[0], a[1])
a = say('s06'); shot('shots/wide-06c-reply.png', a[0] - 0.1, a[1] + 0.4); cap('“Recap: the plant makes glucose from sunlight, water and carbon dioxide, and gives out oxygen.”', a[0], a[1])
chip('Topic done: +1 star', a[0], a[1]); t += 0.2
# 3. Another language, and the simulation library
a = say('sta'); cap('“Photosynthesis is how plants make their own food using sunlight…” (Tamil)', a[0], a[1])
b = say('n08'); shot('shots/ta-02c-reply.png', a[0] - 0.1, b[1] + 0.2); chip('Tamil: a new simulation is being drawn', b[0], b[1])
s = t; a = say('n09')
shot('shots/magnet-02a-typing.png', s - 0.1, s + 3.8); chip('Next child asks about magnets…', s, s + 3.6)
shot('video/magnet-sim-02.mp4', s + 3.8, s + 9.6, 'video'); chip('…and gets the saved simulation instantly', s + 3.9, s + 9.5)
shot('shots/web-lib-2-search.png', s + 9.6, a[1] + 0.2); chip('Matched by meaning, not keywords', s + 9.7, a[1])
# 4. Teachers and parents
s = t; a = say('n10'); shot('shots/web-parent-1.png', s - 0.1, a[1] + 0.2); chip('For parents and teachers', s, a[1])
s = t; a = say('n11'); shot('shots/web-lib-3-magnet.png', s - 0.1, s + 5.0); shot('shots/web-lib-4-improve.png', s + 5.0, a[1] + 0.2)
chip('Simulation library: search, preview, improve', s, s + 4.9); chip('Choices in plain words', s + 5.1, a[1])
s = t; a = say('n12'); shot('shots/web-lib-5-versions-delete.png', s - 0.1, a[1] + 0.2); chip('Versions · PIN-protected changes', s, a[1])
# 5. Close
s = t + 0.1; a = say('n13', at=s); cards.append(('tech', s - 0.2, a[1] + 0.2))
a = say('n14'); cards.append(('end', a[0] - 0.2, a[1] + 2.6))
TOTAL = round(a[1] + 2.6, 2)

def fmt(x): return f'{x:.2f}'
els, tweens = [], []
for i, (kind, src, s, d) in enumerate(clips):
    cid = f'v{i:02d}'
    inner = f'<img src="assets/{src}" alt="">' if kind == 'img' else f'<video src="assets/{src}" muted playsinline></video>'
    if kind == 'video':
        els.append(f'<video id="{cid}" class="clip shot" src="assets/{src}" muted playsinline data-start="{fmt(s)}" data-duration="{fmt(d)}" data-track-index="1"></video>')
    else:
        els.append(f'<div id="{cid}" class="clip shot" data-start="{fmt(s)}" data-duration="{fmt(d)}" data-track-index="1"><img src="assets/{src}" alt=""></div>')
        tweens.append(f'tl.fromTo("#{cid} img", {{scale: 1}}, {{scale: 1.035, duration: {fmt(d)}, ease: "none"}}, {fmt(s)});')
for i, (kind, s, e) in enumerate(cards):
    cid = f'card-{kind}'
    if kind == 'hook':
        body = '<div class="inner"><p class="eyebrow">Saathi · साथी</p><h1>Riya, Class 7.</h1><p class="sub">A doubt about photosynthesis.<br>No one at home to ask.</p></div>'
    elif kind == 'tech':
        body = ('<div class="inner"><h2>Runs anywhere. Works with no keys.</h2><pre>docker compose up</pre>'
                '<ul class="pills"><li>Offline tutor + browser voice</li><li>Bring your own key</li><li>Claude · OpenAI · Gemini</li><li>ElevenLabs · Sarvam speech</li><li>9 Indian languages</li></ul></div>')
    else:
        body = ('<div class="inner"><p class="eyebrow">Saathi · साथी</p><h1 class="tag">Every child gets a patient older brother who listens.</h1>'
                '<p class="links">saathi.devbhushan.in<br>github.com/dev12321/eduhelix-saathi</p></div>')
    hold = ' data-hold="true"' if kind == 'end' else ''
    els.append(f'<div id="{cid}" class="clip card" data-start="{fmt(s)}" data-duration="{fmt(e - s)}" data-track-index="2"{hold}>{body}</div>')
    tweens.append(f'tl.fromTo("#{cid} .inner", {{scale: 1}}, {{scale: 1.04, duration: {fmt(e - s)}, ease: "none"}}, {fmt(s)});')
    if kind == 'hook':  # title already on screen at 0 s; the second line lands with "stuck on photosynthesis"
        tweens.append(f'tl.from("#{cid} .sub", {{opacity: 0, y: 24, duration: 0.6, ease: "power3.out"}}, {fmt(s + 3.6)});')
    elif kind == 'tech':  # each pill lands as the narration reaches it
        tweens.append(f'tl.from("#{cid} h2, #{cid} pre", {{opacity: 0, y: 24, duration: 0.5, stagger: 0.4, ease: "power3.out"}}, {fmt(s + 0.1)});')
        tweens.append(f'tl.from("#{cid} .pills li", {{opacity: 0, y: 18, duration: 0.4, stagger: 1.6, ease: "power2.out"}}, {fmt(s + 2.2)});')
    else:
        tweens.append(f'tl.from("#{cid} .inner > *", {{opacity: 0, y: 24, duration: 0.5, stagger: 0.25, ease: "power3.out"}}, {fmt(s + 0.1)});')
for i, (text, s, d) in enumerate(chips):
    cid = f'chip{i:02d}'
    els.append(f'<div id="{cid}" class="clip chip-host" data-start="{fmt(s)}" data-duration="{fmt(d)}" data-track-index="3"><span class="chip">{html.escape(text)}</span></div>')
    tweens.append(f'tl.from("#{cid} .chip", {{opacity: 0, x: -20, duration: 0.35, ease: "power2.out"}}, {fmt(s)});')
for i, (text, s, d) in enumerate(caps):
    cid = f'cap{i:02d}'
    els.append(f'<div id="{cid}" class="clip cap-host" data-start="{fmt(s)}" data-duration="{fmt(d)}" data-track-index="4"><p class="cap">{html.escape(text)}</p></div>')
    tweens.append(f'tl.from("#{cid} .cap", {{opacity: 0, y: 12, duration: 0.3, ease: "power2.out"}}, {fmt(s)});')
for name, s, d in audios:
    els.append(f'<audio id="a-{name}" class="clip" src="assets/audio/{name}.m4a" data-start="{fmt(s)}" data-duration="{fmt(d)}" data-track-index="5"></audio>')

page = open('film-template.html').read().replace('%TOTAL%', str(TOTAL)).replace('%ELEMENTS%', '\n      '.join(els)).replace('%TWEENS%', '\n      '.join(tweens))
open('film/index.html', 'w').write(page)
json.dump({'total': TOTAL, 'audio': audios, 'chips': chips}, open('timeline.json', 'w'), indent=1, ensure_ascii=False)
print('total', TOTAL)
