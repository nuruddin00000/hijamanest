import { json, fail, required, hmacHex, safeEqual, applyCapturedPayment, supabase } from "../_lib/payment.js";

export async function onRequestPost({ request, env }) {
  try {
    required(env, ["RAZORPAY_WEBHOOK_SECRET", "SUPABASE_URL", "SUPABASE_SECRET_KEY"]);
    const raw = await request.text();
    const signature = request.headers.get("x-razorpay-signature") || "";
    const expected = await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw);
    if (!safeEqual(expected, signature.toLowerCase())) return fail("Invalid webhook signature.", 401);
    const event = JSON.parse(raw);
    if (event.event === "payment.captured") {
      const payment = event.payload?.payment?.entity;
      if (!payment?.order_id || !payment?.id || payment.currency !== "INR") return fail("Invalid payment event.");
      const rows = await supabase(env,
        "payment_transactions?razorpay_order_id=eq." + encodeURIComponent(payment.order_id) +
        "&select=id,amount_paise&limit=1");
      if (!rows?.length || Number(rows[0].amount_paise) !== Number(payment.amount))
        return fail("Payment order or amount mismatch.", 400);
      await applyCapturedPayment(env, payment.order_id, payment.id);
    }
    return json({ received: true });
  } catch (error) { return fail(error.message || "Webhook processing failed.", 500); }
}
