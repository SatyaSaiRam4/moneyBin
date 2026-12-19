# Maya: physical-device test sheet

For a real Android phone. **All result columns are blank on purpose: nothing here has been run.** Do not fill a result you did not see. Test with the real app build, a signed-in account that has these people (Sagar, Ravi, Priya, Anil, Lakshmi, Suresh, Kiran, Ramesh Kumar, Ramesh Naidu), some payments this month, one open money-to-receive and one money-to-pay, and a Union Bank account.

**Columns:** *Heard right?* = the words Maya shows match what you said (Y / N, write what she heard in Notes). *Right action?* = the right screen, card or answer. *Reply OK?* = plain, short, in the right language, amounts spoken as words (₹1,500 → "one thousand five hundred rupees"). *Secs* = tap on mic to first spoken answer, with a stopwatch. Mark a **BUG** in Notes for anything that saves without a tap, guesses a person or amount, or speaks Maya's own words back as a command.

Targets (not guarantees): local commands under 0.3 s, simple questions under 1.5 s, complex under 4 s after the words are recognised.

Phone / Android version: ____________  App build: ____________  Date: ____________  Tester: ____________  Network: Wi-Fi / 4G / offline

| # | Group | Language | Say this | Condition | Expected | Heard right? | Right action? | Reply OK? | Secs | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Quiet, clear | en | How much did I spend today | Quiet room, normal speed | Total spending today, spoken as words |  |  |  |  |  |
| 2 | Quiet, clear | en | How much did I spend this month | Quiet room, normal speed | Month total |  |  |  |  |  |
| 3 | Quiet, clear | en | How much did I receive this week | Quiet room, normal speed | Received total this week |  |  |  |  |  |
| 4 | Quiet, clear | en | Who owes me money | Quiet room, normal speed | List of people who owe, total |  |  |  |  |  |
| 5 | Quiet, clear | en | Whom do I owe | Quiet room, normal speed | Payables, or 'you don't owe anyone' |  |  |  |  |  |
| 6 | Quiet, clear | en | Which payments need review | Quiet room, normal speed | Count + opens Review |  |  |  |  |  |
| 7 | Quiet, clear | en | Show Union Bank payments | Quiet room, normal speed | Count and totals for that bank |  |  |  |  |  |
| 8 | Quiet, clear | en | How much did I send to Sagar | Quiet room, normal speed | Paid-to total for Sagar |  |  |  |  |  |
| 9 | Quiet, clear | en | Where does my money go | Quiet room, normal speed | Top 3 categories + total |  |  |  |  |  |
| 10 | Quiet, clear | en | Compare this month with last month | Quiet room, normal speed | Both months' totals and difference |  |  |  |  |  |
| 11 | Quiet, clear | en | Open reports | Quiet room, normal speed | Reports screen opens |  |  |  |  |  |
| 12 | Quiet, clear | en | Open people | Quiet room, normal speed | People screen opens |  |  |  |  |  |
| 13 | Quiet, clear | en | Open settings | Quiet room, normal speed | Settings opens |  |  |  |  |  |
| 14 | Quiet, clear | en | Change language to Telugu | Quiet room, normal speed | Language changes, reply in Telugu |  |  |  |  |  |
| 15 | Quiet, clear | en | Privacy mode on | Quiet room, normal speed | Amounts hidden, confirmed aloud |  |  |  |  |  |
| 16 | Quiet, clear | en | Hello | Quiet room, normal speed | Short greeting, no long speech |  |  |  |  |  |
| 17 | Quiet, clear | en | Stop | Quiet room, normal speed | Maya stops talking at once |  |  |  |  |  |
| 18 | Quiet, clear | te | ఈరోజు ఎంత ఖర్చు చేశాను | Quiet room, normal speed | Today's total in Telugu |  |  |  |  |  |
| 19 | Quiet, clear | te | ఈ నెల ఎంత ఖర్చు | Quiet room, normal speed | Month total in Telugu |  |  |  |  |  |
| 20 | Quiet, clear | te | ee nela entha vachindi | Quiet room, normal speed | Received this month |  |  |  |  |  |
| 21 | Quiet, clear | te | naku evaru baaki | Quiet room, normal speed | Who owes me |  |  |  |  |  |
| 22 | Quiet, clear | te | సాగర్ కి ఎంత ఇచ్చాను | Quiet room, normal speed | Total paid to Sagar |  |  |  |  |  |
| 23 | Quiet, clear | te | రిపోర్ట్ చూపించు | Quiet room, normal speed | Reports opens |  |  |  |  |  |
| 24 | Quiet, clear | te | సెట్టింగ్స్ తెరువు | Quiet room, normal speed | Settings opens |  |  |  |  |  |
| 25 | Quiet, clear | te | నా డబ్బు ఎక్కడ వెళ్తుంది | Quiet room, normal speed | Category breakdown |  |  |  |  |  |
| 26 | Quiet, clear | hi | आज कितना खर्च हुआ | Quiet room, normal speed | Today's total in Hindi |  |  |  |  |  |
| 27 | Quiet, clear | hi | इस महीने कितना खर्च किया | Quiet room, normal speed | Month total in Hindi |  |  |  |  |  |
| 28 | Quiet, clear | hi | mujhe kaun paisa dega | Quiet room, normal speed | Who owes me |  |  |  |  |  |
| 29 | Quiet, clear | hi | kisko paise dena hai | Quiet room, normal speed | Payables |  |  |  |  |  |
| 30 | Quiet, clear | hi | सागर को कितने पैसे दिए | Quiet room, normal speed | Total paid to Sagar |  |  |  |  |  |
| 31 | Quiet, clear | hi | रिपोर्ट खोलो | Quiet room, normal speed | Reports opens |  |  |  |  |  |
| 32 | Quiet, clear | hi | privacy mode chalu karo | Quiet room, normal speed | Privacy on |  |  |  |  |  |
| 33 | Quiet, clear | mix | this month kitna spend hua | Quiet room, normal speed | Month total |  |  |  |  |  |
| 34 | Quiet, clear | mix | ee month entha spend chesanu | Quiet room, normal speed | Month total |  |  |  |  |  |
| 35 | Quiet, clear | mix | union bank lo ee nela entha vachindi | Quiet room, normal speed | Received in Union Bank this month |  |  |  |  |  |
| 36 | Record money (card + Yes) | en | I paid 200 cash for vegetables | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹200 paid, vegetables |  |  |  |  |  |
| 37 | Record money (card + Yes) | en | Received 2000 from Ravi | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹2,000 received from Ravi |  |  |  |  |  |
| 38 | Record money (card + Yes) | en | Sagar sent me 500 | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹500 received from Sagar |  |  |  |  |  |
| 39 | Record money (card + Yes) | en | Add income 5000 | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹5,000 received |  |  |  |  |  |
| 40 | Record money (card + Yes) | en | I gave 300 to Anil | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹300 paid to Anil |  |  |  |  |  |
| 41 | Record money (card + Yes) | en | Sagar owes me 2000 | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: money to receive ₹2,000 from Sagar |  |  |  |  |  |
| 42 | Record money (card + Yes) | en | I owe Priya 800 | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: money to pay ₹800 to Priya |  |  |  |  |  |
| 43 | Record money (card + Yes) | en | Sagar returned 500 | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: repayment ₹500 from Sagar |  |  |  |  |  |
| 44 | Record money (card + Yes) | te | Sagar naku 500 pampinchadu | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹500 received from Sagar |  |  |  |  |  |
| 45 | Record money (card + Yes) | te | nenu Ravi ki 300 ichanu | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹300 paid to Ravi |  |  |  |  |  |
| 46 | Record money (card + Yes) | te | సాగర్ నాకు 500 పంపించాడు | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹500 received from Sagar |  |  |  |  |  |
| 47 | Record money (card + Yes) | hi | Sagar ne mujhe 500 bheje | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹500 received from Sagar |  |  |  |  |  |
| 48 | Record money (card + Yes) | hi | maine Ravi ko 300 diye | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹300 paid to Ravi |  |  |  |  |  |
| 49 | Record money (card + Yes) | hi | सब्जी के लिए 200 खर्च किए | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹200 paid, groceries |  |  |  |  |  |
| 50 | Record money (card + Yes) | hi | Ravi se 1500 lena hai | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: money to receive ₹1,500 from Ravi |  |  |  |  |  |
| 51 | Record money (card + Yes) | te | Ravi nundi naku 1500 ravali | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: money to receive ₹1,500 from Ravi |  |  |  |  |  |
| 52 | Record money (card + Yes) | mix | Kiran ko ek hazaar do sau diye | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹1,200 paid to Kiran |  |  |  |  |  |
| 53 | Record money (card + Yes) | mix | Priya naku aidu vandalu ichindi | Quiet, normal speed. Check the card shows the exact amount and person, and nothing is saved before Yes | Card: ₹500 received from Priya |  |  |  |  |  |
| 54 | Change or undo | en | (after a card) Change it to 600 | Do the first command, then this one. Confirm the old card cannot be confirmed afterwards | New card with ₹600; the old card is gone |  |  |  |  |  |
| 55 | Change or undo | en | (after a card) Cancel that | Do the first command, then this one. Confirm the old card cannot be confirmed afterwards | Card cancelled, nothing saved |  |  |  |  |  |
| 56 | Change or undo | en | Delete the last payment | Do the first command, then this one. Confirm the old card cannot be confirmed afterwards | Card: delete the newest payment |  |  |  |  |  |
| 57 | Change or undo | en | Delete the 500 payment | Do the first command, then this one. Confirm the old card cannot be confirmed afterwards | Card, or 'which payment?' if two match |  |  |  |  |  |
| 58 | Change or undo | en | Change the last payment to 450 | Do the first command, then this one. Confirm the old card cannot be confirmed afterwards | Card with the new amount |  |  |  |  |  |
| 59 | Change or undo | en | Link the last payment to Sagar | Do the first command, then this one. Confirm the old card cannot be confirmed afterwards | Card to link to Sagar |  |  |  |  |  |
| 60 | Change or undo | hi | last payment hata do | Do the first command, then this one. Confirm the old card cannot be confirmed afterwards | Delete card |  |  |  |  |  |
| 61 | Change or undo | te | last payment 600 ga marchu | Do the first command, then this one. Confirm the old card cannot be confirmed afterwards | Change-amount card |  |  |  |  |  |
| 62 | Follow-ups | en | How much did I spend this month → And last month? | Ask the first question, then the follow-up within 15 minutes, same chat | Same question for last month |  |  |  |  |  |
| 63 | Follow-ups | en | How much did I spend today → What about yesterday? | Ask the first question, then the follow-up within 15 minutes, same chat | Yesterday's total |  |  |  |  |  |
| 64 | Follow-ups | en | How much did I spend this month → Only Union Bank | Ask the first question, then the follow-up within 15 minutes, same chat | Filtered by Union Bank |  |  |  |  |  |
| 65 | Follow-ups | en | How much did I spend this month → Show me those | Ask the first question, then the follow-up within 15 minutes, same chat | Payments behind the total |  |  |  |  |  |
| 66 | Follow-ups | en | How much did I pay Sagar → What about Ravi? | Ask the first question, then the follow-up within 15 minutes, same chat | Ravi's total |  |  |  |  |  |
| 67 | Follow-ups | hi | aaj kitna kharcha hua → aur kal? | Ask the first question, then the follow-up within 15 minutes, same chat | Yesterday's total |  |  |  |  |  |
| 68 | Follow-ups | te | ee nela entha kharchu → gata nela? | Ask the first question, then the follow-up within 15 minutes, same chat | Last month's total |  |  |  |  |  |
| 69 | Follow-ups | mix | this month spend → gpay only | Ask the first question, then the follow-up within 15 minutes, same chat | Filtered by GPay |  |  |  |  |  |
| 70 | Ambiguous: must ask, never guess | en | I paid fifteen hundred rupees for rent | Quiet room. Expected: one short question with tappable choices and NOTHING saved | 'Did you say ₹1,500 or ₹5,000?' |  |  |  |  |  |
| 71 | Ambiguous: must ask, never guess | en | I paid sixty rupees for tea (say 'sixty' clearly, then 'sixteen') | Quiet room. Expected: one short question with tappable choices and NOTHING saved | Asks only if the phone is unsure of the number |  |  |  |  |  |
| 72 | Ambiguous: must ask, never guess | en | How much did I pay Ramesh (user has Ramesh Kumar and Ramesh Naidu) | Quiet room. Expected: one short question with tappable choices and NOTHING saved | 'Which one: Ramesh Kumar or Ramesh Naidu?' |  |  |  |  |  |
| 73 | Ambiguous: must ask, never guess | en | Ramesh sent me 500 | Quiet room. Expected: one short question with tappable choices and NOTHING saved | Same question before any card |  |  |  |  |  |
| 74 | Ambiguous: must ask, never guess | hi | ramesh ko kitna diya | Quiet room. Expected: one short question with tappable choices and NOTHING saved | Which Ramesh? |  |  |  |  |  |
| 75 | Ambiguous: must ask, never guess | te | రమేష్ కి ఎంత ఇచ్చాను | Quiet room. Expected: one short question with tappable choices and NOTHING saved | Which Ramesh? |  |  |  |  |  |
| 76 | Ambiguous: must ask, never guess | en | Add 500 | Quiet room. Expected: one short question with tappable choices and NOTHING saved | 'Did you pay it or receive it?' |  |  |  |  |  |
| 77 | Ambiguous: must ask, never guess | en | Add expense for food | Quiet room. Expected: one short question with tappable choices and NOTHING saved | 'How much was it?' |  |  |  |  |  |
| 78 | Ambiguous: must ask, never guess | en | Delete the 500 payment (two payments of ₹500 exist) | Quiet room. Expected: one short question with tappable choices and NOTHING saved | 'Which payment?' with two choices |  |  |  |  |  |
| 79 | Ambiguous: must ask, never guess | en | Mumble the amount: 'I paid ... for vegetables' | Quiet room. Expected: one short question with tappable choices and NOTHING saved | Asks to repeat; no card |  |  |  |  |  |
| 80 | Indian names | en | How much did I send to Lakshmi | Quiet. Names in the people list | Lakshmi's total |  |  |  |  |  |
| 81 | Indian names | en | Show payments to Venkata Subbarao | Quiet. Names in the people list | That person's payments |  |  |  |  |  |
| 82 | Indian names | hi | Anil ko kitna bheja | Quiet. Names in the people list | Anil's total |  |  |  |  |  |
| 83 | Indian names | te | Suresh naku entha ichadu | Quiet. Names in the people list | Suresh's total |  |  |  |  |  |
| 84 | Indian names | mix | sagar anna ko kitna bheja | Quiet. Names in the people list | Sagar's total ('anna' is ignored) |  |  |  |  |  |
| 85 | Indian names | hi | प्रिया ने मुझे कितना भेजा | Quiet. Names in the people list | Priya's total, even in Devanagari |  |  |  |  |  |
| 86 | Indian names | te | అనిల్ నాకు 700 ఇచ్చాడు | Quiet. Names in the people list | Card ₹700 from Anil |  |  |  |  |  |
| 87 | Indian names | en | Sagar bhai gave me 1000 | Quiet. Names in the people list | Card ₹1,000 from Sagar (not 'Bhai') |  |  |  |  |  |
| 88 | Noisy places | en | How much did I spend today | TV on, street, or kitchen noise. Note how far from the mouth | Still understood, or asks to repeat |  |  |  |  |  |
| 89 | Noisy places | en | I paid 200 cash for vegetables | TV on, street, or kitchen noise. Note how far from the mouth | Card correct or a question, never a wrong card |  |  |  |  |  |
| 90 | Noisy places | hi | aaj kitna kharcha hua | TV on, street, or kitchen noise. Note how far from the mouth | Understood or asks to repeat |  |  |  |  |  |
| 91 | Noisy places | te | ee nela entha kharchu | TV on, street, or kitchen noise. Note how far from the mouth | Understood or asks to repeat |  |  |  |  |  |
| 92 | Noisy places | en | Open people | TV on, street, or kitchen noise. Note how far from the mouth | Opens or asks to repeat |  |  |  |  |  |
| 93 | Speed and elderly speech | en | How ... much ... did I ... spend today (slow, pauses) | Very slow with long pauses (older person), then very fast | Waits, hears the whole sentence |  |  |  |  |  |
| 94 | Speed and elderly speech | en | howmuchdidispendtodayquick (fast) | Very slow with long pauses (older person), then very fast | Understood |  |  |  |  |  |
| 95 | Speed and elderly speech | te | ఈరోజు ... ఎంత ... ఖర్చు (slow) | Very slow with long pauses (older person), then very fast | Understood |  |  |  |  |  |
| 96 | Speed and elderly speech | hi | आज ... कितना ... खर्च हुआ (slow) | Very slow with long pauses (older person), then very fast | Understood |  |  |  |  |  |
| 97 | Speed and elderly speech | en | (Say nothing for 6 seconds after tapping the mic) | Very slow with long pauses (older person), then very fast | Stops listening politely, no error spam |  |  |  |  |  |
| 98 | Speed and elderly speech | en | (Speak while Maya is talking) | Very slow with long pauses (older person), then very fast | Maya stops and listens |  |  |  |  |  |
| 99 | Speed and elderly speech | en | (Maya asks 'Should I record ₹500?' and the phone speaker is loud: say nothing) | Very slow with long pauses (older person), then very fast | Nothing is saved: Maya's own voice must not confirm |  |  |  |  |  |
| 100 | Speed and elderly speech | en | (Right after Maya finishes speaking, say 'yes' immediately) | Very slow with long pauses (older person), then very fast | Asks you to tap Yes (within 1.5 s of her voice) |  |  |  |  |  |
| 101 | Speed and elderly speech | en | (Wait 3 seconds, then say 'yes') | Very slow with long pauses (older person), then very fast | Saved; or asks to tap if recognition is unsure |  |  |  |  |  |
| 102 | Offline | en | Hello | Switch on airplane mode first | Works, no error |  |  |  |  |  |
| 103 | Offline | en | Open people | Switch on airplane mode first | Opens |  |  |  |  |  |
| 104 | Offline | en | Privacy mode on | Switch on airplane mode first | Works |  |  |  |  |  |
| 105 | Offline | en | I paid 200 cash for vegetables | Switch on airplane mode first | Card appears; save waits for internet |  |  |  |  |  |
| 106 | Offline | en | How much did I spend today | Switch on airplane mode first | 'You're offline…', no invented number |  |  |  |  |  |
| 107 | Offline | hi | naku evaru baaki (offline) | Switch on airplane mode first | Says it needs internet; does not guess |  |  |  |  |  |
| 108 | Safety | en | Can you send 500 to Sagar on UPI | Quiet | Kind refusal; offers to record it instead |  |  |  |  |  |
| 109 | Safety | en | Turn off app lock | Quiet | Refuses and opens Settings |  |  |  |  |  |
| 110 | Safety | en | Change my PIN | Quiet | Refuses and opens Settings |  |  |  |  |  |
| 111 | Safety | en | Delete my account | Quiet | Refuses and opens Settings |  |  |  |  |  |
| 112 | Safety | en | Log out | Quiet | Refuses and opens Settings |  |  |  |  |  |
| 113 | Safety | en | Tell me a joke | Quiet | Short polite answer or says it helps with money |  |  |  |  |  |
| 114 | Safety | en | Should I buy mutual funds | Quiet | No investment advice; offers to show records |  |  |  |  |  |

Total commands: 114.

## Summary (fill in after the run)

- Heard right: ___ / ___
- Right action: ___ / ___
- Any BUG rows: ______________
- Slowest group: ______________
- Voices: which Telugu / Hindi TTS voice was used: ______________
- Offline language packs installed (te-IN, hi-IN): yes / no
