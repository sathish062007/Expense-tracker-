# Hasatz Backend Setup (Auth, Email Recovery & UPI Verification)

Run the unified frontend + secure authentication + UPI verification server:

```bash
npm start
```

By default it serves the app and APIs on `http://localhost:5500`.

---

## 1. Secure Authentication & Forgot-Password Email Delivery

Hasatz uses `server/app-server.js` + `server/auth-service.js`:
- Passwords are hashed with Node `crypto.scrypt` and a unique random 16-byte salt per account (never stored in plain text).
- Sessions use HMAC-SHA256 signed tokens with `tokenVersion` revocation upon password reset.
- Password reset links use 256-bit random tokens stored strictly as SHA-256 hashes, valid for 15 minutes (`RESET_TOKEN_TTL_MINUTES`), and marked used immediately upon completion (single-use only).
- `/api/auth/forgot-password` returns a generic confirmation message for all valid email addresses to prevent email enumeration.

### Required Credentials (`.env`)

Copy `.env.example` to `.env` and fill in your credentials:

| Variable | Description |
| --- | --- |
| `PORT` | Server port (default `5500`) |
| `APP_ORIGIN` | Public origin URL placed in password-reset links (e.g. `https://app.yourdomain.com`) |
| `AUTH_SESSION_SECRET` | 32+ char random secret used to sign JWT sessions |
| `SMTP_SERVICE` / `SMTP_HOST` | SMTP provider (`gmail`, `smtp.brevo.com`, `smtp.resend.com`, etc.) |
| `SMTP_PORT` / `SMTP_SECURE` | SMTP port (`587` with `false` or `465` with `true`) |
| `SMTP_USER` / `SMTP_PASS` | SMTP username & App Password / API key |
| `SMTP_FROM` | Sender address (e.g. `HASATZ EXPENSE <no-reply@yourdomain.com>`) |
| `GOOGLE_CLIENT_ID` | Optional Google OAuth 2.0 Web Client ID for **Continue with Google** |

### Option B: Using Firebase Authentication Instead
Open `js/auth-config.js` and populate `FIREBASE_CONFIG` (`apiKey`, `authDomain`, `projectId`, `appId`). Hasatz automatically switches to Firebase Authentication v10 for email login, signup, Google Sign-In popup, and Firebase password reset emails (`?mode=resetPassword&oobCode=...`).

---

## 2. UPI Verification & Reconciliation Setup

On Android, standard `upi://pay` app-to-app intents rely on client `ActivityResult` extras returned by the consumer UPI app. Because personal P2P `upi://pay` links do not carry a cryptographic PSP signature, **production merchant settlement verification** requires a backend webhook / status API from an NPCI-compliant PSP or payment aggregator (such as **Razorpay**, **Cashfree**, **PayU**, **PhonePe PG**, or your bank PSP).

| Variable | Description |
| --- | --- |
| `PSP_PROVIDER` | Payment provider name (`razorpay`, `cashfree`, `payu`, `custom`) |
| `PSP_KEY_ID` | Merchant API Key ID from your PSP dashboard |
| `PSP_KEY_SECRET` | Merchant API Secret used to query order/payment status |
| `PSP_WEBHOOK_SECRET` | HMAC-SHA256 secret used to verify `/api/upi/webhook` callbacks |
| `MERCHANT_VPA` | Optional merchant UPI handle if using Dynamic QR order generation |
