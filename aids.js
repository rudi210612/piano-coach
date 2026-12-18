/* Piano Coach picture guides: original animated drawings (SVG + CSS). */
window.AIDS = (() => {
  const SK = '#f1c8a8', SKD = '#c98f6c', INK = '#1b1a19', RED = '#b3262e', OK = '#1f7a4a', BLUE = '#2457c5';
  const css = `<style>
  .aid{width:100%;height:auto;display:block;background:#fff;border-radius:16px}
  .ab{animation:abA 6s infinite}.ag{animation:agA 6s infinite}
  @keyframes abA{0%,42%{opacity:1}50%,92%{opacity:0}100%{opacity:1}}
  @keyframes agA{0%,42%{opacity:0}50%,92%{opacity:1}100%{opacity:0}}
  .pulse{animation:pu 2s infinite;transform-box:fill-box;transform-origin:center}
  @keyframes pu{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(1.18);opacity:1}}
  .seq{opacity:.35;animation:sq 5s infinite}
  @keyframes sq{0%,4%{opacity:.35}8%,22%{opacity:1}30%,100%{opacity:.35}}
  .glide{animation:gl 5s infinite ease-in-out}
  .dash{stroke-dasharray:6 6;animation:da 1.5s linear infinite}@keyframes da{to{stroke-dashoffset:-24}}
  @media(prefers-reduced-motion:reduce){.ab,.ag,.pulse,.seq,.glide,.dash{animation:none}.ag{opacity:0}.seq{opacity:1}}
  </style>`;
  const wrap = (vb, body, alt) => `<figure style="margin:10px 0">${css}<svg class="aid" viewBox="${vb}" role="img" aria-label="${alt}">${body}</svg><figcaption class="small muted" style="margin-top:4px">${alt}</figcaption></figure>`;

  /* simple keyboard strip; marks: {index: colour}, labels: {index: text} for white keys */
  function keys(x, y, n, ww, h, marks = {}, labels = {}, blackMarks = {}) {
    let s = '';
    for (let i = 0; i < n; i++) s += `<rect x="${x+i*ww}" y="${y}" width="${ww}" height="${h}" rx="2" fill="${marks[i]||'#fff'}" stroke="#8b8380"/>` + (labels[i] ? `<text x="${x+i*ww+ww/2}" y="${y+h-7}" font-size="${Math.min(13, ww*0.5)}" text-anchor="middle" font-weight="700" fill="${marks[i]?'#fff':INK}">${labels[i]}</text>` : '');
    for (let i = 0; i < n - 1; i++) { const k = i % 7; if (k === 2 || k === 6) continue; s += `<rect x="${x+(i+1)*ww-ww*0.3}" y="${y}" width="${ww*0.6}" height="${h*0.6}" rx="1.5" fill="${blackMarks[i]||INK}"/>`; }
    return s;
  }

  /* 1. Posture: side view, slouched vs tall */
  function posture() {
    const piano = `<rect x="250" y="120" width="120" height="14" fill="${INK}"/><rect x="250" y="134" width="14" height="96" fill="${INK}"/><rect x="236" y="112" width="40" height="10" fill="#fff" stroke="#8b8380"/><rect x="236" y="104" width="40" height="8" fill="${INK}" opacity=".85"/>
      <rect x="70" y="160" width="90" height="12" rx="3" fill="#8a5a3c"/><rect x="78" y="172" width="8" height="58" fill="#8a5a3c"/><rect x="144" y="172" width="8" height="58" fill="#8a5a3c"/><line x1="20" y1="230" x2="380" y2="230" stroke="#cfc8c2" stroke-width="2"/>`;
    const person = (lean, good) => {
      const hx = good ? 120 : 150, hy = good ? 50 : 72, sx = good ? 118 : 138, sy = good ? 86 : 100;
      return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M108 160 Q${good?112:128} 125 ${sx} ${sy}" stroke="${good?'#3d6fb8':'#7a7a7a'}" stroke-width="26"/>
        <circle cx="${hx}" cy="${hy}" r="20" fill="${SK}" stroke="${SKD}" stroke-width="2"/>
        <path d="M${sx} ${sy+6} L${good?150:162} ${good?124:132} L238 ${good?116:128}" stroke="${SK}" stroke-width="11"/>
        <path d="M112 162 L190 162 L196 222 L214 226" stroke="#2f3a4a" stroke-width="15"/>
        <circle cx="240" cy="${good?116:128}" r="6" fill="${SK}" stroke="none"/>
      </g>`;
    };
    const goodNotes = `<line x1="150" y1="116" x2="250" y2="116" stroke="${OK}" stroke-width="2" class="dash"/><text x="300" y="92" font-size="13" fill="${OK}" font-weight="700" text-anchor="middle">forearms level</text><text x="300" y="106" font-size="13" fill="${OK}" font-weight="700" text-anchor="middle">with the keys</text>
      <line x1="100" y1="30" x2="100" y2="160" stroke="${OK}" stroke-width="2" class="dash"/><text x="30" y="60" font-size="13" fill="${OK}" font-weight="700">tall</text><text x="30" y="75" font-size="13" fill="${OK}" font-weight="700">back</text>
      <text x="200" y="250" font-size="13" fill="${OK}" font-weight="700" text-anchor="middle">feet flat on the floor</text>
      <text x="200" y="22" font-size="17" fill="${OK}" font-weight="800" text-anchor="middle">✓ Sit tall and relaxed</text>`;
    const badNotes = `<text x="200" y="22" font-size="17" fill="${RED}" font-weight="800" text-anchor="middle">✗ Slumped, wrists dropping</text><text x="200" y="250" font-size="13" fill="${RED}" font-weight="700" text-anchor="middle">too close and hunched</text>`;
    return wrap('0 0 400 260', `${piano}<g class="ag">${person(0,false)}${badNotes}</g><g class="ab">${person(0,true)}${goodNotes}</g>`, 'Posture: sit on the front half of the seat, back tall, shoulders loose, forearms level with the keys, feet flat.');
  }

  /* 2. Finger numbers: both hands from above, numbers light up 1 to 5 */
  function fingers() {
    const hand = (cx, mirror) => {
      const tips = [[-62,-10,30],[-34,-78,40],[-4,-92,44],[26,-84,42],[52,-62,34]]; // thumb..little
      let g = `<g transform="translate(${cx} 170) scale(${mirror?-1:1} 1)">`;
      g += `<path d="M-50 -20 Q-56 40 -20 60 L30 60 Q62 40 62 -18 Q30 -38 -50 -20Z" fill="${SK}" stroke="${SKD}" stroke-width="2"/>`;
      tips.forEach(([x,y,l],i) => { const bx = x*0.45, by = -26; g += `<line x1="${bx+ (i===0?-10:0)}" y1="${by + (i===0?16:0)}" x2="${x}" y2="${y}" stroke="${SK}" stroke-width="${i===0?22:20}" stroke-linecap="round"/><line x1="${bx+ (i===0?-10:0)}" y1="${by + (i===0?16:0)}" x2="${x}" y2="${y}" stroke="${SKD}" stroke-width="1" stroke-linecap="round" opacity=".0"/>`; });
      tips.forEach(([x,y],i) => { g += `<g class="seq" style="animation-delay:${i}s"><circle cx="${x}" cy="${y-2}" r="13" fill="${RED}"/><text x="${x}" y="${y+3}" font-size="15" text-anchor="middle" fill="#fff" font-weight="800" transform="scale(${mirror?-1:1} 1)" transform-origin="${x} ${y}">${i+1}</text></g>`; });
      return g + '</g>';
    };
    return wrap('0 0 400 250', `<text x="100" y="242" font-size="14" text-anchor="middle" font-weight="700">Left hand</text><text x="300" y="242" font-size="14" text-anchor="middle" font-weight="700">Right hand</text>${hand(100,true)}${hand(300,false)}`, 'Finger numbers: thumbs are 1, little fingers are 5, on both hands. Watch the numbers light up and wiggle each finger as you say it.');
  }

  /* 3. Hand shape: flat vs curved "holding a ball" */
  function handShape() {
    const keysRow = `<rect x="30" y="170" width="340" height="40" fill="#fff" stroke="#8b8380"/><line x1="30" y1="170" x2="370" y2="170" stroke="#8b8380"/>`;
    const curved = `<g><circle cx="190" cy="140" r="30" fill="#ffe3a3" stroke="#e0a200" stroke-width="2" class="pulse"/><text x="190" y="145" font-size="12" text-anchor="middle" fill="#8a6100">ball</text>
      <path d="M90 92 Q170 70 220 86 Q260 98 262 130 Q264 160 258 170" fill="none" stroke="${SK}" stroke-width="30" stroke-linecap="round"/>
      <path d="M90 92 Q170 70 220 86 Q260 98 262 130 Q264 160 258 170" fill="none" stroke="${SKD}" stroke-width="2" stroke-dasharray="1 0" opacity=".4"/>
      <circle cx="258" cy="170" r="5" fill="${OK}"/><text x="300" y="160" font-size="13" fill="${OK}" font-weight="700">fingertip</text>
      <line x1="40" y1="92" x2="150" y2="80" stroke="${OK}" stroke-width="2" class="dash"/><text x="40" y="70" font-size="13" fill="${OK}" font-weight="700">level wrist</text>
      <text x="200" y="24" font-size="17" fill="${OK}" font-weight="800" text-anchor="middle">✓ Round, as if holding a small ball</text></g>`;
    const flat = `<g><path d="M90 150 Q170 150 230 156 Q270 160 300 166" fill="none" stroke="${SK}" stroke-width="28" stroke-linecap="round"/><text x="200" y="24" font-size="17" fill="${RED}" font-weight="800" text-anchor="middle">✗ Flat fingers, wrist sagging</text></g>`;
    return wrap('0 0 400 230', `${keysRow}<g class="ag">${flat}</g><g class="ab">${curved}</g>`, 'Hand shape: curve your fingers as if a small ball sits under your palm. Play on the fingertips with a level wrist.');
  }

  /* 4. Find C and middle C: groups of two black keys pulse, C lights up */
  function findC() {
    const ww = 26, x0 = 18, n = 14; let body = keys(x0, 60, n, ww, 130, { 7: RED, 0: '#f3b9bd' }, { 0: 'C', 7: 'C' });
    [0, 7].forEach(o => body += `<rect class="pulse" x="${x0+(o+1)*ww-ww*0.3-2}" y="56" width="${ww*1.6+4}" height="${130*0.6+8}" rx="4" fill="none" stroke="${BLUE}" stroke-width="3"/>`);
    body += `<text x="${x0+7.5*ww}" y="40" font-size="14" text-anchor="middle" fill="${RED}" font-weight="800">middle C</text><path d="M${x0+7.5*ww} 44 v10" stroke="${RED}" stroke-width="2"/>`;
    body += `<text x="200" y="210" font-size="12" text-anchor="middle" fill="${BLUE}" font-weight="700">Find TWO black keys together.</text><text x="200" y="224" font-size="12" text-anchor="middle" fill="${BLUE}" font-weight="700">C is the white key just to their left.</text>`;
    return wrap('0 0 400 232', body, 'Finding C: look for the groups of two black keys. The white key just left of each group is C. Middle C is the one nearest the middle of your piano, usually under the brand name.');
  }

  /* 5. Hand position on 5 keys with finger numbers (C or G position) */
  function position(name, startIdx, hand) {
    const ww = 26, x0 = 18, n = 14, marks = {}, labels = {};
    const L = ['C','D','E','F','G','A','B'];
    for (let i = 0; i < n; i++) labels[i] = L[i % 7];
    for (let f = 0; f < 5; f++) marks[startIdx + f] = '#f3b9bd';
    let body = keys(x0, 70, n, ww, 120, marks, labels);
    for (let f = 0; f < 5; f++) {
      const idx = startIdx + f, fn = hand === 'L' ? 5 - f : f + 1;
      body += `<g class="seq" style="animation-delay:${f*0.9}s"><circle cx="${x0+idx*ww+ww/2}" cy="${70+82}" r="11" fill="${RED}"/><text x="${x0+idx*ww+ww/2}" y="${70+87}" font-size="13" text-anchor="middle" fill="#fff" font-weight="800">${fn}</text></g>`;
    }
    body += `<text x="200" y="40" font-size="16" text-anchor="middle" font-weight="800">${hand === 'L' ? 'Left' : 'Right'} hand, ${name} position</text>`;
    body += `<text x="200" y="212" font-size="13" text-anchor="middle" fill="#6b6460">One finger per key. ${hand === 'L' ? 'Little finger (5)' : 'Thumb (1)'} starts on ${L[startIdx%7]}.</text>`;
    return wrap('0 0 400 220', body, `${name} position: rest one finger on each of the five keys. Numbers show which finger plays each key, lighting up in playing order.`);
  }

  /* 6. Thumb under / finger over in C major scale */
  function thumbUnder(hand) {
    const ww = 26, x0 = 70, labels = { 0:'C',1:'D',2:'E',3:'F',4:'G',5:'A',6:'B',7:'C' };
    const fing = hand === 'L' ? [5,4,3,2,1,3,2,1] : [1,2,3,1,2,3,4,5];
    let body = keys(x0, 80, 8, ww, 110, { [hand === 'L' ? 5 : 3]: '#cfe3d6' }, labels);
    fing.forEach((f, i) => body += `<text x="${x0+i*ww+ww/2}" y="70" font-size="14" text-anchor="middle" font-weight="800" fill="${(hand==='L'?i===5:i===3)?OK:BLUE}">${f}</text>`);
    const from = hand === 'L' ? 4 : 2, to = hand === 'L' ? 5 : 3;
    const fx = x0 + from*ww + ww/2, tx = x0 + to*ww + ww/2;
    body += `<style>@keyframes gl${hand}{0%,25%{transform:translate(0,0)}55%,80%{transform:translate(${tx-fx}px,0)}100%{transform:translate(0,0)}}</style>`;
    body += `<g style="animation:gl${hand} 4s infinite ease-in-out"><circle cx="${fx}" cy="160" r="12" fill="${OK}"/><text x="${fx}" y="165" font-size="13" text-anchor="middle" fill="#fff" font-weight="800">${hand==='L'?'3':'1'}</text></g>`;
    body += `<path d="M${fx} 200 Q${(fx+tx)/2} 222 ${tx} 200" fill="none" stroke="${OK}" stroke-width="2.5" class="dash"/>`;
    body += `<text x="200" y="30" font-size="16" text-anchor="middle" font-weight="800">${hand==='L' ? 'Left hand: finger 3 crosses OVER to A' : 'Right hand: thumb tucks UNDER to F'}</text>`;
    return wrap('0 0 400 230', body, hand === 'L' ? 'Finger over: going up, the left hand plays C D E F G with 5 4 3 2 1, then finger 3 crosses over the thumb onto A.' : 'Thumb under: after playing C D E with 1 2 3, slide the thumb under your hand to play F. Keep the wrist level and smooth.');
  }

  const all = {
    posture, fingers, handShape, findC,
    cRH: () => position('C', 7, 'R'), cLH: () => position('C', 0, 'L'),
    gRH: () => position('G', 4, 'R'),
    gLH: () => position('G', 4, 'L'),
    thumbRH: () => thumbUnder('R'), thumbLH: () => thumbUnder('L')
  };
  const byLesson = {
    w01d1: ['posture', 'fingers', 'handShape'], w01d2: ['findC'], w01d3: ['cRH', 'handShape'], w01d4: ['cLH'],
    w01d6: ['posture'], w04d1: ['cRH', 'cLH'], w05d1: ['gRH', 'gLH'], w05d6: ['posture', 'handShape'],
    w07d1: ['thumbRH'], w07d2: ['thumbLH'], w07d6: ['posture'], w08d1: ['thumbRH']
  };
  return { all, byLesson, get: id => all[id] ? all[id]() : '' };
})();
