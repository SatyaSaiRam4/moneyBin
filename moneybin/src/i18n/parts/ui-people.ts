/**
 * "Simple white" redesign strings: People chat list, person page, Payments list, Shopping tab, Maya chat.
 * Each row is [English, Telugu, Hindi] so the three languages never drift apart.
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // ---- People list
  'up.filter.all': ['All', 'అందరూ', 'सभी'],
  'up.filter.owe': ['They owe me', 'నాకివ్వాలి', 'मुझे देने हैं'],
  'up.filter.iowe': ['I owe', 'నేనివ్వాలి', 'मुझे देना है'],
  'up.seg.people': ['People', 'వ్యక్తులు', 'लोग'],
  'up.seg.groups': ['Groups', 'గ్రూపులు', 'ग्रुप'],
  'up.search': ['Search people', 'వ్యక్తులను వెతకండి', 'लोग खोजें'],
  'up.addFab': ['＋ Add person', '＋ వ్యక్తిని చేర్చండి', '＋ व्यक्ति जोड़ें'],
  'up.moneyRow': [
    'Money to receive and pay',
    'రావాల్సిన, ఇవ్వాల్సిన డబ్బు',
    'लेना और देना',
  ],
  'up.moneyRowSub': [
    'Owes you {a} · You owe {b}',
    'మీకు రావాలి {a} · మీరు ఇవ్వాలి {b}',
    'आपको मिलना {a} · आपको देना {b}',
  ],
  'up.needAnswer': [
    '{n} payments need your answer',
    '{n} పేమెంట్‌లకు మీ జవాబు కావాలి',
    '{n} पेमेंट के लिए आपका जवाब चाहिए',
  ],
  'up.needAnswerOne': [
    '1 payment needs your answer',
    '1 పేమెంట్‌కు మీ జవాబు కావాలి',
    '1 पेमेंट के लिए आपका जवाब चाहिए',
  ],
  'up.answer': ['Answer', 'జవాబు ఇవ్వండి', 'जवाब दें'],
  'up.owesYou': ['owes you {a}', 'మీకు {a} ఇవ్వాలి', 'आपको {a} देने हैं'],
  'up.youOwe': ['you owe {a}', 'మీరు {a} ఇవ్వాలి', 'आपको {a} देना है'],
  'up.last.got': ['Got {a} · {d}', '{a} వచ్చింది · {d}', '{a} मिला · {d}'],
  'up.last.paid': ['Sent {a} · {d}', '{a} ఇచ్చారు · {d}', '{a} भेजा · {d}'],
  'up.last.none': [
    'No payments yet',
    'ఇంకా పేమెంట్‌లు లేవు',
    'अभी कोई पेमेंट नहीं',
  ],
  'up.empty.filter': [
    'Nobody here right now.',
    'ప్రస్తుతం ఇక్కడ ఎవరూ లేరు.',
    'अभी यहाँ कोई नहीं।',
  ],

  // ---- Person page
  'up.p.owesYou': [
    '{n} owes you {a}',
    '{n} మీకు {a} ఇవ్వాలి',
    '{n} को आपको {a} देने हैं',
  ],
  'up.p.youOwe': [
    'You owe {n} {a}',
    'మీరు {n}కు {a} ఇవ్వాలి',
    'आपको {n} को {a} देना है',
  ],
  'up.p.clear': [
    'All clear with {n}',
    '{n}తో లెక్క సరిపోయింది',
    '{n} से हिसाब बराबर है',
  ],
  'up.p.request': ['Request', 'అడగండి', 'माँगें'],
  'up.p.paidBack': [
    'Mark as paid back',
    'తిరిగి ఇచ్చారని గుర్తించండి',
    'वापस मिला लिखें',
  ],
  'up.p.addPayment': ['Add payment', 'పేమెంట్ చేర్చండి', 'पेमेंट जोड़ें'],
  'up.p.requestMsg': [
    'Hi {n}, please send me {a}.',
    'హాయ్ {n}, దయచేసి నాకు {a} పంపండి.',
    'हाय {n}, कृपया मुझे {a} भेज दीजिए।',
  ],
  'up.p.moneyDetails': ['Loans and totals', 'అప్పులు, మొత్తాలు', 'उधार और कुल'],
  'up.p.details': ['Details', 'వివరాలు', 'विवरण'],
  'up.p.noChat': [
    'No payments with this person yet.',
    'ఈ వ్యక్తితో ఇంకా పేమెంట్‌లు లేవు.',
    'इस व्यक्ति के साथ अभी कोई पेमेंट नहीं।',
  ],
  'up.p.gotBubble': ['Got', 'వచ్చింది', 'मिला'],
  'up.p.paidBubble': ['Paid', 'ఇచ్చారు', 'दिया'],

  // ---- Money lists
  'up.m.total.receive': [
    'Total to receive',
    'మొత్తం రావాల్సింది',
    'कुल लेना है',
  ],
  'up.m.total.pay': ['Total to pay', 'మొత్తం ఇవ్వాల్సింది', 'कुल देना है'],
  'up.m.add': ['＋ Add', '＋ చేర్చండి', '＋ जोड़ें'],

  // ---- Payments list
  'up.pay.search': ['Search payments', 'పేమెంట్‌లను వెతకండి', 'पेमेंट खोजें'],
  'up.pay.totals': [
    'Paid {a} · Got {b}',
    'ఇచ్చింది {a} · వచ్చింది {b}',
    'दिया {a} · मिला {b}',
  ],
  'up.pay.filters': ['Filters', 'ఫిల్టర్లు', 'फ़िल्टर'],
  'up.pay.filtersN': ['Filters ({n})', 'ఫిల్టర్లు ({n})', 'फ़िल्टर ({n})'],
  'up.pay.got': ['Got', 'వచ్చింది', 'मिला'],
  'up.pay.paid': ['Paid', 'ఇచ్చారు', 'दिया'],
  'up.pay.account': ['Account', 'ఖాతా', 'खाता'],
  'up.pay.needs': ['Needs answer', 'జవాబు కావాలి', 'जवाब चाहिए'],

  // ---- Payment detail
  'up.d.more': ['More', 'మరిన్ని', 'और'],

  // ---- Shopping tab
  'up.s.inProgress': [
    'Trips in progress',
    'జరుగుతున్న షాపింగ్‌లు',
    'चल रही शॉपिंग',
  ],
  'up.s.past': ['Past trips', 'గత షాపింగ్‌లు', 'पुरानी शॉपिंग'],
  'up.s.resume': ['Continue', 'కొనసాగించండి', 'जारी रखें'],
  'up.s.pastPrices': ['Past prices', 'గత ధరలు', 'पुराने दाम'],

  // ---- Maya chat
  'up.maya.listening': ['Listening…', 'వింటోంది…', 'सुन रही हूँ…'],
  'up.maya.thinking': ['Thinking…', 'ఆలోచిస్తోంది…', 'सोच रही हूँ…'],
  'up.maya.speaking': ['Speaking…', 'మాట్లాడుతోంది…', 'बोल रही हूँ…'],
  'up.maya.yes': ['Yes', 'అవును', 'हाँ'],
  'up.maya.no': ['No', 'కాదు', 'नहीं'],
  'up.maya.change': ['Change', 'మార్చండి', 'बदलें'],
} satisfies Record<string, Row>;

export type UiPeopleKey = keyof typeof ROWS;

function col(i: 0 | 1 | 2): Record<UiPeopleKey, string> {
  const out = {} as Record<UiPeopleKey, string>;
  (Object.keys(ROWS) as UiPeopleKey[]).forEach(k => {
    out[k] = (ROWS[k] as Row)[i];
  });
  return out;
}

export const uiPeopleEn = col(0);
export const uiPeopleTe = col(1);
export const uiPeopleHi = col(2);
