import { json, fail, required, supabase, getUser, hmacHex, safeEqual, applyCapturedPayment } from "../_lib/payment.js";

export async function onRequestPost({ request, env }) {
  try {
    required(env, ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SECRET_KEY"]);
    const user = await getUser(request, env);
    if (!user?.id) return fail("Please sign in again.", 401);
    const body = await request.json();
    const orderId = String(body.razorpay_order_id || "");
    const paymentId = String(body.razorpay_payment_id || "");
    const signature = String(body.razorpay_signature || "");
    if (!orderId || !paymentId || !/^[a-f0-9]{64}$/i.test(signature)) return fail("Invalid payment response.");
    const expected = await hmacHex(env.RAZORPAY_KEY_SECRET, orderId + "|" + paymentId);
    if (!safeEqual(expected, signature.toLowerCase())) return fail("Payment signature verification failed.", 400);
    const rows = await supabase(env,
      "payment_transactions?razorpay_order_id=eq." + encodeURIComponent(orderId) +
      "&user_id=eq." + encodeURIComponent(user.id) + "&select=id,status,amount_paise&limit=1");
    if (!rows?.length) return fail("Payment order not found for this account.", 404);
    const auth = btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET);
    const paymentResponse = await fetch("https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId), {
      headers: { authorization: "Basic " + auth }
    });
    const payment = await paymentResponse.json();
    if (!paymentResponse.ok || payment.order_id !== orderId || Number(payment.amount) !== Number(rows[0].amount_paise) ||
        payment.currency !== "INR" || payment.status !== "captured") {
      return fail("Razorpay payment details did not match a captured order.", 400);
    }
    await applyCapturedPayment(env, orderId, paymentId);
    return json({ verified: true, message: "Payment verified successfully." });
  } catch (error) { return fail(error.message || "Could not verify payment.", 500); }
}
