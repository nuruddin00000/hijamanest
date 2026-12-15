/* HijamaNest web-push subscription (vibration cancellation alerts). */
(function () {
var FN = "https://zeiwacrbicaolvmfehkn.supabase.co/functions/v1/push-cancellation-alert";
function keyBytes(base64) {
var padding = "=".repeat((4 - (base64.length % 4)) % 4);
var raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
var bytes = new Uint8Array(raw.length);
for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
return bytes;
}
function supported() {
return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}
async function subscribe() {
if (!supported() || Notification.permission !== "granted") return null;
if (typeof sb === "undefined") return null;
var sessionResult = await sb.auth.getSession();
var session = sessionResult && sessionResult.data && sessionResult.data.session;
if (!session) return null;
var registration = await navigator.serviceWorker.ready; try { await registration.update(); } catch (e) {} if (registration.installing || registration.waiting) await new Promise(function (resolve) { setTimeout(resolve, 1500); });
var subscription = await registration.pushManager.getSubscription();
if (!subscription) {
var response = await fetch(FN + "?action=public-key");
if (!response.ok) throw new Error("public key unavailable");
var data = await response.json();
subscription = await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey)});
}
var json = subscription.toJSON();
var claim = await sb.rpc("claim_push_subscription", {p_endpoint: json.endpoint, p_p256dh: json.keys.p256dh, p_auth: json.keys.auth, p_user_agent: navigator.userAgent.slice(0, 300)});
if (claim.error) throw claim.error;
return subscription;
}
function trySubscribe() { subscribe().catch(function () {}); }
if (typeof sb !== "undefined" && sb.auth && sb.auth.onAuthStateChange) {
sb.auth.onAuthStateChange(function () { setTimeout(trySubscribe, 0); });
}
document.addEventListener("click", function (event) {
if (event.target.closest && event.target.closest("#hnEnableNotifications")) {
setTimeout(trySubscribe, 800);
setTimeout(trySubscribe, 2500);
}
});
if (navigator.serviceWorker) {
navigator.serviceWorker.addEventListener("message", function (event) {
if (event.data && event.data.type === "HIJAMANEST_PUSH_RESUBSCRIBED") trySubscribe();
});
}
trySubscribe();
if (new URLSearchParams(location.search).get("push_test") === "1" || window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
var button = document.createElement("button");
button.textContent = "Test vibration notification";
button.style.cssText = "position:fixed;left:16px;right:16px;bottom:16px;z-index:99999;padding:16px;border:0;border-radius:14px;background:#0f766e;color:#fff;font-size:17px;font-weight:700;box-shadow:0 8px 30px rgba(0,0,0,.35)";
button.addEventListener("click", async function () {
button.disabled = true;
try {
if (!supported()) throw new Error("Push notifications are not supported in this browser. On iPhone, add HijamaNest to the Home Screen first, then open it from there.");
var permission = Notification.permission;
if (permission === "default") permission = await Notification.requestPermission();
if (permission !== "granted") throw new Error("Notifications are blocked. Allow notifications for HijamaNest in your phone/browser settings, then try again.");
var subscription = await subscribe();
if (!subscription) throw new Error("Please sign in to HijamaNest first, then tap this test button again.");
var sessionResult = await sb.auth.getSession();
var token = sessionResult.data.session.access_token;
var response = await fetch(FN, {method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer " + token}, body: JSON.stringify({action: "test"})});
var result = await response.json().catch(function () { return {}; });
if (!response.ok || !result.sent) throw new Error("Test could not be sent. Please try again.");
alert("Test sent. Your phone should vibrate now.");
} catch (error) {
alert(error.message || "Test failed.");
} finally { button.disabled = false; }
});
document.body.appendChild(button);
}
})();
