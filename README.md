# MoneyTrack

Personal money tracker for India: captures bank SMS and UPI-app alerts, shows who owes whom, reports, and "Maya", a voice assistant.

- **Status, features, deploy/config keys, tests, device-test checklist:** [`PROJECT_STATUS.md`](PROJECT_STATUS.md)
- App (React Native): [`moneybin/`](moneybin/README.md) · release report [`moneybin/RELEASE_REPORT.md`](moneybin/RELEASE_REPORT.md) · security review [`moneybin/SECURITY_REVIEW.md`](moneybin/SECURITY_REVIEW.md)
- Backend (FastAPI + Postgres): [`Backend/README.md`](Backend/README.md) · API: [`Backend/API_CONTRACT.md`](Backend/API_CONTRACT.md)
- Capture design (SMS, payment-app / bank-app alerts, bank e-mail alerts via notifications, shared receipts): [`docs/CAPTURE.md`](docs/CAPTURE.md) · Maya: [`docs/MAYA.md`](docs/MAYA.md), [`docs/MAYA_CAPABILITIES.md`](docs/MAYA_CAPABILITIES.md), [`docs/MAYA_DEVICE_TESTS.md`](docs/MAYA_DEVICE_TESTS.md)
- Capture design: [`docs/CAPTURE.md`](docs/CAPTURE.md) · Maya: [`docs/MAYA.md`](docs/MAYA.md), [`docs/MAYA_CAPABILITIES.md`](docs/MAYA_CAPABILITIES.md), [`docs/MAYA_DEVICE_TESTS.md`](docs/MAYA_DEVICE_TESTS.md)
- Bank coverage (which banks send SMS alerts above which amount, tracking sources, what is not verified): [`PROJECT_STATUS.md` §8a](PROJECT_STATUS.md). Payments are never dropped because of their amount; tracking cannot be 100 % automatic.
