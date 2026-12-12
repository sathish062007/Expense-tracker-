package com.hasatz.expense;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.hardware.fingerprint.FingerprintManager;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.content.ContextCompat;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(
    name = "HasatzUpi",
    permissions = {
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }),
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS })
    }
)
public class HasatzUpiPlugin extends Plugin {

    private static final String PREFS_NAME = "hasatz_upi_prefs";
    private static final String KEY_ACTIVE_ORDER_ID = "active_order_id";
    private static final String KEY_LAUNCHED_AT = "launched_at";
    private static final String KEY_TARGET_PACKAGE = "target_package";

    private static final Set<String> KNOWN_PSP_PACKAGES = new HashSet<>(Arrays.asList(
        "com.google.android.apps.nbu.paisa.user",
        "com.phonepe.app",
        "net.one97.paytm",
        "in.org.npci.upiapp",
        "in.amazon.mShop.android.shopping",
        "com.whatsapp",
        "com.csam.icici.bank.imobile",
        "com.sbi.lotusintouch",
        "com.axis.mobile",
        "com.freecharge.android",
        "com.mobikwik_new",
        "com.dreamplug.androidapp",
        "money.super.upi"
    ));

    private boolean awaitingUpiResult = false;
    private String activeOrderId = null;

    @PluginMethod
    public void checkCameraPermission(PluginCall call) {
        PermissionState state = getPermissionState("camera");
        JSObject ret = new JSObject();
        ret.put("state", state.toString().toLowerCase(Locale.ROOT));
        ret.put("granted", state == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestCameraPermission(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("state", "granted");
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("camera", call, "handleCameraPermissionResult");
    }

    @PermissionCallback
    private void handleCameraPermissionResult(PluginCall call) {
        PermissionState state = getPermissionState("camera");
        JSObject ret = new JSObject();
        ret.put("state", state.toString().toLowerCase(Locale.ROOT));
        ret.put("granted", state == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkContactsPermission(PluginCall call) {
        PermissionState state = getPermissionState("contacts");
        JSObject ret = new JSObject();
        ret.put("state", state.toString().toLowerCase(Locale.ROOT));
        ret.put("granted", state == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestContactsPermission(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("state", "granted");
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("contacts", call, "handleContactsPermissionResult");
    }

    @PermissionCallback
    private void handleContactsPermissionResult(PluginCall call) {
        PermissionState state = getPermissionState("contacts");
        JSObject ret = new JSObject();
        ret.put("state", state.toString().toLowerCase(Locale.ROOT));
        ret.put("granted", state == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void getDeviceContacts(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            call.reject("READ_CONTACTS permission is not granted.");
            return;
        }

        int limit = Math.min(500, Math.max(10, call.getInt("limit", 250)));
        String[] projection = new String[] {
            ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        };
        String sortOrder = ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY + " ASC";

        JSArray contacts = new JSArray();
        Set<String> seenKeys = new HashSet<>();

        try (Cursor cursor = getContext().getContentResolver().query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            projection,
            null,
            null,
            sortOrder
        )) {
            if (cursor != null) {
                int idIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID);
                int nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME_PRIMARY);
                int numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);

                while (cursor.moveToNext() && contacts.length() < limit) {
                    String contactId = idIdx >= 0 ? cursor.getString(idIdx) : "";
                    String name = nameIdx >= 0 ? cursor.getString(nameIdx) : "";
                    String rawPhone = numIdx >= 0 ? cursor.getString(numIdx) : "";
                    if (name == null) name = "";
                    if (rawPhone == null) rawPhone = "";
                    name = name.trim();
                    String digits = rawPhone.replaceAll("[^0-9+]", "");
                    if (name.isEmpty() || digits.length() < 7) continue;

                    String dedupKey = name.toLowerCase(Locale.ROOT) + "|" + digits;
                    if (seenKeys.contains(dedupKey)) continue;
                    seenKeys.add(dedupKey);

                    JSObject obj = new JSObject();
                    obj.put("id", contactId != null ? contactId : digits);
                    obj.put("name", name);
                    obj.put("phone", rawPhone.trim());
                    contacts.put(obj);
                }
            }
            JSObject ret = new JSObject();
            ret.put("contacts", contacts);
            ret.put("count", contacts.length());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to query device contacts: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            Uri uri = Uri.fromParts("package", getContext().getPackageName(), null);
            intent.setData(uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Unable to open app settings: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void getInstalledUpiApps(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setData(Uri.parse("upi://pay"));

            List<ResolveInfo> resolveInfos;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                resolveInfos = pm.queryIntentActivities(
                    intent,
                    PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY)
                );
            } else {
                resolveInfos = pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
            }

            JSArray apps = new JSArray();
            Set<String> seenPackages = new HashSet<>();

            if (resolveInfos != null) {
                for (ResolveInfo info : resolveInfos) {
                    if (info.activityInfo == null) continue;
                    String pkg = info.activityInfo.packageName;
                    if (pkg == null || seenPackages.contains(pkg)) continue;
                    seenPackages.add(pkg);

                    CharSequence labelSeq = info.loadLabel(pm);
                    String label = labelSeq != null ? labelSeq.toString().trim() : pkg;
                    Drawable iconDrawable = info.loadIcon(pm);
                    String iconDataUrl = drawableToDataUrl(iconDrawable);

                    JSObject appObj = new JSObject();
                    appObj.put("packageName", pkg);
                    appObj.put("appName", label);
                    appObj.put("iconDataUrl", iconDataUrl);
                    appObj.put("isKnownPsp", KNOWN_PSP_PACKAGES.contains(pkg));
                    apps.put(appObj);
                }
            }

            JSObject ret = new JSObject();
            ret.put("apps", apps);
            ret.put("count", apps.length());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to query installed UPI apps: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void launchUpiIntent(PluginCall call) {
        String upiUri = call.getString("upiUri", "");
        String packageName = call.getString("packageName", "");
        String orderId = call.getString("appOrderId", "");

        if (upiUri == null || !upiUri.toLowerCase(Locale.ROOT).startsWith("upi://pay?")) {
            call.reject("Invalid UPI payment URI. Expected upi://pay?...");
            return;
        }

        Uri parsed;
        try {
            parsed = Uri.parse(upiUri);
            if (!"upi".equalsIgnoreCase(parsed.getScheme()) || !"pay".equalsIgnoreCase(parsed.getHost())) {
                call.reject("Unsupported UPI URI scheme or host.");
                return;
            }
        } catch (Exception e) {
            call.reject("Malformed UPI payment URI.", e);
            return;
        }

        Intent upiIntent = new Intent(Intent.ACTION_VIEW);
        upiIntent.setData(parsed);

        if (packageName != null && !packageName.trim().isEmpty()) {
            upiIntent.setPackage(packageName.trim());
        }

        PackageManager pm = getContext().getPackageManager();
        if (upiIntent.resolveActivity(pm) == null) {
            // If specific package failed to resolve, try system UPI chooser
            if (packageName != null && !packageName.trim().isEmpty()) {
                upiIntent.setPackage(null);
            }
            if (upiIntent.resolveActivity(pm) == null) {
                call.reject("No compatible UPI payment application is installed on this device.");
                return;
            }
        }

        awaitingUpiResult = true;
        activeOrderId = orderId;
        persistPendingLaunch(orderId, packageName);

        Intent launchTarget = (packageName != null && !packageName.trim().isEmpty())
            ? upiIntent
            : Intent.createChooser(upiIntent, "Pay with UPI");

        try {
            startActivityForResult(call, launchTarget, "handleUpiActivityResult");
        } catch (Exception e) {
            awaitingUpiResult = false;
            clearPendingLaunch();
            call.reject("Unable to launch UPI application: " + e.getMessage(), e);
        }
    }

    @ActivityCallback
    private void handleUpiActivityResult(PluginCall call, ActivityResult result) {
        awaitingUpiResult = false;
        String orderId = activeOrderId;
        activeOrderId = null;
        clearPendingLaunch();

        JSObject payload = new JSObject();
        int resultCode = result != null ? result.getResultCode() : Activity.RESULT_CANCELED;
        Intent data = result != null ? result.getData() : null;

        payload.put("appOrderId", orderId != null ? orderId : "");
        payload.put("resultCode", resultCode);
        payload.put("resultOk", resultCode == Activity.RESULT_OK);

        String rawResponse = "";
        if (data != null) {
            String extraResp = data.getStringExtra("response");
            if (extraResp != null) rawResponse = extraResp;
            copyIfPresent(data, payload, "Status");
            copyIfPresent(data, payload, "status");
            copyIfPresent(data, payload, "txnId");
            copyIfPresent(data, payload, "txnRef");
            copyIfPresent(data, payload, "ApprovalRefNo");
            copyIfPresent(data, payload, "responseCode");

            android.os.Bundle extras = data.getExtras();
            if (extras != null) {
                StringBuilder synth = new StringBuilder();
                for (String key : extras.keySet()) {
                    Object valObj = extras.get(key);
                    if (valObj == null) continue;
                    String val = String.valueOf(valObj).trim();
                    if (val.isEmpty()) continue;
                    String lower = key.toLowerCase(Locale.ROOT);
                    if ("response".equals(lower) && rawResponse.isEmpty()) {
                        rawResponse = val;
                    } else if ("status".equals(lower) || "txnstatus".equals(lower)) {
                        if (!payload.has("Status")) payload.put("Status", val);
                    } else if ("txnid".equals(lower)) {
                        if (!payload.has("txnId")) payload.put("txnId", val);
                    } else if ("txnref".equals(lower)) {
                        if (!payload.has("txnRef")) payload.put("txnRef", val);
                    } else if ("approvalrefno".equals(lower)) {
                        if (!payload.has("ApprovalRefNo")) payload.put("ApprovalRefNo", val);
                    } else if ("responsecode".equals(lower)) {
                        if (!payload.has("responseCode")) payload.put("responseCode", val);
                    }
                    if (!"response".equals(lower)) {
                        if (synth.length() > 0) synth.append("&");
                        synth.append(key).append("=").append(val);
                    }
                }
                if (rawResponse.isEmpty() && synth.length() > 0) {
                    rawResponse = synth.toString();
                }
            }
        }
        payload.put("response", rawResponse);

        notifyListeners("upiPaymentResult", payload, true);
        if (call != null) {
            call.resolve(payload);
        }
    }

    @PluginMethod
    public void getPendingLaunchRecovery(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String orderId = prefs.getString(KEY_ACTIVE_ORDER_ID, "");
        long launchedAt = prefs.getLong(KEY_LAUNCHED_AT, 0L);
        String pkg = prefs.getString(KEY_TARGET_PACKAGE, "");

        JSObject ret = new JSObject();
        ret.put("hasPending", orderId != null && !orderId.isEmpty());
        ret.put("appOrderId", orderId != null ? orderId : "");
        ret.put("launchedAt", launchedAt);
        ret.put("packageName", pkg != null ? pkg : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void clearPendingLaunchRecovery(PluginCall call) {
        awaitingUpiResult = false;
        activeOrderId = null;
        clearPendingLaunch();
        call.resolve();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (awaitingUpiResult) {
            JSObject ret = new JSObject();
            ret.put("appOrderId", activeOrderId != null ? activeOrderId : "");
            ret.put("resumedAt", System.currentTimeMillis());
            notifyListeners("upiHostResumed", ret, false);
        }
    }

    private void copyIfPresent(Intent data, JSObject dest, String key) {
        String val = data.getStringExtra(key);
        if (val != null && !val.trim().isEmpty()) {
            dest.put(key, val.trim());
        }
    }

    private void persistPendingLaunch(String orderId, String pkg) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString(KEY_ACTIVE_ORDER_ID, orderId != null ? orderId : "")
            .putLong(KEY_LAUNCHED_AT, System.currentTimeMillis())
            .putString(KEY_TARGET_PACKAGE, pkg != null ? pkg : "")
            .apply();
    }

    private void clearPendingLaunch() {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().clear().apply();
    }

    private String drawableToDataUrl(Drawable drawable) {
        if (drawable == null) return "";
        try {
            Bitmap bmp;
            if (drawable instanceof BitmapDrawable && ((BitmapDrawable) drawable).getBitmap() != null) {
                Bitmap raw = ((BitmapDrawable) drawable).getBitmap();
                bmp = Bitmap.createScaledBitmap(raw, 96, 96, true);
            } else {
                bmp = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(bmp);
                drawable.setBounds(0, 0, canvas.getWidth(), canvas.getHeight());
                drawable.draw(canvas);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.PNG, 90, out);
            String b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
            return "data:image/png;base64," + b64;
        } catch (Exception ignored) {
            return "";
        }
    }

    @PluginMethod
    public void canUseBiometric(PluginCall call) {
        JSObject ret = new JSObject();
        boolean available = false;
        String mode = "none";
        String reason = "";

        try {
            Context ctx = getContext();
            KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
            boolean deviceSecure = km != null && km.isDeviceSecure();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                BiometricManager bm = ctx.getSystemService(BiometricManager.class);
                if (bm != null) {
                    int canAuth = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK);
                    if (canAuth == BiometricManager.BIOMETRIC_SUCCESS) {
                        available = true;
                        mode = "biometric";
                    } else if (deviceSecure) {
                        available = true;
                        mode = "device_credential";
                    } else {
                        reason = "No fingerprint or screen lock enrolled on device.";
                    }
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                FingerprintManager fm = (FingerprintManager) ctx.getSystemService(Context.FINGERPRINT_SERVICE);
                if (fm != null && fm.isHardwareDetected() && fm.hasEnrolledFingerprints()) {
                    available = true;
                    mode = "biometric";
                } else if (deviceSecure) {
                    available = true;
                    mode = "device_credential";
                } else {
                    reason = "Fingerprint hardware unavailable or not enrolled.";
                }
            }
        } catch (Exception e) {
            reason = e.getMessage();
        }

        ret.put("available", available);
        ret.put("mode", mode);
        ret.put("reason", reason);
        call.resolve(ret);
    }

    @PluginMethod
    public void authenticateBiometric(PluginCall call) {
        String title = call.getString("title", "Unlock HASATZ EXPENSE");
        String subtitle = call.getString("subtitle", "Verify your fingerprint to view your expenses");
        String negativeText = call.getString("negativeText", "Use Privacy PIN");

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable for biometric verification.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            activity.runOnUiThread(() -> {
                try {
                    BiometricPrompt.Builder builder = new BiometricPrompt.Builder(activity)
                        .setTitle(title)
                        .setSubtitle(subtitle);

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        builder.setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_WEAK |
                            BiometricManager.Authenticators.DEVICE_CREDENTIAL
                        );
                    } else {
                        builder.setNegativeButton(
                            negativeText,
                            ContextCompat.getMainExecutor(activity),
                            (dialog, which) -> {
                                JSObject res = new JSObject();
                                res.put("authenticated", false);
                                res.put("cancelled", true);
                                res.put("usePin", true);
                                call.resolve(res);
                            }
                        );
                    }

                    BiometricPrompt prompt = builder.build();
                    CancellationSignal cancelSignal = new CancellationSignal();
                    prompt.authenticate(
                        cancelSignal,
                        ContextCompat.getMainExecutor(activity),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                JSObject res = new JSObject();
                                res.put("authenticated", true);
                                res.put("method", "biometric");
                                call.resolve(res);
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                JSObject res = new JSObject();
                                res.put("authenticated", false);
                                res.put("cancelled", errorCode == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED
                                    || errorCode == BiometricPrompt.BIOMETRIC_ERROR_NEGATIVE_BUTTON
                                    || errorCode == BiometricPrompt.BIOMETRIC_ERROR_CANCELED);
                                res.put("error", errString != null ? errString.toString() : "Authentication cancelled");
                                call.resolve(res);
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                // Prompt stays open so the user can retry another finger
                            }
                        }
                    );
                } catch (Exception e) {
                    call.reject("Biometric prompt failed: " + e.getMessage(), e);
                }
            });
            return;
        }

        KeyguardManager km = (KeyguardManager) activity.getSystemService(Context.KEYGUARD_SERVICE);
        if (km != null && km.isDeviceSecure()) {
            Intent confirmIntent = km.createConfirmDeviceCredentialIntent(title, subtitle);
            if (confirmIntent != null) {
                startActivityForResult(call, confirmIntent, "handleDeviceCredentialResult");
                return;
            }
        }
        JSObject res = new JSObject();
        res.put("authenticated", false);
        res.put("error", "Biometric authentication is not supported on this Android version.");
        call.resolve(res);
    }

    @ActivityCallback
    private void handleDeviceCredentialResult(PluginCall call, ActivityResult result) {
        JSObject res = new JSObject();
        boolean ok = result != null && result.getResultCode() == Activity.RESULT_OK;
        res.put("authenticated", ok);
        res.put("cancelled", !ok);
        res.put("method", "device_credential");
        if (call != null) call.resolve(res);
    }
}
