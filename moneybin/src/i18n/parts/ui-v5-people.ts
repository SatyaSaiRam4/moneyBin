/**
 * People v5: the person page (one merged history), "To get / To give" wording, Regular payments.
 * Each row is [English, Telugu, Hindi]. Keys here override older base keys (parts win), which is how the
 * plain-English glossary is applied everywhere without touching the old tables:
 *   "They owe me" -> To get · "I owe" -> To give · repayment -> paid back · never "obligation / settle".
 */
type Row = readonly [en: string, te: string, hi: string];

const ROWS = {
  // ---- People list
  'up.filter.owe': ['To get', 'రావాలి', 'मिलना है'],
  'up.filter.iowe': ['To give', 'ఇవ్వాలి', 'देना है'],
  'up.owesYou': ['{a} to get', '{a} రావాలి', '{a} मिलना है'],
  'up.youOwe': ['{a} to give', '{a} ఇవ్వాలి', '{a} देना है'],
  'v5.w.get': ['to get', 'రావాలి', 'मिलना'],
  'v5.w.give': ['to give', 'ఇవ్వాలి', 'देना'],
  'up.moneyRow': ['To get and to give', 'రావాల్సినవి, ఇవ్వాల్సినవి', 'मिलना और देना'],
  'up.moneyRowSub': [
    'To get {a} · To give {b}',
    'రావాలి {a} · ఇవ్వాలి {b}',
    'मिलना {a} · देना {b}',
  ],
  'v4.mn.get': ['To get', 'రావాలి', 'मिलना है'],
  'v4.mn.owe': ['To give', 'ఇవ్వాలి', 'देना है'],
  'v4.mn.a11y': [
    'To get {a}. To give {b}. Open dues.',
    'రావాలి {a}. ఇవ్వాలి {b}. తెరవండి.',
    'मिलना {a}। देना {b}। खोलें।',
  ],
  'v4.home.owes': ['Dues', 'బాకీలు', 'बकाया'],
  'h3.act.owes': ['Dues', 'బాకీలు', 'बकाया'],
  'home.tile.owes': ['Dues', 'బాకీలు', 'बकाया'],
  'home.tile.owesSub': [
    'To get {in} · To give {out}',
    'రావాలి {in} · ఇవ్వాలి {out}',
    'मिलना {in} · देना {out}',
  ],
  'people.sub': [
    'Who will give you, and whom you will give.',
    'ఎవరు మీకివ్వాలి, మీరు ఎవరికివ్వాలి.',
    'किसे आपको देना है, आपको किसे देना है।',
  ],
  'people.guide.3': [
    'The two boxes on top show what you will get and give.',
    'పై రెండు బాక్సులు మీకు రావాల్సింది, ఇవ్వాల్సింది చూపిస్తాయి.',
    'ऊपर के दो बॉक्स में मिलना और देना दिखता है।',
  ],
  'people.owedToYou': ['To get', 'రావాలి', 'मिलना है'],
  'people.youOwe': ['To give', 'ఇవ్వాలి', 'देना है'],
  'people.owedA11y': ['To get {amount}', 'రావాలి {amount}', 'मिलना है {amount}'],
  'people.oweA11y': ['To give {amount}', 'ఇవ్వాలి {amount}', 'देना है {amount}'],
  'people.onlyLoans': [
    'Only lent or borrowed money is counted.',
    'ఇచ్చిన, తీసుకున్న అప్పులు మాత్రమే లెక్కలో ఉంటాయి.',
    'सिर्फ़ दिया-लिया उधार गिना जाता है।',
  ],
  'people.badge.owesYou': ['To get {amount}', 'రావాలి {amount}', 'मिलना है {amount}'],
  'people.badge.youOwe': ['To give {amount}', 'ఇవ్వాలి {amount}', 'देना है {amount}'],
  'people.badge.clear': ['✓ All clear', '✓ అంతా సరి', '✓ सब बराबर'],

  // ---- Person page: one sentence, simple words
  'up.p.owesYou': [
    '{n} will give you {a}',
    '{n} మీకు {a} ఇస్తారు',
    '{n} आपको {a} देंगे',
  ],
  'up.p.youOwe': [
    'You will give {n} {a}',
    'మీరు {n}కు {a} ఇవ్వాలి',
    'आपको {n} को {a} देने हैं',
  ],
  'up.p.clear': ['All clear', 'అంతా సరి', 'सब बराबर'],
  'v4.pd.clear': ['All clear', 'అంతా సరి', 'सब बराबर'],
  'v4.pd.owesYou': ['To get {a}', 'రావాలి {a}', 'मिलना है {a}'],
  'v4.pd.youOwe': ['To give {a}', 'ఇవ్వాలి {a}', 'देना है {a}'],
  'person.guide.1': [
    'The top line says who will give whom.',
    'పై లైన్‌లో ఎవరు ఎవరికి ఇవ్వాలో ఉంటుంది.',
    'ऊपर की लाइन में लिखा है किसे किसको देना है।',
  ],
  'person.owesYou': [
    '{name} will give you {amount}',
    '{name} మీకు {amount} ఇస్తారు',
    '{name} आपको {amount} देंगे',
  ],
  'person.youOwe': [
    'You will give {name} {amount}',
    'మీరు {name}కు {amount} ఇవ్వాలి',
    'आपको {name} को {amount} देने हैं',
  ],
  'person.clear': ['All clear', 'అంతా సరి', 'सब बराबर'],
  'person.onlyLoans': [
    'Only money you lent or borrowed is counted.',
    'మీరు ఇచ్చిన, తీసుకున్న అప్పులు మాత్రమే లెక్కలో ఉంటాయి.',
    'सिर्फ़ आपका दिया-लिया उधार गिना जाता है।',
  ],
  'person.diffWarn': [
    '⚠ This difference is not a loan.',
    '⚠ ఈ తేడా అప్పు కాదు.',
    '⚠ यह फ़र्क़ उधार नहीं है।',
  ],
  'person.diffWhy': [
    'Includes dinners and gifts. Only loans are counted as to get / to give.',
    'భోజనాలు, బహుమతులు కూడా ఉంటాయి. అప్పులు మాత్రమే రావాల్సినవి.',
    'खाना और तोहफ़े भी शामिल हैं। सिर्फ़ उधार गिना जाता है।',
  ],
  'person.loan.state.open': ['Still to come', 'ఇంకా రావాలి', 'अभी बाकी'],
  'person.loan.a11yIn': [
    'They will give you {left} of {total}. {state}. Tap to change.',
    'వారు మీకు {total}లో {left} ఇవ్వాలి. {state}. మార్చడానికి నొక్కండి.',
    'वे आपको {total} में से {left} देंगे। {state}। बदलने के लिए दबाइए।',
  ],
  'person.loan.a11yOut': [
    'You will give {left} of {total}. {state}. Tap to change.',
    'మీరు {total}లో {left} ఇవ్వాలి. {state}. మార్చడానికి నొక్కండి.',
    'आपको {total} में से {left} देने हैं। {state}। बदलने के लिए दबाइए।',
  ],
  'person.loanSheet.forgiveBody': [
    'It will not be counted any more. You can open it again later.',
    'ఇది ఇక లెక్కలో ఉండదు. తర్వాత మళ్ళీ తెరవవచ్చు.',
    'इसे अब नहीं गिना जाएगा। बाद में फिर खोल सकते हैं।',
  ],
  'person.pageGot': ['Got', 'వచ్చింది', 'मिला'],
  'v5.p.period': ['Got {g} · Paid {p}', 'వచ్చింది {g} · ఇచ్చింది {p}', 'मिला {g} · दिया {p}'],
  'v5.p.requestMsg': [
    'Hi {n}, please send me {a}.',
    'హాయ్ {n}, దయచేసి నాకు {a} పంపండి.',
    'हाय {n}, कृपया मुझे {a} भेज दीजिए।',
  ],

  // ---- Person page: period, filters, rows
  'v5.chip.month': ['This month', 'ఈ నెల', 'इस महीने'],
  'v5.chip.lastMonth': ['Last month', 'గత నెల', 'पिछला महीना'],
  'v5.chip.year': ['This year', 'ఈ సంవత్సరం', 'इस साल'],
  'v5.chip.all': ['All', 'అన్నీ', 'सब'],
  'v5.chip.pick': ['Pick month', 'నెల ఎంచుకోండి', 'महीना चुनें'],
  'v5.ps.title': ['Pick a month', 'నెల ఎంచుకోండి', 'महीना चुनें'],
  'v5.ps.wholeYear': ['Whole year {y}', 'మొత్తం {y}', 'पूरा साल {y}'],
  'v5.f.all': ['All', 'అన్నీ', 'सब'],
  'v5.f.got': ['Got', 'వచ్చింది', 'मिला'],
  'v5.f.paid': ['Paid', 'ఇచ్చింది', 'दिया'],
  'v5.f.tabs': ['Show', 'చూపించు', 'दिखाएँ'],
  'v5.search': ['Search amount or note', 'మొత్తం లేదా నోట్ వెతకండి', 'रकम या नोट खोजें'],
  'v5.got': ['Got', 'వచ్చింది', 'मिला'],
  'v5.paid': ['Paid', 'ఇచ్చింది', 'दिया'],
  'v5.net': ['Net', 'తేడా', 'फ़र्क़'],
  'v5.row.a11y': ['{dir} {a}, {date}, {src}', '{dir} {a}, {date}, {src}', '{dir} {a}, {date}, {src}'],
  'v5.more.show': ['Show more', 'ఇంకా చూపించు', 'और दिखाएँ'],
  'v5.empty': ['No payments yet', 'ఇంకా పేమెంట్లు లేవు', 'अभी कोई पेमेंट नहीं'],
  'v5.empty.found': ['Nothing found', 'ఏమీ దొరకలేదు', 'कुछ नहीं मिला'],

  // ---- Person page: actions
  'v5.a.add': ['Add payment', 'పేమెంట్ చేర్చు', 'पेमेंट जोड़ें'],
  'v5.a.paidBack': ['Mark as paid back', 'తిరిగి ఇచ్చారు అని రాయి', 'वापस मिला लिखें'],
  'v5.a.remind': ['Remind', 'గుర్తు చేయి', 'याद दिलाएँ'],
  'v5.a.edit': ['Edit name', 'పేరు మార్చు', 'नाम बदलें'],
  'v5.a.merge': ['Merge', 'కలుపు', 'मिलाएँ'],
  'v5.a.more': ['More', 'మరిన్ని', 'और'],
  'v5.m.title': ['More', 'మరిన్ని', 'और'],
  'v5.m.details': ['Details', 'వివరాలు', 'विवरण'],
  'v5.m.export': ['Export payments', 'పేమెంట్లు ఎగుమతి', 'पेमेंट एक्सपोर्ट'],
  'v5.m.delete': ['Delete this person', 'ఈ వ్యక్తిని తొలగించు', 'यह व्यक्ति हटाएँ'],
  'v5.back': ['Payments', 'పేమెంట్లు', 'पेमेंट'],
  'v5.e.title': ['Edit name', 'పేరు మార్చు', 'नाम बदलें'],
  'v5.e.pick': ['Pick from contacts', 'కాంటాక్ట్స్ నుండి ఎంచుకో', 'कॉन्टैक्ट से चुनें'],
  'v5.e.phoneSaved': ['Phone number saved', 'ఫోన్ నంబర్ సేవ్ అయింది', 'फ़ोन नंबर सेव हुआ'],
  'v5.e.nameSaved': ['Name saved', 'పేరు సేవ్ అయింది', 'नाम सेव हुआ'],

  // ---- Groups (inside People)
  'grp.list.getBack': ['To get', 'రావాలి', 'मिलना है'],
  'grp.list.youPay': ['To give', 'ఇవ్వాలి', 'देना है'],
  'grp.list.new': ['New group', 'కొత్త గ్రూప్', 'नया ग्रुप'],
  'grp.list.join': ['Join with a link', 'లింక్‌తో చేరండి', 'लिंक से जुड़ें'],

  // ---- A name with no person yet
  'v5.d.sub': ['Not in People yet', 'ఇంకా People లో లేరు', 'अभी People में नहीं'],
  'v5.d.add': ['Add to People', 'People లో చేర్చు', 'People में जोड़ें'],
  'v5.d.added': ['{n} added to People', '{n} People లో చేరారు', '{n} People में जुड़े'],
  'v5.d.linked': ['{c} payments linked', '{c} పేమెంట్లు కలిపాము', '{c} पेमेंट जोड़े'],

  // ---- Payment detail
  'v5.t.change': ['Change', 'మార్చు', 'बदलें'],

  // ---- To get / To give
  'mn.title': ['Dues', 'బాకీలు', 'बकाया'],
  'mn.sub': ['To get and to give.', 'రావాల్సినవి, ఇవ్వాల్సినవి.', 'मिलना और देना।'],
  'mn.tab.receive': ['To get', 'రావాలి', 'मिलना है'],
  'mn.tab.pay': ['To give', 'ఇవ్వాలి', 'देना है'],
  'mn.guide.1': [
    '"To get" is money others will give you.',
    '"రావాలి" అంటే ఇతరులు మీకు ఇవ్వాల్సిన డబ్బు.',
    '"मिलना है" यानी दूसरों से आपके पैसे।',
  ],
  'mn.guide.2': [
    '"To give" is money you will give others.',
    '"ఇవ్వాలి" అంటే మీరు ఇతరులకు ఇవ్వాల్సిన డబ్బు.',
    '"देना है" यानी आपको दूसरों को देने हैं।',
  ],
  'mn.guide.3': [
    'When a payment looks like paid back, we ask you first.',
    'పేమెంట్ తిరిగి ఇచ్చినట్లు కనిపిస్తే ముందు అడుగుతాము.',
    'पेमेंट लौटाने जैसा लगे तो पहले पूछते हैं।',
  ],
  'mn.recv.total': ['To get {amount}', 'రావాలి {amount}', 'मिलना है {amount}'],
  'mn.pay.total': ['To give {amount}', 'ఇవ్వాలి {amount}', 'देना है {amount}'],
  'mn.recv.empty.title': ['Nothing to get', 'రావాల్సినవి ఏమీ లేవు', 'कुछ मिलना नहीं है'],
  'mn.pay.empty.title': ['Nothing to give', 'ఇవ్వాల్సినవి ఏమీ లేవు', 'कुछ देना नहीं है'],
  'mn.recv.add': ['Add to get', 'రావాల్సింది చేర్చు', 'मिलना है जोड़ें'],
  'mn.pay.add': ['Add to give', 'ఇవ్వాల్సింది చేర్చు', 'देना है जोड़ें'],
  'ins.due.payable': ['To give', 'ఇవ్వాలి', 'देना है'],
  'ins.ud.foot': ['EMIs left are a guess. “To give” comes from People.', 'మిగిలిన EMIలు అంచనా. “ఇవ్వాలి” People నుండి వస్తుంది.', 'बचे EMI अंदाज़ा हैं। “देना है” People से आता है।'],
  'mn.add.titleRecv': ['Add: to get', 'చేర్చు: రావాలి', 'जोड़ें: मिलना है'],
  'mn.add.titlePay': ['Add: to give', 'చేర్చు: ఇవ్వాలి', 'जोड़ें: देना है'],
  'mn.suggest.title': ['Is this paid back?', 'ఇది తిరిగి ఇచ్చారా?', 'क्या यह वापस मिला?'],
  'mn.suggest.yes': ['Yes, count it', 'అవును, లెక్కించు', 'हाँ, गिनें'],
  'mn.entry': ['To get and to give', 'రావాల్సినవి, ఇవ్వాల్సినవి', 'मिलना और देना'],
  'mn.confirmed': ['Counted. Thank you.', 'లెక్కించాము. ధన్యవాదాలు.', 'गिन लिया। धन्यवाद।'],
  'mn.reg.open': ['Regular payments', 'రెగ్యులర్ పేమెంట్లు', 'नियमित पेमेंट'],

  // ---- Regular payments (bills + EMIs + subscriptions in one list)
  'v5.r.title': ['Regular payments', 'రెగ్యులర్ పేమెంట్లు', 'नियमित पेमेंट'],
  'v5.r.next30': ['Next 30 days', 'వచ్చే 30 రోజులు', 'अगले 30 दिन'],
  'v5.r.count': ['{n} payments', '{n} పేమెంట్లు', '{n} पेमेंट'],
  'v5.r.f.all': ['All', 'అన్నీ', 'सब'],
  'v5.r.f.bill': ['Bills', 'బిల్లులు', 'बिल'],
  'v5.r.f.emi': ['EMIs', 'EMIలు', 'EMI'],
  'v5.r.f.subscription': ['Subscriptions', 'సబ్‌స్క్రిప్షన్లు', 'सब्सक्रिप्शन'],
  'v5.r.add': ['Add', 'చేర్చు', 'जोड़ें'],
  'v5.r.found': ['Found in your payments', 'మీ పేమెంట్లలో దొరికాయి', 'आपके पेमेंट में मिले'],
  'v5.r.empty': ['No regular payments yet', 'ఇంకా రెగ్యులర్ పేమెంట్లు లేవు', 'अभी कोई नियमित पेमेंट नहीं'],
  'v5.r.due': ['Due {date}', '{date} న', '{date} को'],
  'v5.r.paused': ['Paused', 'ఆపారు', 'रुका है'],
  'v5.r.soon': ['Soon', 'త్వరలో', 'जल्द'],

  // ---- Other places that used the old words
  'welcome.point2': ['Know who will give you money', 'మీకు ఎవరు డబ్బు ఇవ్వాలో తెలుసుకోండి', 'जानें किसे आपको पैसे देने हैं'],
  'welcome3.p2': [
    'See what you will get and what you will give.',
    'మీకు రావాల్సింది, ఇవ్వాల్సింది చూడండి.',
    'देखें क्या मिलना है और क्या देना है।',
  ],
  'rep.s.expectedHint': [
    'People still have to give you this. Not in “Left over”.',
    'వీటిని ఇంకా మీకివ్వాలి. “మిగిలింది”లో లేదు.',
    'ये आपको अभी मिलने हैं। “बचा” में नहीं।',
  ],
  'maya.sugg.owe': ['Who will give me money?', 'నాకు ఎవరు ఇవ్వాలి?', 'मुझे कौन देगा?'],
  'mq.chip.owe': ['Who will give me money?', 'నాకు ఎవరు ఇవ్వాలి?', 'मुझे कौन देगा?'],
  'tip.people': [
    'Tap a name to see every payment with them.\nThe two boxes show what you will get and give.',
    'పేరు నొక్కితే వారితో అన్ని పేమెంట్లు కనిపిస్తాయి.\nపై బాక్సులు రావాల్సింది, ఇవ్వాల్సింది చూపిస్తాయి.',
    'नाम दबाइए, उनके साथ सारे पेमेंट दिखेंगे।\nऊपर के बॉक्स में मिलना और देना दिखता है।',
  ],
  'tip.person': [
    'The top line says who will give whom.\nBelow is every payment with them, month by month.',
    'పై లైన్‌లో ఎవరు ఎవరికి ఇవ్వాలో ఉంటుంది.\nకింద వారితో అన్ని పేమెంట్లు నెలవారీగా ఉంటాయి.',
    'ऊपर की लाइन में लिखा है किसे किसको देना है।\nनीचे उनके साथ सारे पेमेंट महीने के हिसाब से हैं।',
  ],
  'tip.money2': [
    '“To get” = others will give you. “To give” = you will give others.\nIf a payment looks paid back, we ask you first.',
    '“రావాలి” = ఇతరులు మీకివ్వాలి. “ఇవ్వాలి” = మీరు ఇవ్వాలి.\nతిరిగి ఇచ్చినట్లు అనిపిస్తే ముందు అడుగుతాం.',
    '“मिलना है” = दूसरे आपको देंगे। “देना है” = आप देंगे।\nलौटाने जैसा लगे तो पहले पूछते हैं।',
  ],
  'tip.toReceive': [
    'Money other people will give you.\nExample: you lent Ravi ₹500 → he will give you ₹500.',
    'ఇతరులు మీకు ఇవ్వాల్సిన డబ్బు.\nఉదా: రవికి ₹500 అప్పిచ్చారు → అతను ₹500 ఇవ్వాలి.',
    'दूसरे आपको जो पैसे देंगे।\nउदाहरण: रवि को ₹500 उधार दिए → वह ₹500 देगा।',
  ],
  'tip.toPay': [
    'Money you will give other people.\nExample: Sita paid for your lunch ₹200 → you give ₹200.',
    'మీరు ఇతరులకు ఇవ్వాల్సిన డబ్బు.\nఉదా: సీత మీ భోజనానికి ₹200 ఇచ్చింది → మీరు ₹200 ఇవ్వాలి.',
    'आप दूसरों को जो पैसे देंगे।\nउदाहरण: सीता ने आपके लंच के ₹200 दिए → आप ₹200 देंगे।',
  ],
  'nc.notMatched': ['Not paid back', 'తిరిగి ఇచ్చింది కాదు', 'वापसी नहीं'],
  'nc.notRepayment': ['No, not that', 'కాదు', 'नहीं, ऐसा नहीं'],
  'notif.possible_repayment.title': ['Is this paid back?', 'ఇది తిరిగి ఇచ్చారా?', 'क्या यह वापस मिला?'],
  'notif.possible_repayment.body.in': [
    '{who} sent you {amount}. Count it against the {owed} they will give you?',
    '{who} మీకు {amount} పంపారు. వారు ఇవ్వాల్సిన {owed} లో లెక్కించాలా?',
    '{who} ने आपको {amount} भेजे। उनके देने वाले {owed} में गिनें?',
  ],
  'notif.possible_repayment.body.out': [
    'You paid {who} {amount}. Count it against the {owed} you will give them?',
    'మీరు {who}కి {amount} ఇచ్చారు. మీరు ఇవ్వాల్సిన {owed} లో లెక్కించాలా?',
    'आपने {who} को {amount} दिए। आपके देने वाले {owed} में गिनें?',
  ],
  'notif.collection_reminder.body': [
    '{who} will give you {amount}. {when}',
    '{who} మీకు {amount} ఇవ్వాలి. {when}',
    '{who} को आपको {amount} देने हैं। {when}',
  ],
  'notify.loanTheyOwe': [
    '{name} will give you {amount}',
    '{name} మీకు {amount} ఇవ్వాలి',
    '{name} को आपको {amount} देने हैं',
  ],
  'notify.loanYouOwe': [
    'You will give {name} {amount}',
    'మీరు {name}కు {amount} ఇవ్వాలి',
    'आपको {name} को {amount} देने हैं',
  ],
  'notify.when.overdue': [
    'Late — tap to pay or snooze',
    'ఆలస్యం — చెల్లించడానికి లేదా వాయిదాకు నొక్కండి',
    'देर — देने या टालने के लिए दबाइए',
  ],
  'pf.repayments': ['Paid back', 'తిరిగి ఇచ్చినవి', 'वापस मिले'],
  'pf.groupLine': [
    '{name}: paid {paid}, share {owed}',
    '{name}: ఇచ్చింది {paid}, వాటా {owed}',
    '{name}: दिए {paid}, हिस्सा {owed}',
  ],
  'purpose.repayment': ['Paid back', 'తిరిగి ఇచ్చారు', 'वापस किया'],
  'add.loanGivenNote': [
    '{name} will give you this money back. ({kind})',
    '{name} ఈ డబ్బు తిరిగి ఇవ్వాలి. ({kind})',
    '{name} यह पैसा लौटाएँगे। ({kind})',
  ],
  'add.loanGivenNoteNoName': [
    'They will give you this money back. ({kind})',
    'వారు ఈ డబ్బు తిరిగి ఇవ్వాలి. ({kind})',
    'वे यह पैसा लौटाएँगे। ({kind})',
  ],
  'add.loanTakenNote': [
    'You will give {name} this money back. ({kind})',
    'మీరు {name}కు ఈ డబ్బు తిరిగి ఇవ్వాలి. ({kind})',
    'आप {name} को यह पैसा लौटाएँगे। ({kind})',
  ],
  'add.loanTakenNoteNoName': [
    'You will give them this money back. ({kind})',
    'మీరు వారికి ఈ డబ్బు తిరిగి ఇవ్వాలి. ({kind})',
    'आप उन्हें यह पैसा लौटाएँगे। ({kind})',
  ],
  'add.giftNote': [
    'A gift is never counted as a loan.',
    'బహుమతి ఎప్పుడూ అప్పుగా లెక్కించబడదు.',
    'तोहफ़ा कभी उधार नहीं गिना जाता।',
  ],
  'pick.kind.help.loan_given': [
    'They will give this money back',
    'వారు ఈ డబ్బు తిరిగి ఇవ్వాలి',
    'वे यह पैसा लौटाएँगे',
  ],
  'pick.kind.help.loan_taken': [
    'You will give this money back',
    'మీరు ఈ డబ్బు తిరిగి ఇవ్వాలి',
    'आप यह पैसा लौटाएँगे',
  ],
  'pick.kind.help.repayment_received': [
    'Lowers what they will give you (oldest loan first)',
    'వారు ఇవ్వాల్సింది తగ్గిస్తుంది (పాత అప్పు ముందు)',
    'उनसे मिलने वाला कम होगा (पुराना उधार पहले)',
  ],
  'pick.kind.help.repayment_made': [
    'Lowers what you will give them (oldest loan first)',
    'మీరు ఇవ్వాల్సింది తగ్గిస్తుంది (పాత అప్పు ముందు)',
    'आपका देना कम होगा (पुराना उधार पहले)',
  ],
  'pick.kind.help.gift': [
    'Never counted as a loan',
    'అప్పుగా లెక్కించబడదు',
    'उधार नहीं गिना जाता',
  ],
  'detail.notCounted': [
    '“{status}” payments are not added to totals, budgets, or dues.',
    '“{status}” పేమెంట్లు మొత్తాలు, బడ్జెట్లు, బాకీలలో చేరవు.',
    '“{status}” पेमेंट कुल, बजट या बकाया में नहीं जुड़ते।',
  ],
  'help.faq1.q': [
    'Why is “money sent” not what someone has to give me?',
    '“పంపిన డబ్బు” అంటే ఎందుకు వారు నాకివ్వాల్సింది కాదు?',
    '“भेजा गया पैसा” सामने वाले का देना क्यों नहीं है?',
  ],
  'grp.page.evenSub': [
    'Nobody has to give you, and you give nobody.',
    'మీకు ఎవరూ ఇవ్వాల్సిందేమీ లేదు, మీరూ ఎవరికీ ఇవ్వాల్సింది లేదు.',
    'किसी को आपको कुछ देना नहीं, आपको भी किसी को नहीं।',
  ],
  'grp.bal.fewerOff': [
    'Off: each person pays back the exact person they took from.',
    'ఆఫ్: ప్రతి ఒక్కరూ ఎవరి దగ్గర తీసుకున్నారో వారికే తిరిగి ఇస్తారు.',
    'बंद: हर कोई उसी को लौटाता है जिससे लिया।',
  ],
  'grp.pay.hintFull': [
    'The full amount was {amount}. Paying part of it is fine.',
    'మొత్తం {amount} ఉండేది. కొంత మాత్రమే ఇచ్చినా సరే.',
    'पूरी रकम {amount} थी। कुछ हिस्सा देना भी ठीक है।',
  ],
  'pa.linkBody': [
    'Send {name} a private page showing the loans and what was paid back. They can say “Yes, correct” or “No” without making an account.',
    '{name}కు అప్పులు, తిరిగి ఇచ్చినవి చూపించే ఒక ప్రైవేట్ పేజీ పంపండి. ఖాతా లేకుండానే “అవును, సరే” లేదా “కాదు” అనవచ్చు.',
    '{name} को उधार और लौटाए पैसे दिखाने वाला एक निजी पेज भेजें। वे बिना अकाउंट के “हाँ, सही है” या “नहीं” कह सकते हैं।',
  ],
  'pa.shareTitle': ['Our money together', 'మన డబ్బు లెక్క', 'हमारा आपसी हिसाब'],
  'pa.shareMessage': [
    'Here are our loans and what was paid back, on MoneyTrack. Please tap “Yes, correct” or “No” (no sign-in needed, works for 7 days): {url}',
    'MoneyTrack లో మన అప్పులు, తిరిగి ఇచ్చినవి ఇక్కడ ఉన్నాయి. “అవును, సరే” లేదా “కాదు” నొక్కండి (సైన్-ఇన్ అవసరం లేదు, 7 రోజులు): {url}',
    'MoneyTrack पर हमारे उधार और लौटाए पैसे यहाँ हैं। “हाँ, सही है” या “नहीं” दबाइए (साइन-इन नहीं चाहिए, 7 दिन): {url}',
  ],
  'pa.inc.1': [
    'Name, dates and totals (paid, got, still to come)',
    'పేరు, తేదీలు, మొత్తాలు (ఇచ్చింది, వచ్చింది, ఇంకా రావాల్సింది)',
    'नाम, तारीख़ें और कुल (दिए, मिले, बाकी)',
  ],
} as const satisfies Record<string, Row>;

export type UiV5PeopleKey = keyof typeof ROWS;

const pick = (i: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(ROWS).map(([k, v]) => [k, (v as Row)[i]]),
  ) as Record<UiV5PeopleKey, string>;

export const uiV5People = { en: pick(0), te: pick(1), hi: pick(2) };
