// מבנה המערכת: שיעורי תופים והופעות של מאיר כהן.
// השיעורים נוצרים לבד מהיום והשעה הקבועים של כל תלמיד (custom.js). אורכי השיעור נלקחים מהמחירון שבהגדרות.
(function () {
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי'];
  // בדוגמה, חלק מהתלמידים קבועים ביום של היום, כדי שהמסך ייראה חי
  const wd = new Date().getDay();
  const TODAY = DAYS[wd === 6 ? 0 : wd];
  const TOMORROW = DAYS[(wd + 1) % 7 === 6 ? 0 : (wd + 1) % 7];
  const OTHER = DAYS[(wd + 3) % 6];
  const HOUR = '60 דק׳';

  window.BLUEPRINT = {
    id: 'meir-drums',
    name: 'מאיר כהן · תופים',
    purpose: 'התלמידים, השיעורים, ההופעות, התווים והכסף במקום אחד. השיעורים נוצרים לבד מהיום והשעה הקבועים.',
    owner: 'מאיר',
    style: 'playful-blocks',
    styleOptions: ['playful-blocks', 'bold-dark', 'clean-pro'],
    brand: { accent: '#0B7A8F', logo: '' },
    styleAccents: { 'playful-blocks': '#0B7A8F', 'bold-dark': '#3CC8DC', 'clean-pro': '#0E7490', 'soft-air': '#0E7C9B', 'school-soft': '#1479A8' },
    cover: '',

    roles: [{ id: 'owner', label: 'מאיר', can: 'רואה ועורך הכול' }],

    tables: [
      {
        id: 'lessons', label: 'שיעורים', item: 'שיעור', gender: 'm', icon: 'calendar',
        title: 'student', subtitle: 'homework', status: 'status', date: 'when',
        fields: [
          { id: 'student', label: 'תלמיד', type: 'relation', table: 'students', required: true },
          { id: 'when', label: 'מועד', type: 'datetime', required: true },
          { id: 'duration', label: 'משך (לא נבחר = לפי התלמיד)', type: 'select', options: [HOUR] },
          { id: 'status', label: 'סטטוס', type: 'status', options: [
            { v: 'מתוכנן', color: 'yellow' },
            { v: 'התקיים', color: 'green', done: true },
            { v: 'בוטל', color: 'gray', done: true }
          ] },
          { id: 'did', label: 'מה עשינו', type: 'longtext' },
          { id: 'homework', label: 'תרגיל לבית', type: 'longtext' },
          { id: 'sheet', label: 'תווים', type: 'relation', table: 'sheets' }
        ]
      },
      {
        id: 'students', label: 'תלמידים', item: 'תלמיד', gender: 'm', icon: 'users',
        title: 'name', subtitle: 'day',
        fields: [
          { id: 'name', label: 'שם', type: 'text', required: true },
          { id: 'phone', label: 'טלפון', type: 'phone' },
          { id: 'parent', label: 'הורה (אם ההורה משלם)', type: 'text' },
          { id: 'parent_phone', label: 'טלפון של ההורה', type: 'phone' },
          { id: 'level', label: 'רמה', type: 'select', options: ['מתחיל', 'ביניים', 'מתקדם'] },
          { id: 'day', label: 'יום קבוע', type: 'select', options: DAYS },
          { id: 'time', label: 'שעה קבועה', type: 'time' },
          { id: 'duration', label: 'משך שיעור', type: 'select', options: [HOUR], default: HOUR },
          { id: 'price', label: 'מחיר מיוחד לשיעור (ריק = לפי המחירון)', type: 'money' },
          { id: 'travel', label: 'דמי הגעה לשיעור (ריק = בלי)', type: 'money' },
          { id: 'stopped', label: 'הפסיק ללמוד (השיעורים הבאים יימחקו)', type: 'checkbox' },
          { id: 'notes', label: 'הערות', type: 'longtext' }
        ]
      },
      {
        id: 'gigs', label: 'הופעות', item: 'הופעה', gender: 'f', icon: 'star',
        title: 'name', subtitle: 'place', status: 'status', date: 'when', money: 'amount',
        fields: [
          { id: 'name', label: 'שם', type: 'text', required: true },
          { id: 'kind', label: 'סוג', type: 'select', options: ['הופעה', 'חזרה', 'הקלטה'], default: 'הופעה' },
          { id: 'when', label: 'תאריך ושעת התחלה', type: 'datetime', required: true },
          { id: 'hours', label: 'משך בשעות (למשל 2.5)', type: 'number' },
          { id: 'place', label: 'מקום', type: 'text' },
          { id: 'contact', label: 'איש קשר', type: 'text' },
          { id: 'phone', label: 'טלפון של איש הקשר', type: 'phone' },
          { id: 'amount', label: 'סכום (ריק = בלי תשלום)', type: 'money' },
          { id: 'paid', label: 'שולם', type: 'checkbox' },
          { id: 'status', label: 'סטטוס', type: 'status', options: [
            { v: 'מתוכננת', color: 'yellow' },
            { v: 'התקיימה', color: 'green', done: true },
            { v: 'בוטלה', color: 'gray', done: true }
          ] },
          { id: 'notes', label: 'הערות', type: 'longtext' }
        ]
      },
      {
        id: 'payments', label: 'תשלומים', item: 'תשלום', gender: 'm', icon: 'wallet',
        title: 'student', subtitle: 'method', date: 'date', money: 'amount',
        fields: [
          { id: 'student', label: 'תלמיד', type: 'relation', table: 'students', required: true },
          { id: 'amount', label: 'סכום', type: 'money', required: true },
          { id: 'date', label: 'תאריך', type: 'date', required: true, default: 'today' },
          { id: 'method', label: 'אמצעי תשלום', type: 'select', options: ['מזומן', 'ביט', 'פייבוקס', 'העברה', 'צ׳ק'] },
          { id: 'receipt', label: 'מספר קבלה', type: 'text' },
          { id: 'notes', label: 'עבור', type: 'text' }
        ]
      },
      {
        id: 'progress', label: 'התקדמות', item: 'יעד', gender: 'm', icon: 'check',
        title: 'name', subtitle: 'student', status: 'status', board: true,
        fields: [
          { id: 'student', label: 'תלמיד', type: 'relation', table: 'students', required: true },
          { id: 'item', label: 'מתוכנית הלימודים', type: 'relation', table: 'curriculum' },
          { id: 'what', label: 'מה', type: 'select', options: ['ריתמיקה', 'מקצב', 'טכניקה', 'פיל', 'שיר', 'קריאת תווים'] },
          { id: 'name', label: 'שם', type: 'text', required: true },
          { id: 'status', label: 'סטטוס', type: 'status', options: [
            { v: 'התחלנו', color: 'blue' },
            { v: 'בעבודה', color: 'yellow' },
            { v: 'שולט', color: 'green', done: true }
          ] },
          { id: 'sheet', label: 'תווים', type: 'relation', table: 'sheets' },
          { id: 'notes', label: 'הערות', type: 'longtext' }
        ]
      },
      {
        id: 'curriculum', label: 'תוכנית לימודים', item: 'נושא', gender: 'm', icon: 'list', listView: 'curriculum',
        title: 'name', subtitle: 'track',
        fields: [
          { id: 'track', label: 'תחום', type: 'select', required: true, options: ['ריתמיקה', 'טכניקה', 'מקצבים', 'פילים'] },
          { id: 'order', label: 'מספר בסדר', type: 'number' },
          { id: 'name', label: 'שם', type: 'text', required: true },
          { id: 'level', label: 'רמה', type: 'select', options: ['מתחיל', 'ביניים', 'מתקדם'] },
          { id: 'goal', label: 'מה התלמיד צריך לדעת בסוף', type: 'longtext' },
          { id: 'sheet', label: 'תווים', type: 'relation', table: 'sheets' }
        ]
      },
      {
        id: 'sheets', label: 'תווים', item: 'דף תווים', gender: 'm', icon: 'file',
        listTop: '<a class="btn btn--primary" style="display:flex;justify-content:center;width:100%;margin:4px 0 12px;font-size:17px;padding:14px" href="#/x/write?id=new">✏️ כתיבת תווים חדשים</a>',
        title: 'name', subtitle: 'style',
        fields: [
          { id: 'name', label: 'שם', type: 'text', required: true },
          { id: 'style', label: 'סגנון', type: 'select', options: ['רוק', 'פופ', 'פאנק', 'ג׳אז', 'מזרחית', 'תרגיל טכני'] },
          { id: 'level', label: 'רמה', type: 'select', options: ['מתחיל', 'ביניים', 'מתקדם'] },
          { id: 'link', label: 'קישור לקובץ', type: 'text' },
          { id: 'photo', label: 'צילום של הדף', type: 'photo' },
          { id: 'notes', label: 'הערות', type: 'longtext' }
        ]
      }
    ],

    // המחירון ההתחלתי: דקות ומחיר. מאיר משנה אותו במסך "מחירון שיעורים" שבהגדרות
    pricing: { prices: { 60: 200 } },

    navOrder: ['day', 'students', 'report'],
    extraNav: [
      { view: 'day', label: 'לו"ז', icon: 'clock', about: 'שיעורים והופעות של כל יום לפי שעות, עם הפסקות ואזהרת חפיפה' },
      { view: 'report', label: 'דוח', icon: 'chart', about: 'הכנסות החודש משיעורים ומהופעות, ומי עוד לא שילם' }
    ],

    dashboard: {
      kpis: [
        { label: 'שיעורים היום', table: 'lessons', count: true, period: 'today' },
        { label: 'התקיימו החודש', table: 'lessons', count: { status: 'התקיים' }, period: 'month' },
        { label: 'הכנסות החודש', table: 'payments', sum: 'amount', period: 'month' },
        { label: 'מגיע לך', table: 'payments', sum: 'amount' }
      ],
      focus: { table: 'lessons', where: { status: 'מתוכנן' }, label: 'מחכים לדיווח' },
      upcoming: { table: 'lessons', field: 'when', days: 7 }
    },

    automations: [
      { label: 'השיעורים נוצרים לבד לשבועיים קדימה, לפי היום והשעה הקבועים של כל תלמיד', status: 'פעיל' },
      { label: 'שינוי ביום, בשעה או במשך של תלמיד מעדכן לבד את השיעורים הבאים שלו', status: 'פעיל' },
      { label: 'ליד כל שיעור של היום: מה עשינו בפעם הקודמת ומה התרגיל לבית', status: 'פעיל' },
      { label: 'שיעורים והופעות באותו לו"ז, עם אזהרה כשיש חפיפה', status: 'פעיל' },
      { label: 'חישוב לבד של מי חייב: תלמידים והופעות', status: 'פעיל' },
      { label: 'מחירון עם אורכי שיעור ומחירים שאפשר לשנות', status: 'פעיל' },
      { label: 'הודעות וואטסאפ מוכנות: חיוב, הזזת שיעור ואישור תשלום', status: 'פעיל' },
      { label: 'כתיבת תווים לתופים: ציור, ניגון ושליחה כתמונה', status: 'פעיל' }
    ],

    publicForms: [],

    // נתונים מומצאים להדגמה בלבד
    samples: {
      students: [
        { id: 's1', name: 'דניאל שקד', phone: '050-0000001', parent: 'ענת שקד', parent_phone: '050-0000002', level: 'ביניים', day: TODAY, time: '16:00', duration: HOUR },
        { id: 's2', name: 'אלון ורד', parent: 'גיא ורד', parent_phone: '050-0000003', level: 'מתחיל', day: TODAY, time: '17:15', duration: HOUR },
        { id: 's3', name: 'תמר גל', phone: '050-0000004', level: 'מתקדם', day: TODAY, time: '18:30', duration: HOUR, travel: 30 },
        { id: 's4', name: 'יונתן סלע', parent: 'הדס סלע', parent_phone: '050-0000005', level: 'מתחיל', day: TOMORROW, time: '16:00', duration: HOUR },
        { id: 's5', name: 'רועי אשל', phone: '050-0000006', level: 'ביניים', day: TOMORROW, time: '17:30', duration: HOUR, price: 180, notes: 'מחיר מיוחד, תלמיד ותיק' },
        { id: 's6', name: 'נגה ברוש', phone: '050-0000007', level: 'מתקדם', day: OTHER, time: '19:00', duration: HOUR }
      ],
      lessons: [
        { id: 'l1', student: 's1', when: '-7d 16:00', duration: HOUR, status: 'התקיים', did: 'מקצב רוק בסיסי עם פיל על הטומים. עבדנו על ספירה בקול', homework: 'מקצב רוק 10 דקות ביום, מטרונום 80', sheet: 'n1' },
        { id: 'l2', student: 's2', when: '-7d 17:15', duration: HOUR, status: 'התקיים', did: 'החזקת מקלות, רבעים ושמיניות על הסנר', homework: 'שמיניות על כרית תרגול, 5 דקות ביום' },
        { id: 'l3', student: 's3', when: '-7d 18:30', duration: HOUR, status: 'התקיים', did: 'שאפל בהי-האט', homework: 'שאפל איטי במטרונום 70, רק ידיים', sheet: 'n2' },
        { id: 'l4', student: 's4', when: '-6d 16:00', duration: HOUR, status: 'התקיים', did: 'הכרת התופים, רבעים על הבס', homework: 'למחוא כפיים בקצב עם שיר שאוהבים' },
        { id: 'l5', student: 's5', when: '-6d 17:30', duration: HOUR, status: 'בוטל', did: '', homework: '' },
        { id: 'l6', student: 's6', when: '-4d 19:00', duration: HOUR, status: 'התקיים', did: 'מעברים בין שירים ודינמיקה', homework: 'לנגן את כל השירים עם ההקלטות' },
        { id: 'l7', student: 's1', when: '-14d 16:00', duration: HOUR, status: 'התקיים', did: 'שיעור ראשון, היכרות', homework: '' },
        { id: 'l8', student: 's5', when: '-1d 17:30', duration: HOUR, status: 'מתוכנן', did: '', homework: '' }
      ],
      gigs: [
        { id: 'g1', name: 'חזרה להופעה', kind: 'חזרה', when: 'today 20:30', hours: 2, place: 'חדר חזרות', status: 'מתוכננת' },
        { id: 'g2', name: 'מועדון, ערב רוק', kind: 'הופעה', when: '+3d 21:00', hours: 2.5, place: 'מועדון בעיר', contact: 'אורן', phone: '050-0000008', amount: 1200, status: 'מתוכננת' },
        { id: 'g3', name: 'חתונה', kind: 'הופעה', when: '-5d 20:00', hours: 4, place: 'אולם אירועים', contact: 'ליאת', phone: '050-0000009', amount: 1800, status: 'התקיימה' },
        { id: 'g4', name: 'הקלטת תופים לשיר', kind: 'הקלטה', when: '-9d 11:00', hours: 3, place: 'אולפן', amount: 900, paid: true, status: 'התקיימה' }
      ],
      payments: [
        { id: 'p1', student: 's1', amount: 200, date: '-14d', method: 'ביט', notes: 'שיעור אחד' },
        { id: 'p2', student: 's6', amount: 200, date: '-4d', method: 'מזומן', notes: 'שיעור אחד' }
      ],
      progress: [
        { id: 'r1', student: 's1', what: 'מקצב', name: 'רוק בסיסי', status: 'שולט' },
        { id: 'r2', student: 's3', what: 'מקצב', name: 'שאפל', status: 'בעבודה', sheet: 'n2' },
        { id: 'r3', student: 's2', what: 'טכניקה', name: 'החזקת מקלות', status: 'התחלנו' }
      ],
      sheets: [
        { id: 'n1', name: 'מקצב פופ לדוגמה', style: 'פופ', level: 'מתחיל', notation: { tempo: 92, bars: 2, grid: {
          hh: 'x-x-x-x-x-x-x-x-x-x-x-x-x-x-x-X-', sd: '----x-------x-------x-------x---', bd: 'x-------x-x-----x--x--x-x-------' } } },
        { id: 'n2', name: 'תרגיל שאפל', style: 'תרגיל טכני', level: 'ביניים' }
      ]
    }
  };
})();
