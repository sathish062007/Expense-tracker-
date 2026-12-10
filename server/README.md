# Hasatz UPI Verification & Reconciliation Setup

## Why Server Verification Matters
On Android, standard `upi://pay` app-to-app intents rely on client `ActivityResult` extras returned by the consumer UPI app. Because personal P2P `upi://pay` links do not carry a cryptographic PSP signature, **production merchant settlement verification** requires a backend webhook / status API from an NPCI-compliant PSP or payment aggregator (such as **Razorpay**, **Cashfree**, **PayU**, **PhonePe PG**, or your bank PSP).

Hasatz cleanly separates:
1. **Verified (`VERIFIED`)** — Confirmed by your configured HTTPS verification backend (`POST /api/upi/verify-status`).
2. **UPI App Confirmed (`INTENT_CONFIRMED`)** — Returned via Android native `ActivityResult` with `Status=SUCCESS` and a transaction reference (`ApprovalRefNo` / `txnRef` / `txnId`) when no backend is configured.
3. **User-Reported (`USER_REPORTED_PAID`)** — Manually confirmed by the user on the reconciliation screen (`"Payment status unknown — confirm transaction"`).

---

## Required Credentials & Setup

Set these environment variables when hosting `server/upi-verify-server.js` (or your production backend):

| Variable | Description |
| --- | --- |
| `PORT` | Port for the verification service (default `5501`) |
| `PSP_PROVIDER` | Payment provider name (`razorpay`, `cashfree`, `payu`, `custom`) |
| `PSP_KEY_ID` | Merchant API Key ID from your PSP dashboard |
| `PSP_KEY_SECRET` | Merchant API Secret used to query order/payment status |
| `PSP_WEBHOOK_SECRET` | HMAC-SHA256 secret used to verify `/api/upi/webhook` callbacks |
| `MERCHANT_VPA` | Optional merchant UPI handle if using Dynamic QR order generation |

### Connecting Hasatz to Your Backend
1. Deploy `server/upi-verify-server.js` behind HTTPS (e.g., `https://api.yourdomain.com/api/upi/verify-status`).
2. In the Hasatz app, open **Settings → Scan & Pay Verification Provider**.
3. Enter your HTTPS endpoint URL and tap **Save URL**.
4. Hasatz will automatically verify settlements with your backend upon returning from any UPI app.
