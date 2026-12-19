"""Builds tests/fixtures/maya_holdout.json: utterances written AFTER the parser was tuned (not used for tuning),
to estimate real accuracy honestly. Same format as maya_corpus.json. Run from Backend/."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import maya_corpus_gen as G
G.rows.clear()
T, Y, MS, ME, LMS, LME, WS = G.T, G.Y, G.MS, G.ME, G.LMS, G.LME, G.WS
a, sp, rc = G.add, G.spend, G.recv
sp("en", "tell me my expenses for today", T, T)
sp("en", "how much money did I use this month", MS, ME)
sp("en", "what's the total I spent last week", G.LWS, G.LWE)
sp("hi", "aaj ka kharcha kitna hua batao", T, T)
sp("hi", "is mahine ka total kharcha", MS, ME)
sp("hi", "kal kitne rupaye kharch hue", Y, Y)
sp("te", "ee roju kharchu entha ayindi", T, T)
sp("te", "ee nela mothham entha kharchu", MS, ME)
sp("te", "ninna kharchu entha", Y, Y)
sp("mix", "aaj kitna spend kiya", T, T)
rc("en", "how much did I get today", T, T)
rc("en", "what came in yesterday", Y, Y)
rc("hi", "kal kitne paise aaye", Y, Y)
rc("hi", "is hafte kitna mila", WS, T)
rc("te", "ee nela entha vachayi", MS, ME)
rc("te", "ninna entha vachindi", Y, Y)
G.cat("en", "how much did I spend on travel last month", "Travel", LMS, LME)
G.cat("hi", "is mahine kiraya kitna gaya", "Rent", MS, ME)
G.cat("te", "ee nela rent entha ayyindi", "Rent", MS, ME)
G.cat("en", "food expenses today", "Food", T, T)
G.ptot("en", "how much did I send Kiran", "Kiran")
G.ptot("en", "how much did Lakshmi give me", "Lakshmi")
G.ptot("hi", "Anil ko kitna bheja", "Anil")
G.ptot("hi", "Suresh ne kitna diya", "Suresh")
G.ptot("te", "Priya ki entha ichanu", "Priya")
G.ptot("te", "Kiran naku entha ichadu", "Kiran")
for lg, tx, ar in [("en", "who has to pay me", {"state": "open", "direction": "receivable"}),
                   ("en", "show my pending dues", {"state": "open"}),
                   ("hi", "mujhe kis kis se paise lene hain", {"state": "open", "direction": "receivable"}),
                   ("te", "naku evaru ivvali", {"state": "open", "direction": "receivable"}),
                   ("en", "who all owe me money this week", {"state": "open", "due": "this_week", "direction": "receivable"})]:
    a(lg, tx, "who_owes", "who_owes", ar)
G.cash("en", "I bought vegetables for 250 cash", {"amount_rupees": 250, "direction": "out", "purpose": "vegetables"})
G.cash("en", "Anil paid me 400", {"amount_rupees": 400, "direction": "in", "person_name": "Anil"})
G.cash("en", "give 600 to Suresh", {"amount_rupees": 600, "direction": "out", "person_name": "Suresh"})
G.cash("en", "I received 3000 from Lakshmi today", {"amount_rupees": 3000, "direction": "in", "person_name": "Lakshmi", "date": T})
G.cash("hi", "Lakshmi ne mujhe teen hazaar bheje", {"amount_rupees": 3000, "direction": "in", "person_name": "Lakshmi"})
G.cash("hi", "maine Kiran ko 450 diye", {"amount_rupees": 450, "direction": "out", "person_name": "Kiran"})
G.cash("hi", "petrol ke liye 500 kharch kiye", {"amount_rupees": 500, "direction": "out", "purpose": "petrol"})
G.cash("te", "Anil naku 700 ichadu", {"amount_rupees": 700, "direction": "in", "person_name": "Anil"})
G.cash("te", "nenu Suresh ki 250 pampanu", {"amount_rupees": 250, "direction": "out", "person_name": "Suresh"})
G.cash("te", "అనిల్ నాకు 700 ఇచ్చాడు", {"amount_rupees": 700, "direction": "in", "person_name": "Anil"})
G.cash("mix", "Priya ko 1k bheje", {"amount_rupees": 1000, "direction": "out", "person_name": "Priya"})
G.due("en", "Lakshmi owes me 1500", {"person_name": "Lakshmi", "direction": "receivable", "amount_rupees": 1500})
G.due("en", "I owe Kiran 900", {"person_name": "Kiran", "direction": "payable", "amount_rupees": 900})
G.due("hi", "Anil ko 1000 dena hai", {"person_name": "Anil", "direction": "payable", "amount_rupees": 1000})
G.due("te", "Kiran naku 1200 ivvali", {"person_name": "Kiran", "direction": "receivable", "amount_rupees": 1200})
G.rep("en", "Lakshmi paid back 500", {"person_name": "Lakshmi", "amount_rupees": 500, "direction": "in"})
G.rep("hi", "Kiran ne 400 wapas diye", {"person_name": "Kiran", "amount_rupees": 400, "direction": "in"})
for lg, tx in [("en", "payments that need checking"), ("hi", "review wale payments kaun se hain"), ("te", "review cheyyalsina payments")]:
    a(lg, tx, "needs_review", "query_transactions", {"needs_review": True, "limit": 5})
a("en", "remove the last transaction", "delete_tx", "propose_delete_transaction", {"ref": "last"})
a("en", "set the last payment to 800", "correct_tx", "propose_correct_transaction", {"ref": "last", "amount_rupees": 800})
a("en", "show Lakshmi payments", "person_history", "query_transactions", {"person": "Lakshmi"})
a("hi", "Anil ki history dikhao", "person_history", "query_transactions", {"person": "Anil"})
G.flt("en", "show gpay payments this month", {"app": "gpay", "from": MS, "to": ME}, "list_payments")
G.flt("en", "how much spent from sbi this month", {"account": "sbi", "direction": "out", "from": MS, "to": ME})
G.flt("hi", "union bank ka is mahine ka kharcha", {"account": "union", "direction": "out", "from": MS, "to": ME})
G.flt("te", "phonepe payments ee nela chupinchu", {"app": "phonepe", "from": MS, "to": ME}, "list_payments")
for lg, tx, s in [("en", "open my budgets", "Budgets"), ("en", "go to settings", "Settings"), ("hi", "goals kholo", "Goals"),
                  ("te", "reports teruvu", "Reports"), ("en", "show the people screen", "People")]:
    a(lg, tx, "navigate" if s != "Reports" else "open_report", "open_screen", {"screen": s})
a("en", "turn on privacy mode", "privacy", None, {"on": True})
a("hi", "privacy band karo", "privacy", None, {"on": False})
a("en", "speak telugu", "language", None, {"lang": "te"})
a("en", "compare this month and last month", "compare_months", "compare_months", {"month_a": "2026-11", "month_b": "2026-12"})
a("en", "where is my money going", "spend_by_category", "spend_by_category", {"from": MS, "to": ME})
a("hi", "is mahine kitna bacha", "savings", "get_totals", {"from": MS, "to": ME})
for lg, tx in [("en", "what is the weather"), ("hi", "mujhe loan chahiye"), ("te", "ela unnav")]:
    a(lg, tx, "general", None, {})
a("en", "transfer 500 to Ravi", "payment_request", None, {})
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests", "fixtures", "maya_holdout.json")
for i, r in enumerate(G.rows, 1):
    r["id"] = f"h{i:03d}"
json.dump({"today": G.TODAY, "people": G.PEOPLE, "rows": G.rows}, open(out, "w"), ensure_ascii=False, indent=1)
print(len(G.rows))
