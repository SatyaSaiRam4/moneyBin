"""Public legal pages for the Play Store listing: /privacy, /terms, /delete-account.

Plain HTML, no login, no database. The text describes what the code actually does (see
playstore/DATA_SAFETY.md for the file-by-file sources). Env:
- ``SUPPORT_EMAIL``: contact address shown on the pages (the same one as on the Play listing).
- ``LEGAL_DEVELOPER_NAME``: who runs the app (default "the Money Bin developer").
"""

from __future__ import annotations

import html
import os

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

public = APIRouter(tags=["public"])

UPDATED = "22 December 2026"

_STYLE = """
body{margin:0;background:#f7f7f4;color:#1d2420;font:17px/1.6 -apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:28px 20px 60px}
header{border-bottom:3px solid #0f6b4f;margin-bottom:24px;padding-bottom:12px}
h1{font-size:30px;margin:0;color:#0f6b4f} h2{font-size:21px;margin:30px 0 8px}
.sub{color:#5b635e;margin:4px 0 0} li{margin:4px 0} nav a{margin-right:16px;color:#0f6b4f}
.box{background:#fff;border:1px solid #dfe5e1;border-radius:12px;padding:14px 18px;margin:14px 0}
"""


def _contact() -> str:
    email = os.getenv("SUPPORT_EMAIL", "").strip()
    if email:
        e = html.escape(email)
        return f'<a href="mailto:{e}">{e}</a>'
    return "the support email shown on Money Bin's Google Play page"


def _developer() -> str:
    return html.escape(os.getenv("LEGAL_DEVELOPER_NAME", "").strip() or "the Money Bin developer")


def _page(title: str, body: str) -> HTMLResponse:
    doc = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} · Money Bin</title>
<style>{_STYLE}</style></head><body><main>
<header><h1>{title}</h1><p class="sub">Money Bin (Android app <code>com.moneybin</code>) · last updated {UPDATED}</p>
<nav><a href="/privacy">Privacy policy</a><a href="/terms">Terms</a><a href="/delete-account">Delete your account</a></nav>
</header>{body}</main></body></html>"""
    return HTMLResponse(doc, headers={"Cache-Control": "public, max-age=3600"})


def privacy_html() -> str:
    c = _contact()
    return f"""
<p>Money Bin is a personal money tracker for India, run by {_developer()}. This page says, in plain words, what the
app collects, why, who else sees it, and how you delete it. Questions: {c}.</p>

<h2>1. What we collect</h2>
<ul>
<li><b>Your account:</b> email address, name, and (if you use them) your phone number and your Google account's
name, email and picture. Passwords are stored only as a one-way hash.</li>
<li><b>Payments you track:</b> amount, paid or received, date and time, the shop or person's name, UPI ID,
bank reference, bank name, the last 4 digits of the account, balance (if the alert shows it), plus categories,
notes, people, loans, dues, budgets and goals you add.</li>
<li><b>From bank SMS (only if you allow SMS access):</b> the app reads messages <b>only from bank and business
senders</b> (DLT headers and short codes), never personal chats or messages from saved contacts, and drops OTP
messages. It reads the message <b>on your phone</b> and sends us only the payment details listed above, never the
message text. By default it reads only new messages; it reads the last 3 months only if you tap
"Add my last 3 months of bank messages".</li>
<li><b>From payment alerts (only if you turn on notification access):</b> the same payment details from alerts
of UPI, bank and wallet apps (for example PhonePe, Google Pay, Paytm, BHIM) and bank-alert emails in email apps.
Other notifications are ignored.</li>
<li><b>Contacts:</b> we do not read your contact list. If you pick a contact to name a payment, only that one
contact's name and phone number are saved, as that person in your list.</li>
<li><b>Receipt photos and voice notes (only if you add them):</b> the photo (resized, location and camera data
removed) or the short voice recording (up to 60 seconds), plus the text read from it. Text reading (OCR) happens on
your phone.</li>
<li><b>Bank statements you import:</b> the PDF/CSV is read on our server to pull out the payments. We keep the
payments and each row's text, not the file. A PDF password is never stored.</li>
<li><b>Device:</b> the phone's make and model and a random install ID, so you can see and remove your signed-in
phones. We do not store your IP address, location or advertising ID.</li>
</ul>

<h2>2. Maya and Google's AI (Gemini)</h2>
<p>Simple commands to Maya are handled by our own server. For harder questions, and only after you tap
"Yes, allow" in the app, your question (typed or spoken, as text) and the payment details needed to answer it
(amounts, dates, names, purpose and notes) are sent to Google's Gemini AI. Phone numbers, UPI IDs and long numbers
are masked first. On Google's free plan Google may use what is sent to improve its products. If you never allow
it, nothing is sent to Gemini. Chats are kept for at most 30 days (last 40 messages) and you can clear them.</p>
<p>Voice: speech is turned into text by your phone's speech service (Google's, which may work online for Telugu and
Hindi). Maya's voice is spoken by your phone. "Hey Maya" listening, if you turn it on, works fully on the phone.</p>

<h2>3. Why we use it</h2>
<p>Only to run the app for you: record your payments, show reports, remind you of dues, answer your questions,
and keep your account secure. No ads, no selling of data, no analytics or tracking tools.</p>

<h2>4. Who else sees it</h2>
<ul>
<li><b>Service providers that run the app:</b> Render (our server), Supabase (our database), Brevo (sign-in
emails), MSG91 or Twilio (sign-in SMS codes), Google (Gemini, only as described above, and Google sign-in if you use
it).</li>
<li><b>People you choose:</b> members of a group you join see your display name, your share and balances; a
settlement link you send shows that person's open loans/dues with you (no notes, UPI IDs or references) for up to
7 days, and you can cancel it.</li>
<li>We never sell your data and never share it for advertising.</li>
</ul>

<h2>5. Security</h2>
<p>All traffic uses HTTPS. Receipt photos and voice notes are encrypted on our server (AES-256-GCM). On the phone,
data waiting to upload, your session and your app-lock PIN are kept in Android's encrypted storage; fingerprint /
face unlock stays on the phone.</p>

<h2>6. How long we keep it</h2>
<p>Your data is kept while your account exists. Receipts and voice notes follow the time you choose in the app
(3, 6, 12 or 24 months, or until you delete them). Maya chats: at most 30 days.</p>

<h2>7. Your choices and rights</h2>
<ul>
<li>SMS access, notification access, microphone and Maya's AI are each optional and can be turned off any time in
the app or in Android settings. You can also add payments by hand.</li>
<li>Download all your data: Settings → Privacy → Your data → "Save a copy of all my data".</li>
<li>Delete your account: see <a href="/delete-account">Delete your account</a>.</li>
<li>Money Bin is for adults (18+). It is not meant for children.</li>
</ul>

<h2>8. Changes and contact</h2>
<p>If this policy changes we will update this page and the date above. Contact: {c}.</p>
"""


def terms_html() -> str:
    c = _contact()
    return f"""
<p>By using Money Bin you agree to these terms. Money Bin is provided by {_developer()}.</p>
<h2>1. What Money Bin is</h2>
<p>A personal record of your own money: payments, people you pay or lend to, dues, budgets and reports. It does
<b>not</b> move money, make payments, give loans, hold deposits or give financial, tax or legal advice.</p>
<h2>2. Accuracy</h2>
<p>Payments are read from bank SMS and payment alerts that your bank and apps send. Some banks or apps do not
send every alert, and alerts can be wrong or late, so Money Bin can miss or misread a payment. Check important
figures with your bank statement. Maya's AI answers can be wrong.</p>
<h2>3. Your account</h2>
<p>You must be 18 or older. Keep your sign-in safe; you are responsible for what happens in your account. Only add
information you have the right to add (for example about people you deal with).</p>
<h2>4. Fair use</h2>
<p>Do not misuse the service, attack it, or try to reach other people's data. We may limit or close accounts that
do.</p>
<h2>5. The service</h2>
<p>Money Bin is free and provided "as is". We work to keep it running and your data safe, but we cannot promise it
will never be unavailable or lose data; use "Save a copy of all my data" to keep your own backup. To the extent
the law allows, we are not liable for indirect losses from using the app.</p>
<h2>6. Ending</h2>
<p>You can stop using Money Bin and <a href="/delete-account">delete your account</a> at any time.</p>
<h2>7. Law and contact</h2>
<p>These terms are governed by the laws of India. Privacy: see the <a href="/privacy">privacy policy</a>.
Contact: {c}.</p>
"""


def delete_html() -> str:
    c = _contact()
    return f"""
<p>You can delete your Money Bin account and its data yourself, inside the app, at any time.</p>
<div class="box"><b>In the app</b><ol>
<li>Open Money Bin and sign in.</li>
<li>Go to <b>Settings → Privacy → Delete my account</b>.</li>
<li>Tap <b>"Delete my account in 7 days"</b>. You may be asked to sign in again to confirm it is you.</li>
<li>Changed your mind? Tap <b>"Stop the delete"</b> within 7 days.</li>
<li>Want it gone now? Tap <b>"Delete right now instead"</b>, type <b>DELETE</b> and tap
<b>"Delete everything now"</b>.</li>
</ol></div>
<div class="box"><b>Without the app</b><p>Email {c} from the email address of your account (or give the phone
number you sign in with) with the subject "Delete my Money Bin account". We will confirm it is your account and
delete it within 30 days.</p></div>
<h2 id="delete-some-data">Delete some of your data (keep your account)</h2>
<div class="box"><ul>
<li><b>One payment:</b> open it → <b>More</b> → <b>Delete</b>.</li>
<li><b>A person and their history:</b> People → open the person → <b>More</b> → <b>Delete</b>.</li>
<li><b>A bill photo or voice note:</b> open the payment → tap the bin icon next to the file.</li>
<li><b>Anything else:</b> email {c} saying what to delete; we do it within 30 days.</li>
</ul><p>Deleted items are removed from our server at once (backups expire within a few weeks).</p></div>
<h2>What is deleted</h2>
<p>Everything in your account: payments, people, loans and dues, budgets, goals, categories, bank accounts,
imports, receipts and voice notes, Maya chats, reminders, settlement links, your signed-in phones, your sign-in
methods and your account itself. After the 7-day wait it is erased on the server's next clean-up (normally within a
few days). Data still on your phone is removed when you uninstall the app or clear its storage.</p>
<h2>What is kept</h2>
<ul>
<li>In <b>shared groups you belonged to</b>, the other members keep their shared ledger; your place in it stays as a
name only (no email, phone or account).</li>
<li>Any copy in our hosting providers' automatic backups disappears when that backup expires (at most a few
weeks).</li>
</ul>
<p>Tip: before deleting, use <b>Settings → Privacy → Your data → "Save a copy of all my data"</b> to keep a
copy.</p>
"""


@public.get("/privacy", response_class=HTMLResponse)
def privacy_page():
    """Privacy policy (Play Store listing URL)."""
    return _page("Privacy policy", privacy_html())


@public.get("/terms", response_class=HTMLResponse)
def terms_page():
    """Terms of use."""
    return _page("Terms of use", terms_html())


@public.get("/delete-account", response_class=HTMLResponse)
def delete_account_page():
    """How to delete your account and data (Play Store "Delete account URL")."""
    return _page("Delete your Money Bin account", delete_html())
