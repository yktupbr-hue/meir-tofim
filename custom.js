// הלוגיקה של האפליקציה של מאיר:
// 1. מחירון עם אורכי שיעור שאפשר לשנות  2. יצירה אוטומטית של שיעורים  3. הופעות
// 4. לו"ז, בית ודוח חודשי  5. הודעות וואטסאפ: חיוב, הזזה ואישור תשלום
(function () {
  'use strict';
  const LA = window.LazyApp;
  if (!LA) return;
  const h = LA.helpers;

  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const HORIZON = 14; // כמה ימים קדימה נוצרים שיעורים
  const HELD = 'התקיים', PLANNED = 'מתוכנן', CANCELED = 'בוטל';

  const pad = n => String(n).padStart(2, '0');
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const minutes = v => parseInt(String(v || ''), 10) || 0;
  const hours = m => (Math.round(m / 6) / 10).toLocaleString('he-IL');
  const timeOf = iso => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const dateOf = iso => new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
  const intl = s => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('972')) return d; if (d.startsWith('0')) d = d.slice(1); return '972' + d; };

  const rows = id => h.rows[id] || [];
  const student = id => rows('students').find(s => s.id === id);
  const sign = () => String(h.settings.owner || window.BLUEPRINT.owner || '').trim();
  const bizName = () => h.settings.name || window.BLUEPRINT.name;

  // ---------- מחירון ----------
  // h.settings.pricing.versions: [{ from: 'YYYY-MM-DD', prices: { דקות: מחיר } }]
  // כל שיעור מקבל את המחיר מהגרסה שהייתה בתוקף ביום שלו. בלי גרסה שמורה: המחירון ההתחלתי מ-blueprint.js
  const BASE_PRICING = window.BLUEPRINT.pricing || { prices: {} };
  function versions() {
    const v = h.settings.pricing && h.settings.pricing.versions;
    return (v && v.length ? v : [{ from: '2000-01-01', ...BASE_PRICING }]).slice().sort((a, b) => (a.from < b.from ? -1 : 1));
  }
  const currentPricing = () => { const v = versions(); return v[v.length - 1]; };
  const listDurations = () => Object.keys(currentPricing().prices || {}).map(Number).sort((a, b) => a - b);
  const defaultMinutes = () => { const d = listDurations(); return d.includes(60) ? 60 : d[0] || 60; };
  function versionFor(date) {
    const k = dayKey(new Date(date));
    const vs = versions();
    let v = vs[0];
    for (const x of vs) if (x.from <= k) v = x;
    return v;
  }
  function listPrice(mins, v) {
    const t = v.prices || {};
    if (+t[mins]) return +t[mins];
    // אין מחיר למשך הזה: מחשבים לפי דקה מהמשך הקרוב ביותר שיש לו מחיר
    const near = Object.entries(t).filter(([, p]) => +p).sort((a, b) => Math.abs(a[0] - mins) - Math.abs(b[0] - mins))[0];
    return near ? Math.round(+near[1] / +near[0] * mins) : 0;
  }
  // מחיר שיעור: מחיר מיוחד לתלמיד, ואם אין, המחירון. ועוד דמי הגעה אם יש לתלמיד
  function priceParts(s, mins, date) {
    const special = Boolean(s && +s.price > 0);
    const base = special ? +s.price : listPrice(mins, versionFor(date || new Date()));
    const travel = +(s && s.travel) || 0;
    return { base, travel, total: base + travel, special };
  }
  const lessonMinutes = l => minutes(l.duration) || minutes((student(l.student) || {}).duration) || defaultMinutes();
  const priceOf = l => priceParts(student(l.student), lessonMinutes(l), l.when).total;
  const perHour = (price, mins) => (mins ? Math.round(price / mins * 60) : 0);
  // אורכי השיעור בטפסים: מה שבמחירון, ועוד מה שכבר בשימוש אצל תלמידים ושיעורים
  function syncDurations() {
    const used = rows('students').concat(rows('lessons')).map(r => minutes(r.duration)).filter(Boolean);
    const options = [...new Set(listDurations().concat(used))].sort((a, b) => a - b).map(m => `${m} דק׳`);
    for (const id of ['students', 'lessons']) h.field(h.table(id), 'duration').options = options;
    h.field(h.table('students'), 'duration').default = `${defaultMinutes()} דק׳`;
  }

  // ---------- 1. יצירת שיעורים מהמערכת הקבועה ----------
  let busy = false;
  // שיעור עתידי שנוצר לבד, או שנוצר לבד ואז הוזז
  const future = l => (l.auto || l.moved_from) && l.status === PLANNED && new Date(l.when) >= new Date();
  async function clearFuture(sid, moved) {
    for (const l of rows('lessons').filter(l => l.student === sid && future(l) && (moved || l.auto))) await h.remove('lessons', l.id);
  }
  async function generate() {
    if (busy) return false;
    busy = true;
    let changed = false;
    try {
      // תלמיד שנמחק: מוחקים גם את השיעורים העתידיים שלו
      for (const l of rows('lessons').filter(l => future(l) && !student(l.student))) { await h.remove('lessons', l.id); changed = true; }
      const today = startOfDay(new Date());
      const until = new Date(today); until.setDate(until.getDate() + HORIZON);
      for (const s of rows('students').slice()) {
        const wd = DAYS.indexOf(s.day);
        const tm = String(s.time || '').match(/^(\d{1,2}):(\d{2})$/);
        if (s.stopped || wd < 0 || !tm) {
          // הפסיק ללמוד, או שאין יום ושעה: מוחקים את השיעורים העתידיים שנוצרו לבד
          if (s.gen_sig) {
            await clearFuture(s.id, true);
            await h.save('students', { ...s, generated_until: '', gen_sig: '' });
            changed = true;
          }
          continue;
        }
        const sig = `${s.day}|${s.time}|${s.duration || ''}`;
        let from = today;
        if (s.gen_sig && s.gen_sig !== sig) {
          // היום או השעה השתנו: מוחקים את השיעורים העתידיים שנוצרו לבד ועוד לא דווחו
          await clearFuture(s.id);
          changed = true;
        } else if (s.generated_until) {
          const next = startOfDay(s.generated_until); next.setDate(next.getDate() + 1);
          if (next > from) from = next;
        }
        if (from > until && s.gen_sig === sig) continue;
        const taken = new Set(rows('lessons').filter(l => l.student === s.id).flatMap(l => [dayKey(new Date(l.when))].concat(l.moved_from ? [dayKey(new Date(l.moved_from))] : [])));
        for (let d = new Date(from); d <= until; d.setDate(d.getDate() + 1)) {
          if (d.getDay() !== wd || taken.has(dayKey(d))) continue;
          const when = new Date(d); when.setHours(+tm[1], +tm[2], 0, 0);
          const lesson = { student: s.id, when: when.toISOString(), duration: s.duration || '', status: PLANNED, did: '', homework: '', sheet: '', auto: true };
          if (s._sample) lesson._sample = true;
          await h.save('lessons', lesson);
          changed = true;
        }
        await h.save('students', { ...s, generated_until: dayKey(until), gen_sig: sig });
      }
    } catch (err) {
      h.toast(err.message || 'לא הצלחתי ליצור את השיעורים');
    } finally {
      busy = false;
    }
    return changed;
  }

  // ---------- הופעות ----------
  const G_PLANNED = 'מתוכננת', G_HELD = 'התקיימה', G_CANCELED = 'בוטלה';
  const gigMinutes = g => Math.round((+g.hours || 0) * 60);
  const gigUnpaid = g => g.status === G_HELD && !g.paid && +g.amount > 0;
  const sumOf = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  const gigSum = arr => sumOf(arr, g => +g.amount || 0);

  // ---------- כסף ----------
  function balances() {
    const held = rows('lessons').filter(l => l.status === HELD);
    return rows('students').map(s => {
      const owed = sumOf(held.filter(l => l.student === s.id), priceOf);
      const paid = sumOf(rows('payments').filter(p => p.student === s.id), p => +p.amount || 0);
      return { s, balance: owed - paid };
    });
  }
  function debts() {
    const students = balances().filter(x => x.balance > 0).sort((x, y) => y.balance - x.balance);
    const gigs = rows('gigs').filter(gigUnpaid).sort((a, b) => new Date(a.when) - new Date(b.when));
    return { students, gigs, total: sumOf(students, x => x.balance) + gigSum(gigs) };
  }
  function debtList(d) {
    if (!d.students.length && !d.gigs.length) return '<div class="empty"><b>אף אחד לא חייב</b>כל מה שהתקיים שולם.</div>';
    return `<div class="list">
      ${d.students.map(x => `<a class="item" href="#/x/summary?id=${encodeURIComponent(x.s.id)}"><span class="item__av">${h.esc((x.s.name || '?')[0])}</span><span class="item__main"><b>${h.esc(x.s.name)}</b><small>שיעורים · לחיצה להודעת חיוב</small></span><span class="item__end"><span class="money ltr">${h.esc(h.money(x.balance))}</span></span></a>`).join('')}
      ${d.gigs.map(g => `<a class="item" href="#/t/gigs/${h.esc(g.id)}"><span class="item__av">${h.icon('star')}</span><span class="item__main"><b>${h.esc(g.name)}</b><small>${h.esc(g.kind || 'הופעה')} · ${h.esc(h.relDay(g.when))}</small></span><span class="item__end"><span class="money ltr">${h.esc(h.money(g.amount))}</span></span></a>`).join('')}
    </div>`;
  }

  // ---------- עיצוב משותף למסכים המיוחדים ----------
  const css = document.createElement('style');
  css.textContent = `
    .lesson { padding: 16px; margin-bottom: 12px; }
    .lesson__head { display: flex; align-items: center; gap: 12px; }
    .lesson__time { flex: none; display: grid; place-items: center; min-width: 62px; height: 52px; padding: 0 8px; border-radius: 16px; font-family: var(--font-head); font-weight: var(--num-weight); font-size: 19px; color: var(--on-accent); background: var(--accent); }
    .lesson__name { flex: 1; min-width: 0; }
    .lesson__name b { display: block; font-size: 17px; }
    .lesson__name small { color: var(--muted); font-size: 13px; }
    .lesson__prev { margin-top: 12px; padding: 12px 14px; border-radius: 16px; background: var(--surface-2); font-size: 14.5px; line-height: 1.5; }
    .lesson__prev dt { font-size: 12.5px; font-weight: 800; color: var(--muted); }
    .lesson__prev dd { margin: 0 0 6px; }
    .lesson__prev dd:last-child { margin-bottom: 0; }
    .lesson__btns { display: flex; gap: 8px; margin-top: 12px; }
    .lesson__btns > * { flex: 1; min-height: 48px; }
    .lesson.is-held { opacity: .82; }
    .lesson__btns .btn { padding: 0 10px; }
    .lesson__links { display: flex; gap: 8px; }
    .lesson__links > * { flex: 1; }
    .lesson__plan { display: block; }
    .lesson__note { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; margin-top: 8px; font-size: 14px; font-weight: 700; color: var(--muted); }
    .lesson__note .i { width: 16px; height: 16px; }
    .move-quick { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .move-row { display: flex; gap: 10px; }
    .move-row > .f { flex: 1; }
    .price-row { display: flex !important; flex-direction: row !important; align-items: center; gap: 10px; margin-top: 10px; }
    .price-row__dur { flex: none; width: 64px; font-weight: 800; }
    .price-row .money-in { flex: 1; max-width: 150px; }
    .price-row__hour { flex: 1; font-size: 13.5px; font-weight: 700; color: var(--muted); }
    .wa-sum { white-space: pre-line; padding: 14px; border-radius: 16px; background: var(--surface-2); font-size: 14.5px; line-height: 1.6; margin-top: 12px; }
    .rep-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 0 14px; }
    .rep-nav b { font-family: var(--font-head); font-size: 20px; }
    .rep-table { width: 100%; border-collapse: collapse; font-size: 14.5px; margin-top: 10px; }
    .rep-table th, .rep-table td { padding: 9px 6px; text-align: start; border-bottom: 1px solid var(--line); }
    .rep-table th { font-size: 12.5px; color: var(--muted); font-weight: 800; }
    .rep-table tfoot td { font-weight: 800; border-bottom: 0; }
    .rep-sum { display: flex; gap: 10px; margin-top: 12px; }
    .rep-sum > div { flex: 1; min-width: 0; padding: 12px 10px; border-radius: 16px; background: var(--surface-2); }
    .rep-sum b { display: block; font-family: var(--font-head); font-weight: var(--num-weight); font-size: 19px; white-space: nowrap; }
    .rep-sum span { font-size: 12.5px; color: var(--muted); font-weight: 700; }
    .card.set h3 + p { margin-top: 4px; }
    /* ארבעה אריחים בשתי שורות, כדי שיהיה מקום לסכומים גדולים */
    .kpis.kpis:has(.kpi:nth-child(4)) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .kpis .kpi:first-child { grid-column: auto; }
    .kpis.kpis.kpis .kpi:nth-child(n) b { font-size: 27px; white-space: nowrap; }
    .receipt { padding: 22px; }
    .receipt h2 { font-size: 24px; }
    .receipt dl { margin: 16px 0 0; display: grid; gap: 10px; }
    .receipt dl div { display: flex; justify-content: space-between; gap: 12px; padding-bottom: 10px; border-bottom: 1px dashed var(--line); }
    .receipt dt { color: var(--muted); font-weight: 700; }
    .receipt dd { margin: 0; font-weight: 800; }
    .receipt .big { font-family: var(--font-head); font-size: 34px; font-weight: var(--num-weight); margin-top: 14px; }
    @media print { .nav, .top a, .no-print, .toast { display: none !important; } body { background: #fff; } }
  `;
  document.head.append(css);

  const chip = (v, color) => `<span class="status" style="--c:var(--c-${color})">${h.esc(v)}</span>`;
  const STATUS_COLOR = { [PLANNED]: 'yellow', [HELD]: 'green', [CANCELED]: 'gray' };

  function lessonCard(l) {
    const s = student(l.student) || {};
    const prev = rows('lessons')
      .filter(x => x.student === l.student && x.id !== l.id && x.status === HELD && new Date(x.when) < new Date(l.when))
      .sort((a, b) => new Date(b.when) - new Date(a.when))[0];
    const sheet = prev && prev.sheet ? rows('sheets').find(n => n.id === prev.sheet) : null;
    const held = l.status === HELD;
    return `<article class="card lesson ${held ? 'is-held' : ''}">
      <a class="lesson__head" href="#/t/lessons/${h.esc(l.id)}">
        <span class="lesson__time ltr">${h.esc(timeOf(l.when))}</span>
        <span class="lesson__name"><b>${h.esc(s.name || 'תלמיד')}</b><small>${lessonMinutes(l)} דק׳${s.level ? ' · ' + h.esc(s.level) : ''}${l.moved_from ? ` · הוזז מ${h.esc(h.relDay(l.moved_from))}` : ''}</small></span>
      </a>
      ${prev ? `<dl class="lesson__prev">
        <dt>בפעם הקודמת (${h.esc(h.relDay(prev.when))})</dt><dd>${h.esc(prev.did || 'לא נרשם')}</dd>
        ${prev.homework ? `<dt>תרגיל לבית</dt><dd>${h.esc(prev.homework)}</dd>` : ''}
        ${sheet ? `<dt>תווים</dt><dd><a href="#/t/sheets/${h.esc(sheet.id)}">${h.esc(sheet.name)}</a></dd>` : ''}
      </dl>` : `<p class="lesson__prev">שיעור ראשון שנרשם במערכת.</p>`}
      <div class="lesson__btns">
        ${l.status === PLANNED
          ? `<button class="btn btn--primary btn--sm" data-set-status="${HELD}" data-t="lessons" data-id="${h.esc(l.id)}">${h.icon('check')}התקיים</button>
             <a class="btn btn--ghost btn--sm" href="#/x/move?id=${encodeURIComponent(l.id)}">${h.icon('clock')}הזזה</a>
             <button class="btn btn--ghost btn--sm" data-set-status="${CANCELED}" data-t="lessons" data-id="${h.esc(l.id)}">בוטל</button>`
          : `${chip(l.status, STATUS_COLOR[l.status] || 'gray')}`}
      </div>
      ${(() => { const C = window.Curriculum; const plan = C ? (l.plan || []).map(id => (h.rows.curriculum || []).find(c => c.id === id)).filter(Boolean) : []; return plan.length ? `<a class="lesson__plan" href="#/x/lessonplan?id=${encodeURIComponent(l.id)}"><b>מערך השיעור</b>${plan.map(p => h.esc(p.name)).join(' · ')}</a>` : ''; })()}
      <div class="lesson__links">
        <a class="lesson__note" href="#/x/lessonplan?id=${encodeURIComponent(l.id)}">${h.icon('list')}${(l.plan || []).length ? 'מערך שיעור' : 'בניית מערך'}</a>
        <a class="lesson__note" href="#/t/lessons/${h.esc(l.id)}/edit">${h.icon('edit')}${l.did ? 'עריכת סיכום' : 'מה עשינו'}</a>
      </div>
    </article>`;
  }
  const GIG_COLOR = { [G_PLANNED]: 'yellow', [G_HELD]: 'green', [G_CANCELED]: 'gray' };
  function gigCard(g) {
    const mins = gigMinutes(g);
    return `<article class="card lesson ${g.status === G_HELD ? 'is-held' : ''}">
      <a class="lesson__head" href="#/t/gigs/${h.esc(g.id)}">
        <span class="lesson__time ltr">${h.esc(timeOf(g.when))}</span>
        <span class="lesson__name"><b>${h.esc(g.name)}</b><small>${[h.relDay(g.when), mins ? gapText(mins) : '', g.place].filter(Boolean).map(h.esc).join(' · ')}</small></span>
        ${chip(g.kind || 'הופעה', 'purple')}
      </a>
      ${+g.amount ? `<p class="lesson__prev">תשלום: <b class="ltr">${h.esc(h.money(g.amount))}</b> · ${g.paid ? 'שולם' : 'עוד לא שולם'}</p>` : ''}
      <div class="lesson__btns">${g.status === G_PLANNED
        ? `<button class="btn btn--primary btn--sm" data-set-status="${G_HELD}" data-t="gigs" data-id="${h.esc(g.id)}">${h.icon('check')}התקיימה</button>
           <button class="btn btn--ghost btn--sm" data-set-status="${G_CANCELED}" data-t="gigs" data-id="${h.esc(g.id)}">בוטלה</button>`
        : chip(g.status, GIG_COLOR[g.status] || 'gray')}</div>
    </article>`;
  }
  LA.actions('gigs', g => +g.amount > 0 ? [`<button class="action" type="button" data-gig-paid="${h.esc(g.id)}">${h.icon('wallet')}${g.paid ? 'ביטול "שולם"' : 'סימון ששולם'}</button>`] : []);

  // ---------- לו"ז יומי ----------
  // #/x/day?d=YYYY-MM-DD : כל השיעורים של היום לפי שעות, עם הפסקות בין שיעור לשיעור, ומעבר בין ימים בשבוע
  const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  const parseDay = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : startOfDay(new Date()); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const gapText = m => m >= 60 ? `${Math.floor(m / 60)} ש׳${m % 60 ? ` ו-${m % 60} דק׳` : ''}` : `${m} דק׳`;
  LA.view('day', params => {
    const day = parseDay(params.get('d'));
    const key = dayKey(day), todayK = dayKey(new Date());
    // שיעורים והופעות ברשימה אחת
    const events = rows('lessons').map(l => ({ gig: false, r: l, mins: lessonMinutes(l), off: l.status === CANCELED }))
      .concat(rows('gigs').map(g => ({ gig: true, r: g, mins: gigMinutes(g), off: g.status === G_CANCELED })))
      .map(e => { const start = new Date(e.r.when); return { ...e, start, end: new Date(start.getTime() + (e.mins || 60) * 60000) }; });
    const ofDay = k => events.filter(e => dayKey(e.start) === k);
    const list = ofDay(key).sort((a, b) => a.start - b.start);
    const active = list.filter(e => !e.off);
    const weekStart = addDays(day, -day.getDay());
    const week = [...Array(7)].map((_, i) => addDays(weekStart, i));
    const lessonsN = active.filter(e => !e.gig).length, gigsN = active.length - lessonsN;
    const teachMin = sumOf(active.filter(e => !e.gig), e => e.mins);
    let html = '', lastEnd = null;
    for (const e of list) {
      const { r, gig, off, start, end } = e;
      if (!off && lastEnd) {
        const gap = Math.round((start - lastEnd) / 60000);
        if (gap > 0) html += `<div class="day__gap">${gap >= 30 ? '☕ ' : ''}הפסקה ${gapText(gap)} <bdi dir="ltr">${hm(lastEnd)}–${hm(start)}</bdi></div>`;
        else if (gap < 0) html += `<div class="day__gap day__gap--warn">⚠️ חפיפה של ${gapText(Math.min(-gap, Math.round((end - start) / 60000)))}</div>`;
      }
      const t = gig ? 'gigs' : 'lessons', link = `#/t/${t}/${h.esc(r.id)}`;
      const title = gig ? r.name : (student(r.student) || {}).name || 'תלמיד';
      const sub = gig ? [r.kind || 'הופעה', r.place, e.mins ? '' : 'לא נרשם משך'].filter(Boolean).join(' · ') : `שיעור · ${e.mins} דק׳${r.moved_from ? ' · הוזז' : ''}`;
      const planned = r.status === (gig ? G_PLANNED : PLANNED), held = gig ? G_HELD : HELD;
      html += `<article class="day__slot ${off ? 'is-off' : ''} ${r.status === held ? 'is-held' : ''}" style="--c:var(--c-${gig ? 'purple' : 'teal'})">
        <a class="day__time ltr" href="${link}"><b>${hm(start)}</b>${e.mins ? `<small>${hm(end)}</small>` : ''}</a>
        <a class="day__main" href="${link}"><b>${h.esc(title)}</b><small>${h.esc(sub)}</small></a>
        <span class="day__end">${planned
          ? `<button class="btn btn--primary btn--sm" data-set-status="${held}" data-t="${t}" data-id="${h.esc(r.id)}">${h.icon('check')}${held}</button>`
          : chip(r.status, (gig ? GIG_COLOR : STATUS_COLOR)[r.status] || 'gray')}</span>
      </article>`;
      if (!off) lastEnd = !lastEnd || end > lastEnd ? end : lastEnd;
    }
    const title = day.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
    const count = [lessonsN ? lessonsText(lessonsN) : '', gigsN ? gigsText(gigsN) : ''].filter(Boolean).join(' · ');
    return `${h.top('לו"ז', key === todayK ? 'היום' : '')}
      <div class="day__week">
        <a class="icon-btn" href="#/x/day?d=${dayKey(addDays(weekStart, -7))}" aria-label="שבוע קודם">›</a>
        ${week.map(d => { const k = dayKey(d), n = ofDay(k).filter(e => !e.off).length; return `<a class="day__d ${k === key ? 'on' : ''} ${k === todayK ? 'is-today' : ''}" href="#/x/day?d=${k}"><small>${DAY_LETTERS[d.getDay()]}</small><b>${d.getDate()}</b><em>${n ? n : ''}</em></a>`; }).join('')}
        <a class="icon-btn" href="#/x/day?d=${dayKey(addDays(weekStart, 7))}" aria-label="שבוע הבא">‹</a>
      </div>
      <div class="day__head">
        <h2>${h.esc(title)}</h2>
        ${key !== todayK ? `<a class="chip-btn" href="#/x/day">היום</a>` : ''}
      </div>
      ${active.length ? `<p class="muted day__sum">${count} · <bdi dir="ltr">${hm(active[0].start)}–${hm(lastEnd)}</bdi>${teachMin ? ` · הוראה: ${gapText(teachMin)}` : ''}</p>` : ''}
      <div class="day__list">${html || `<div class="empty"><b>היום הזה פנוי</b>אפשר לבחור יום אחר למעלה, או להוסיף שיעור או הופעה.</div>`}</div>
      <div class="quick" style="margin-top:14px">
        <a class="chip-btn" href="#/t/gigs/new?when=${key}T20:00">${h.icon('plus')}הופעה ביום הזה</a>
        <a class="chip-btn" href="#/t/lessons">כל השיעורים</a>
        <a class="chip-btn" href="#/t/gigs">כל ההופעות</a>
      </div>
      <a class="fab" href="#/t/lessons/new?when=${key}T16:00">${h.icon('plus')}שיעור חדש</a>`;
  });

  // ---------- בית ----------
  LA.view('home', () => {
    const now = new Date();
    const hour = now.getHours();
    const hello = hour < 12 ? 'בוקר טוב' : hour < 17 ? 'צהריים טובים' : 'ערב טוב';
    const todayKey = dayKey(now), byWhen = (a, b) => new Date(a.when) - new Date(b.when);
    const isToday = r => dayKey(new Date(r.when)) === todayKey;
    const lessons = rows('lessons'), gigs = rows('gigs');
    const today = lessons.filter(l => isToday(l) && l.status !== CANCELED);
    const todayAll = today.map(l => ({ when: l.when, html: () => lessonCard(l) }))
      .concat(gigs.filter(g => isToday(g) && g.status !== G_CANCELED).map(g => ({ when: g.when, html: () => gigCard(g) }))).sort(byWhen);
    const past = r => new Date(r.when) < startOfDay(now);
    const late = lessons.filter(l => l.status === PLANNED && past(l)).map(l => ({ when: l.when, html: () => lessonCard(l) }))
      .concat(gigs.filter(g => g.status === G_PLANNED && past(g)).map(g => ({ when: g.when, html: () => gigCard(g) }))).sort((a, b) => byWhen(b, a));
    const d = debts(), m = monthData(now);
    const later = r => new Date(r.when) > now && !isToday(r);
    const next = lessons.filter(l => l.status === PLANNED && later(l)).map(r => ({ t: 'lessons', r, when: r.when }))
      .concat(gigs.filter(g => g.status === G_PLANNED && later(g)).map(r => ({ t: 'gigs', r, when: r.when }))).sort(byWhen).slice(0, 6);

    return `${h.top(bizName())}
      <div class="greet"><h1>${h.esc(hello)}${sign() ? ', ' + h.esc(sign()) : ''}</h1><p>${h.esc(now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }))}</p></div>
      <div class="kpis">
        <a class="kpi" href="#/x/day"><b>${today.length}</b><span>${today.length === 1 ? 'שיעור היום' : 'שיעורים היום'}</span></a>
        <div class="kpi"><b>${m.lessons.length}</b><span>שיעורים שהתקיימו החודש</span></div>
        <a class="kpi" href="#/x/report"><b class="ltr">${h.esc(h.money(m.total))}</b><span>הכנסות החודש</span></a>
        <a class="kpi" href="#/x/report"><b class="ltr">${h.esc(h.money(d.total))}</b><span>מגיע לך</span></a>
      </div>

      ${late.length ? `<section class="section"><div class="section__head"><h2>מחכים לדיווח (${late.length})</h2><a href="#/t/lessons">הכל</a></div>
        ${late.slice(0, 3).map(x => x.html()).join('')}</section>` : ''}

      <div class="quick">
        <a class="chip-btn" href="#/t/lessons/new">${h.icon('plus')}שיעור</a>
        <a class="chip-btn" href="#/t/students/new">${h.icon('plus')}תלמיד</a>
        <a class="chip-btn" href="#/t/gigs/new">${h.icon('plus')}הופעה</a>
        <a class="chip-btn" href="#/t/payments/new">${h.icon('plus')}תשלום</a>
        <a class="chip-btn" href="#/t/gigs">${h.icon('star')}הופעות</a>
        <a class="chip-btn" href="#/t/curriculum">${h.icon('list')}תוכנית לימודים</a>
        <a class="chip-btn on" href="#/x/write?id=new">${h.icon('edit')}כתיבת תווים</a>
        <a class="chip-btn" href="#/t/sheets">${h.icon('file')}ספריית תווים</a>
      </div>
      <section class="section"><div class="section__head"><h2>היום</h2><a href="#/x/day">ללו"ז המלא</a></div>
        ${todayAll.length ? todayAll.map(x => x.html()).join('') : `<div class="empty"><b>אין היום שיעורים או הופעות</b>${rows('students').length ? '' : 'מוסיפים תלמיד עם יום ושעה קבועים, והשיעורים נוצרים לבד.'}</div>`}
      </section>

      <section class="section"><div class="section__head"><h2>מי חייב</h2><a href="#/x/report">לדוח</a></div>${debtList(d)}</section>

      ${next.length ? `<section class="section"><div class="section__head"><h2>בימים הקרובים</h2><a href="#/x/day">ללו"ז</a></div>
        <div class="list">${next.map(x => h.itemHtml(h.table(x.t), x.r)).join('')}</div></section>` : ''}

      <a class="fab" href="#/t/lessons/new">${h.icon('plus')}שיעור חדש</a>`;
  });

  // ---------- דוח חודשי ----------
  const HEB_MONTH = d => d.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
  function monthFromParams(params) {
    const m = String((params && params.get && params.get('m')) || '').match(/^(\d{4})-(\d{2})$/);
    return m ? new Date(+m[1], +m[2] - 1, 1) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  }
  // הכנסות לפי מה שהתקיים בחודש, גם אם עוד לא שולם
  function monthData(month) {
    const key = monthKey(month);
    const inMonth = r => monthKey(new Date(r.when)) === key;
    const byWhen = (a, b) => new Date(a.when) - new Date(b.when);
    const lessons = rows('lessons').filter(l => l.status === HELD && inMonth(l)).sort(byWhen);
    const gigs = rows('gigs').filter(g => g.status === G_HELD && inMonth(g)).sort(byWhen);
    const lessonSum = sumOf(lessons, priceOf), gigsTotal = gigSum(gigs);
    return { key, lessons, gigs, lessonSum, gigsTotal, total: lessonSum + gigsTotal, minutes: sumOf(lessons, lessonMinutes) };
  }
  function monthNav(month, base) {
    const step = n => new Date(month.getFullYear(), month.getMonth() + n, 1);
    const name = d => h.esc(d.toLocaleDateString('he-IL', { month: 'long' }));
    return `<div class="rep-nav">
      <a class="btn btn--ghost btn--sm" href="${base}m=${monthKey(step(-1))}">${h.icon('back')}${name(step(-1))}</a>
      <b>${h.esc(HEB_MONTH(month))}</b>
      <a class="btn btn--ghost btn--sm" href="${base}m=${monthKey(step(1))}">${name(step(1))}</a>
    </div>`;
  }

  LA.view('report', params => {
    const month = monthFromParams(params);
    const d = monthData(month), debt = debts();
    const byStudent = rows('students').map(s => { const l = d.lessons.filter(x => x.student === s.id); return { s, count: l.length, sum: sumOf(l, priceOf) }; })
      .filter(x => x.count).sort((a, b) => a.s.name.localeCompare(b.s.name, 'he'));
    const open = rows('lessons').filter(l => l.status === PLANNED && monthKey(new Date(l.when)) === d.key && new Date(l.when) < new Date()).length;
    return `${h.top('דוח חודשי', HEB_MONTH(month))}
      ${monthNav(month, '#/x/report?')}
      <section class="card set"><h3>הכנסות החודש</h3><p class="muted">שיעורים והופעות שהתקיימו החודש, גם אם עוד לא שולמו.</p>
        <div class="rep-sum"><div><b class="ltr">${h.esc(h.money(d.total))}</b><span>סך הכול</span></div><div><b class="ltr">${h.esc(h.money(d.lessonSum))}</b><span>משיעורים</span></div><div><b class="ltr">${h.esc(h.money(d.gigsTotal))}</b><span>מהופעות</span></div></div>
        <div class="rep-sum"><div><b>${d.lessons.length}</b><span>שיעורים</span></div><div><b>${hours(d.minutes)}</b><span>שעות לימוד</span></div><div><b>${d.gigs.length}</b><span>הופעות וחזרות</span></div></div>
        ${open ? `<p class="muted" style="margin-top:10px;font-size:13.5px">${open === 1 ? 'שיעור אחד שעבר עוד לא סומן' : `${open} שיעורים שעברו עוד לא סומנו`} כ"התקיים", ולכן לא נספר בדוח. <a href="#/" style="text-decoration:underline">לסימון</a></p>` : ''}
      </section>

      <section class="card set"><h3>שיעורים לפי תלמיד</h3>
        ${byStudent.length ? `<table class="rep-table"><thead><tr><th>תלמיד</th><th>שיעורים</th><th>סכום</th><th></th></tr></thead>
          <tbody>${byStudent.map(x => `<tr><td><a href="#/t/students/${h.esc(x.s.id)}">${h.esc(x.s.name)}</a></td><td>${x.count}</td><td class="ltr">${h.esc(h.money(x.sum))}</td><td class="no-print"><a class="chip-btn" style="height:34px;padding:0 10px" href="#/x/summary?id=${encodeURIComponent(x.s.id)}&m=${d.key}" aria-label="הודעת חיוב ל${h.esc(x.s.name)}">${h.icon('chat')}חיוב</a></td></tr>`).join('')}</tbody></table>` : '<div class="empty" style="margin-top:12px">עוד לא סומנו שיעורים שהתקיימו בחודש הזה.</div>'}
      </section>

      <section class="card set"><h3>הופעות</h3>
        ${d.gigs.length ? `<table class="rep-table"><thead><tr><th>תאריך</th><th>שם</th><th>סכום</th><th>שולם</th></tr></thead>
          <tbody>${d.gigs.map(g => `<tr><td>${h.esc(dateOf(g.when))}</td><td><a href="#/t/gigs/${h.esc(g.id)}">${h.esc(g.name)}</a></td><td class="ltr">${+g.amount ? h.esc(h.money(g.amount)) : '–'}</td><td>${+g.amount ? (g.paid ? 'כן' : '<b style="color:var(--c-red)">לא</b>') : '–'}</td></tr>`).join('')}</tbody></table>` : '<div class="empty" style="margin-top:12px">עוד לא סומנו הופעות שהתקיימו בחודש הזה.</div>'}
      </section>

      <section class="section"><div class="section__head"><h2>מי עוד לא שילם</h2><b class="ltr">${h.esc(h.money(debt.total))}</b></div>
        <p class="muted" style="font-size:13.5px;margin-bottom:8px">נכון להיום, מכל החודשים.</p>${debtList(debt)}</section>
      <div style="height:20px"></div>`;
  });

  // ---------- 4. אישור תשלום ----------
  LA.actions('payments', p => [`<a class="action" href="#/x/receipt?id=${encodeURIComponent(p.id)}">${h.icon('file')}אישור תשלום</a>`]);

  function receiptText(p) {
    const s = student(p.student);
    const from = s ? s.name : '';
    return `אישור תשלום · ${bizName()}\n\nהתקבל מ: ${from}\nסכום: ${h.money(p.amount)}\nתאריך: ${new Date(p.date).toLocaleDateString('he-IL')}\n${p.method ? `אמצעי תשלום: ${p.method}\n` : ''}${p.notes ? `עבור: ${p.notes}\n` : ''}${p.receipt ? `מספר קבלה: ${p.receipt}\n` : ''}\nתודה!`;
  }
  LA.view('receipt', params => {
    const p = rows('payments').find(x => x.id === params.get('id'));
    if (!p) return `${h.top('אישור תשלום', '', '#/t/payments')}<div class="empty"><b>התשלום לא נמצא</b></div>`;
    const s = student(p.student);
    const phone = s && (s.parent_phone || s.phone);
    return `${h.top('אישור תשלום', '', `#/t/payments/${h.esc(p.id)}`)}
      <section class="card receipt">
        <h2>${h.esc(bizName())}</h2>
        <p class="muted">אישור תשלום</p>
        <p class="big ltr">${h.esc(h.money(p.amount))}</p>
        <dl>
          <div><dt>התקבל מ</dt><dd>${h.esc(s ? s.name : '')}</dd></div>
          <div><dt>תאריך</dt><dd>${h.esc(new Date(p.date).toLocaleDateString('he-IL'))}</dd></div>
          ${p.method ? `<div><dt>אמצעי תשלום</dt><dd>${h.esc(p.method)}</dd></div>` : ''}
          ${p.notes ? `<div><dt>עבור</dt><dd>${h.esc(p.notes)}</dd></div>` : ''}
          ${p.receipt ? `<div><dt>מספר קבלה</dt><dd>${h.esc(p.receipt)}</dd></div>` : ''}
        </dl>
        <p class="muted" style="margin-top:14px;font-size:13px">${p.receipt ? 'הקבלה הרשמית נשלחת בנפרד.' : 'זהו אישור תשלום ולא קבלה לצורכי מס.'}</p>
      </section>
      <div class="btn-row no-print">
        ${phone ? `<a class="btn btn--primary" href="https://wa.me/${intl(phone)}?text=${encodeURIComponent(receiptText(p))}" target="_blank" rel="noopener">${h.icon('chat')}שליחה בוואטסאפ</a>` : `<button class="btn btn--primary" data-copy-receipt="${h.esc(p.id)}">${h.icon('file')}העתקה</button>`}
        <button class="btn btn--ghost" data-print>הדפסה</button>
      </div>`;
  });

  // ---------- 5. הזזת שיעור חד-פעמית ----------
  const toDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const toTime = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const phoneOf = s => s && (s.parent_phone || s.phone);
  const waLink = (phone, text) => `https://wa.me/${phone ? intl(phone) : ''}?text=${encodeURIComponent(text)}`;
  const longDay = iso => new Date(iso).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' });

  LA.actions('lessons', l => l.status === PLANNED ? [`<a class="action" href="#/x/move?id=${encodeURIComponent(l.id)}">${h.icon('clock')}הזזה</a>`] : []);

  LA.view('move', params => {
    const l = rows('lessons').find(x => x.id === params.get('id'));
    if (!l) return `${h.top('הזזת שיעור', '', '#/')}<div class="empty"><b>השיעור לא נמצא</b></div>`;
    const s = student(l.student) || {};
    const when = new Date(l.when);
    const moved = params.get('done') === '1';
    if (moved) {
      const msg = `היי${s.parent ? ' ' + s.parent.split(' ')[0] : ''}, השיעור של ${s.name} שהיה ב${longDay(l.moved_from || l.when)} עובר ל${longDay(l.when)} בשעה ${toTime(when)}. נתראה! ${sign()}`;
      return `${h.top('השיעור הוזז', '', '#/')}
        <section class="card set"><h3>${h.esc(s.name)}</h3>
          <p>השיעור עבר ל<b>${h.esc(longDay(l.when))}</b> בשעה <b class="ltr">${h.esc(toTime(when))}</b>.</p>
          <p class="muted">רק השיעור הזה זז. השבוע הבא נשאר ביום ובשעה הקבועים.</p>
          <div class="wa-sum">${h.esc(msg)}</div>
          <div class="btn-row"><a class="btn btn--primary" href="${h.esc(waLink(phoneOf(s), msg))}" target="_blank" rel="noopener">${h.icon('chat')}לעדכן בוואטסאפ</a></div>
          <div class="btn-row"><a class="btn btn--ghost" href="#/">חזרה לבית</a></div>
        </section>`;
    }
    const quick = [1, 2, 7].map(n => { const d = new Date(when); d.setDate(d.getDate() + n); return { d, label: n === 7 ? 'שבוע הבא' : n === 1 ? 'יום אחרי' : 'יומיים אחרי' }; });
    return `${h.top('הזזת שיעור', s.name || '', '#/')}
      <form class="card set" data-move="${h.esc(l.id)}">
        <h3>${h.esc(s.name || '')}</h3>
        <p class="muted">עכשיו: ${h.esc(longDay(l.when))} בשעה <span class="ltr">${h.esc(toTime(when))}</span>. רק השיעור הזה יזוז, המערכת הקבועה לא משתנה.</p>
        <div class="move-quick">${quick.map(q => `<button type="button" class="chip-btn" data-move-quick="${toDate(q.d)}">${h.esc(q.label)}</button>`).join('')}</div>
        <div class="move-row" style="margin-top:14px">
          <div class="f"><label for="mv-date">תאריך חדש</label><input id="mv-date" name="date" type="date" value="${toDate(when)}" required></div>
          <div class="f"><label for="mv-time">שעה</label><input id="mv-time" name="time" type="time" value="${toTime(when)}" required></div>
        </div>
        <div class="btn-row"><a class="btn btn--ghost" href="#/">ביטול</a><button class="btn btn--primary" type="submit">${h.icon('check')}הזזה</button></div>
      </form>`;
  });

  document.addEventListener('submit', async e => {
    const form = e.target.closest('[data-move]');
    if (!form) return;
    e.preventDefault();
    const l = rows('lessons').find(x => x.id === form.dataset.move);
    const date = form.querySelector('[name=date]').value, time = form.querySelector('[name=time]').value;
    if (!l || !date || !time) { h.toast('צריך לבחור תאריך ושעה'); return; }
    const [y, m, d] = date.split('-').map(Number), [hh, mm] = time.split(':').map(Number);
    const when = new Date(y, m - 1, d, hh, mm);
    try {
      await h.save('lessons', { ...l, when: when.toISOString(), moved_from: l.moved_from || l.when, auto: false, status: PLANNED });
      location.hash = `#/x/move?id=${encodeURIComponent(l.id)}&done=1`;
    } catch (err) { h.toast(err.message || 'ההזזה נכשלה'); }
  });

  // ---------- 6. סיכום תשלום בוואטסאפ ----------
  // לתלמיד פרטי: השיעורים של החודש, מה שולם ומה נשאר.
  function studentSummary(s, month) {
    const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    const add = (arr, f) => arr.reduce((x, y) => x + f(y), 0);
    const mine = rows('lessons').filter(l => l.student === s.id);
    const held = mine.filter(l => l.status === HELD && new Date(l.when) >= month && new Date(l.when) < next).sort((x, y) => new Date(x.when) - new Date(y.when));
    const open = mine.filter(l => l.status === PLANNED && new Date(l.when) >= month && new Date(l.when) < next).length;
    const monthSum = add(held, priceOf);
    const pays = rows('payments').filter(p => p.student === s.id);
    const before = pays.filter(p => p.date && new Date(p.date) < month);
    // יתרה מלפני החודש (חיובית: חוב, שלילית: זיכוי). תשלומים מתחילת החודש והלאה נספרים, גם אם שולמו אחרי סופו
    const prior = add(mine.filter(l => l.status === HELD && new Date(l.when) < month), priceOf) - add(before, p => +p.amount || 0);
    const paid = add(pays.filter(p => !before.includes(p)), p => +p.amount || 0);
    const due = Math.max(0, prior + monthSum - paid);
    const self = !String(s.parent || '').trim();
    const monthName = month.toLocaleDateString('he-IL', { month: 'long' });
    const dates = held.map(l => dateOf(l.when)).join(', ');
    const lines = [
      held.length ? `${lessonsText(held.length)} (${unitText(held.map(priceOf))}) = ${shekel(monthSum)}` : 'לא היו שיעורים החודש',
      held.length ? `${held.length === 1 ? 'תאריך' : 'תאריכים'}: ${dates}` : '',
      prior > 0 ? `יתרה מחודשים קודמים: ${shekel(prior)}` : prior < 0 ? `זיכוי מחודשים קודמים: ${shekel(-prior)}` : '',
      paid > 0 ? `כבר שולם: ${shekel(paid)}` : ''
    ].filter(Boolean);
    const text = billText({
      due, lines,
      tags: { 'שם': (self ? s.name : s.parent).trim().split(' ')[0], 'תלמיד': s.name, 'של מי': self ? 'שלך' : `של ${s.name}`, 'חודש': monthName }
    });
    return { held, open, monthSum, due, text };
  }
  // נוסח הודעת החיוב. נשמר ב-settings.billMsg. שדה ריק = הנוסח המקורי. מילים בסוגריים מסולסלים מתמלאות לבד
  const BILL_DEFAULT = {
    open: 'שלום {שם},\nמצרף את סיכום שיעורי התופים {של מי} לחודש {חודש}:',
    due: '{איך משלמים}\nתודה רבה ויום טוב!\n{חתימה}',
    paid: 'הכול שולם, תודה רבה!\nיום טוב,\n{חתימה}'
  };
  const billMsg = () => { const m = h.settings.billMsg || {}; return Object.fromEntries(Object.keys(BILL_DEFAULT).map(k => [k, m[k] || BILL_DEFAULT[k]])); };
  function billText({ due, lines, tags }, msg = billMsg()) {
    const all = { ...tags, 'חתימה': sign(), 'איך משלמים': payHow() ? `אפשר לשלם ${payHow()}.` : '' };
    // שורה שהיה בה רק מילוי, והמילוי ריק, לא נשארת כשורה ריקה
    const fill = t => t.split('\n').map(l => { const out = l.replace(/\{([^{}]+)\}/g, (m, k) => (k.trim() in all ? all[k.trim()] : m)); return l.trim() && !out.trim() ? null : out; }).filter(l => l !== null).join('\n').trim();
    const end = due > 0 ? `סה"כ לתשלום: ${shekel(due)}\n\n${fill(msg.due)}` : fill(msg.paid);
    return `${fill(msg.open)}\n\n${lines.join('\n')}\n${end}`.trim();
  }
  const payHow = () => String(h.settings.payHow || '').trim();
  // "100 ₪", או "2 × 100 ₪ + 1 × 80 ₪" כשהמחירים שונים
  function unitText(prices) {
    const by = new Map();
    prices.forEach(p => by.set(p, (by.get(p) || 0) + 1));
    return by.size === 1 ? shekel(prices[0]) : [...by].sort((x, y) => y[0] - x[0]).map(([p, n]) => `${n} × ${shekel(p)}`).join(' + ');
  }
  const shekel = n => `${(+n || 0).toLocaleString('en-US')} ₪`;
  const lessonsText = n => (n === 1 ? 'שיעור אחד' : `${n} שיעורים`);
  document.addEventListener('change', async e => {
    const i = e.target.closest('[data-rerender-setting]');
    if (!i) return;
    try { await h.saveSettings({ [i.dataset.rerenderSetting]: i.value.trim() }); h.render(); h.toast('נשמר'); }
    catch (err) { h.toast(err.message || 'השמירה נכשלה'); }
  });
  const gigsText = n => (n === 1 ? 'הופעה אחת' : `${n} הופעות`);

  LA.actions('students', s => {
    const due = (balances().find(x => x.s.id === s.id) || {}).balance;
    return [
      `<a class="action" href="#/t/payments/new?student=${encodeURIComponent(s.id)}${due > 0 ? `&amount=${due}` : ''}">${h.icon('wallet')}תשלום</a>`,
      `<a class="action" href="#/x/summary?id=${encodeURIComponent(s.id)}">${h.icon('chat')}הודעת חיוב</a>`
    ];
  });

  LA.view('summary', params => {
    const month = monthFromParams(params);
    const s = student(params.get('id'));
    if (!s) return `${h.top('הודעת חיוב', '', '#/x/report')}<div class="empty"><b>התלמיד לא נמצא</b></div>`;
    const sum = studentSummary(s, month);
    const phone = phoneOf(s);
    return `${h.top('הודעת חיוב', s.name, `#/t/students/${h.esc(s.id)}`)}
      ${monthNav(month, `#/x/summary?id=${encodeURIComponent(s.id)}&`)}
      <div class="rep-sum" style="margin-top:0"><div><b>${sum.held.length}</b><span>שיעורים</span></div><div><b class="ltr">${h.esc(h.money(sum.monthSum))}</b><span>החודש</span></div><div><b class="ltr" style="${sum.due > 0 ? 'color:var(--c-red)' : ''}">${h.esc(h.money(sum.due))}</b><span>נשאר לתשלום</span></div></div>
      ${sum.open ? `<section class="card set" style="margin-top:14px"><b>שים לב: ${sum.open === 1 ? 'שיעור אחד החודש עדיין "מתוכנן" ולא נספר' : `${sum.open} שיעורים החודש עדיין "מתוכננים" ולא נספרים`} בהודעה.</b></section>` : ''}
      <section class="card set" style="margin-top:14px"><h3>ההודעה</h3>
        <p class="muted">${phone ? `תישלח ל<span class="ltr">${h.esc(phone)}</span>${s.parent_phone ? ` (${h.esc(s.parent || 'ההורה')})` : ''}.` : 'אין מספר שמור. בוואטסאפ תבחר למי לשלוח.'}</p>
        <div class="wa-sum">${h.esc(sum.text)}</div>
        <div class="btn-row"><a class="btn btn--primary" href="${h.esc(waLink(phone, sum.text))}" target="_blank" rel="noopener">${h.icon('chat')}שליחה בוואטסאפ</a><button class="btn btn--ghost" data-copy-text="${h.esc(sum.text)}">${h.icon('file')}העתקה</button></div>
      </section>
      <p style="text-align:center;margin:4px 0 14px"><a href="#/x/messages" style="text-decoration:underline;font-weight:700">לשינוי הנוסח הקבוע</a></p>
      <section class="card set"><h3>איך משלמים</h3><p class="muted">מופיע בכל הודעות החיוב, אחרי "אפשר לשלם". ריק = לא מופיע.</p>
        <div class="f"><label for="pay-how">למשל: בביט למספר 050-0000000</label><input id="pay-how" type="text" data-rerender-setting="payHow" value="${h.esc(payHow())}"></div></section>
      <div style="height:20px"></div>`;
  });

  // ---------- מסך המחירון ----------
  LA.settingsTop(() => {
    const p = currentPricing().prices;
    return `<a class="card set" href="#/x/pricing" style="display:block"><h3>${h.icon('wallet')} מחירון שיעורים</h3>
      <p class="muted">${listDurations().map(m => `${m} דק׳: ${h.esc(h.money(p[m]))}`).join(' · ')}</p>
      <span class="btn btn--primary btn--sm" style="margin-top:12px">לעריכת המחירון</span></a>
      <a class="card set" href="#/x/messages" style="display:block"><h3>${h.icon('chat')} נוסח הודעת החיוב</h3>
      <p class="muted">הפתיחה והסיום של ההודעה שנשלחת לתלמיד או להורה.</p>
      <span class="btn btn--primary btn--sm" style="margin-top:12px">לעריכת הנוסח</span></a>`;
  });

  // ---------- מסך נוסח הודעת החיוב ----------
  const EXAMPLE = {
    lines: ['4 שיעורים (200 ₪) = 800 ₪', 'תאריכים: 3.5, 10.5, 17.5, 24.5'],
    tags: { 'שם': 'ענת', 'תלמיד': 'דניאל', 'של מי': 'של דניאל', 'חודש': 'מאי' }
  };
  const billPreview = msg => ({ due: billText({ ...EXAMPLE, due: 800 }, msg), paid: billText({ ...EXAMPLE, lines: EXAMPLE.lines.concat('כבר שולם: 800 ₪'), due: 0 }, msg) });
  const MSG_FIELDS = [
    ['open', 'פתיחה', 'מופיעה בראש כל הודעת חיוב.', ['שם', 'תלמיד', 'של מי', 'חודש']],
    ['due', 'סיום, כשנשאר לשלם', 'מופיע אחרי הסכום לתשלום.', ['איך משלמים', 'שם', 'תלמיד', 'חודש', 'חתימה']],
    ['paid', 'סיום, כשהכול שולם', 'מופיע במקום הסכום לתשלום.', ['שם', 'תלמיד', 'חודש', 'חתימה']]
  ];
  LA.view('messages', () => {
    const msg = billMsg(), pv = billPreview(msg);
    return `${h.top('נוסח הודעת החיוב', '', '#/settings')}
      <form data-messages novalidate>
      <p class="muted" style="margin-bottom:12px">כותבים חופשי. מילה בתוך { } מתמלאת לבד לכל תלמיד. לחיצה על כפתור מתחת לתיבה מוסיפה אותה. פירוט השיעורים והסכום נכנסים לבד.</p>
      ${MSG_FIELDS.map(([k, title, about, tags]) => `<section class="card set"><h3>${title}</h3><p class="muted">${about}</p>
        <div class="f"><textarea name="${k}" rows="4" data-msg="${k}" aria-label="${title}">${h.esc(msg[k])}</textarea></div>
        <div class="move-quick">${tags.map(t => `<button type="button" class="chip-btn" data-msg-tag="${t}" data-for="${k}">${h.icon('plus')}${t}</button>`).join('')}</div>
        <div class="btn-row"><button type="button" class="btn btn--ghost btn--sm" data-msg-reset="${k}">חזרה לנוסח המקורי</button></div>
      </section>`).join('')}
      <section class="card set"><h3>כך זה ייראה</h3><p class="muted">דוגמה להורה, כשנשאר לשלם:</p><div class="wa-sum" data-msg-preview="due">${h.esc(pv.due)}</div>
        <p class="muted" style="margin-top:14px">וכשהכול שולם:</p><div class="wa-sum" data-msg-preview="paid">${h.esc(pv.paid)}</div></section>
      <div style="height:70px"></div>
      <div class="savebar"><a class="btn btn--ghost" href="#/settings">ביטול</a><button class="btn btn--primary" type="submit">${h.icon('check')}שמירה</button></div>
      </form>`;
  });
  const readMsg = () => Object.fromEntries([...document.querySelectorAll('[data-msg]')].map(t => [t.dataset.msg, t.value.trim() || BILL_DEFAULT[t.dataset.msg]]));
  function refreshPreview() {
    const pv = billPreview(readMsg());
    document.querySelectorAll('[data-msg-preview]').forEach(el => { el.textContent = pv[el.dataset.msgPreview]; });
  }
  document.addEventListener('input', e => { if (e.target.closest('[data-msg]')) refreshPreview(); });
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-msg-tag],[data-msg-reset]');
    if (!el) return;
    const box = document.querySelector(`[data-msg="${el.dataset.for || el.dataset.msgReset}"]`);
    if (el.dataset.msgReset) box.value = BILL_DEFAULT[el.dataset.msgReset];
    else { box.setRangeText(`{${el.dataset.msgTag}}`, box.selectionStart, box.selectionEnd, 'end'); box.focus(); }
    refreshPreview();
  });
  document.addEventListener('submit', async e => {
    if (!e.target.closest('[data-messages]')) return;
    e.preventDefault();
    const msg = readMsg();
    for (const k of Object.keys(msg)) if (msg[k] === BILL_DEFAULT[k]) msg[k] = ''; // לא שונה: ממשיך לעקוב אחרי המקורי
    try {
      await h.saveSettings({ billMsg: msg });
      location.hash = '#/settings';
      setTimeout(() => h.toast('הנוסח נשמר'), 30);
    } catch (err) { h.toast(err.message || 'השמירה נכשלה'); }
  });

  const priceRow = (m, val) => `<div class="price-row f" data-price-row="${m}"><span class="price-row__dur">${m} דק׳</span>
      <div class="money-in"><input type="text" inputmode="decimal" dir="ltr" data-price-min="${m}" value="${h.esc(val ?? '')}" aria-label="מחיר ל-${m} דקות"><b>₪</b></div>
      <span class="price-row__hour">${+val ? `${h.esc(h.money(perHour(+val, m)))} לשעה` : ''}</span>
      <button type="button" class="icon-btn" data-price-del aria-label="הסרת ${m} דקות">${h.icon('trash')}</button></div>`;
  LA.view('pricing', () => {
    const p = currentPricing().prices, vs = versions();
    return `${h.top('מחירון שיעורים', '', '#/settings')}
      <form data-pricing novalidate>
      <section class="card set"><h3>מחיר לפי אורך שיעור</h3>
        <div data-price-rows>${listDurations().map(m => priceRow(m, p[m])).join('')}</div>
      </section>
      <section class="card set"><h3>הוספת אורך שיעור</h3>
        <div class="move-row">
          <div class="f"><label for="pr-min">כמה דקות</label><input id="pr-min" type="text" inputmode="numeric" dir="ltr" placeholder="45"></div>
          <div class="f"><label for="pr-price">מחיר בשקלים</label><input id="pr-price" type="text" inputmode="decimal" dir="ltr" placeholder="150"></div>
        </div>
        <div class="btn-row"><button class="btn btn--ghost btn--sm" type="button" data-price-add>${h.icon('plus')}הוספה למחירון</button></div>
      </section>
      <section class="card set"><h3>על אילו שיעורים זה חל?</h3>
        <div class="pills" role="radiogroup">
          <label class="st" style="--c:var(--c-green)"><input type="radio" name="scope" value="all" ${vs.length === 1 ? 'checked' : ''}>על כל השיעורים, גם אלה שכבר היו</label>
          <label class="st" style="--c:var(--c-blue)"><input type="radio" name="scope" value="future" ${vs.length > 1 ? 'checked' : ''}>רק מהיום והלאה</label>
        </div>
        <p class="muted" style="margin-top:8px;font-size:13.5px">"רק מהיום והלאה" שומר את המחירים הישנים לשיעורים שכבר היו. מחיר מיוחד ודמי הגעה מגדירים בכרטיס של כל תלמיד.</p>
      </section>
      <div style="height:70px"></div>
      <div class="savebar"><a class="btn btn--ghost" href="#/settings">ביטול</a><button class="btn btn--primary" type="submit">${h.icon('check')}שמירה</button></div>
      </form>`;
  });

  const toNum = v => +String(v || '').replace(/[^\d.]/g, '') || 0;
  // מוסיף שורה למחירון שעל המסך. נשמר רק בלחיצה על "שמירה"
  function addPriceRow() {
    const mi = document.getElementById('pr-min'), pi = document.getElementById('pr-price');
    const m = Math.round(toNum(mi.value)), price = toNum(pi.value);
    if (m < 5 || m > 600) { h.toast('צריך לכתוב כמה דקות, בין 5 ל-600'); return false; }
    if (!price) { h.toast('צריך לכתוב מחיר'); return false; }
    if (document.querySelector(`[data-price-row="${m}"]`)) { h.toast(`${m} דקות כבר במחירון. משנים את המחיר למעלה`); return false; }
    const box = document.querySelector('[data-price-rows]');
    const after = [...box.children].find(r => +r.dataset.priceRow > m);
    if (after) after.insertAdjacentHTML('beforebegin', priceRow(m, price)); else box.insertAdjacentHTML('beforeend', priceRow(m, price));
    mi.value = pi.value = '';
    return true;
  }
  document.addEventListener('input', e => {
    const inp = e.target.closest('[data-price-min]');
    if (!inp) return;
    const val = toNum(inp.value);
    inp.closest('[data-price-row]').querySelector('.price-row__hour').textContent = val ? `${h.money(perHour(val, +inp.dataset.priceMin))} לשעה` : '';
  });
  document.addEventListener('submit', async e => {
    const form = e.target.closest('[data-pricing]');
    if (!form) return;
    e.preventDefault();
    // מילא אורך חדש ולחץ ישר על "שמירה": מוסיפים אותו קודם
    if ((form.querySelector('#pr-min').value || form.querySelector('#pr-price').value) && !addPriceRow()) return;
    const prices = {};
    for (const i of form.querySelectorAll('[data-price-min]')) {
      const val = toNum(i.value);
      if (!val) { h.toast(`חסר מחיר ל-${i.dataset.priceMin} דקות`); i.focus(); return; }
      prices[i.dataset.priceMin] = val;
    }
    const scope = (form.querySelector('[name=scope]:checked') || {}).value || 'all';
    const today = dayKey(new Date());
    const list = scope === 'all' ? [{ from: '2000-01-01', prices }] : versions().filter(x => x.from < today).concat([{ from: today, prices }]);
    try {
      await h.saveSettings({ pricing: { versions: list } });
      syncDurations();
      location.hash = '#/settings';
      setTimeout(() => h.toast(scope === 'all' ? 'המחירון עודכן לכל השיעורים' : 'המחירון עודכן מהיום והלאה'), 30);
    } catch (err) { h.toast(err.message || 'השמירה נכשלה'); }
  });

  // בכרטיס התלמיד: כמה עולה שיעור, וממה זה מורכב
  LA.detail('students', s => {
    const mins = minutes(s.duration) || defaultMinutes();
    const p = priceParts(s, mins);
    return `<section class="card set"><h3>מחיר לשיעור</h3>
      <div class="rep-sum" style="margin-top:8px"><div><b class="ltr">${h.esc(h.money(p.total))}</b><span>לשיעור של ${mins} דק׳</span></div></div>
      <p class="muted" style="margin-top:10px;font-size:13.5px">${p.special ? 'מחיר מיוחד לתלמיד הזה' : 'לפי המחירון'}: ${h.esc(h.money(p.base))}${p.travel ? ` + דמי הגעה ${h.esc(h.money(p.travel))}` : ''}</p>
    </section>`;
  });

  // ---------- כפתורים של המסכים המיוחדים ----------
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); h.toast(done); }
    catch { window.prompt('אפשר להעתיק מכאן:', text); }
  }
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-copy-receipt],[data-copy-text],[data-move-quick],[data-print],[data-price-add],[data-price-del],[data-gig-paid]');
    if (!el) return;
    const ds = el.dataset;
    if (ds.copyReceipt) { const p = rows('payments').find(x => x.id === ds.copyReceipt); if (p) copy(receiptText(p), 'האישור הועתק.'); }
    if (ds.copyText) copy(ds.copyText, 'ההודעה הועתקה.');
    if (ds.moveQuick) { const i = document.getElementById('mv-date'); if (i) i.value = ds.moveQuick; }
    if (el.hasAttribute('data-print')) window.print();
    if (el.hasAttribute('data-price-add')) addPriceRow();
    if (el.hasAttribute('data-price-del')) {
      if (document.querySelectorAll('[data-price-row]').length < 2) h.toast('צריך להשאיר לפחות אורך שיעור אחד');
      else el.closest('[data-price-row]').remove();
    }
    if (ds.gigPaid) {
      const g = rows('gigs').find(x => x.id === ds.gigPaid);
      try { await h.save('gigs', { ...g, paid: !g.paid }); h.render(); h.toast(g.paid ? 'סומן ששולם' : 'הסימון בוטל'); }
      catch (err) { h.toast(err.message || 'העדכון נכשל'); }
    }
  });

  // ---------- הפעלה ----------
  async function sync() { if (await generate()) h.render(); }
  LA.onReady(() => { syncDurations(); h.render(); sync(); });
  window.addEventListener('hashchange', sync);
})();
