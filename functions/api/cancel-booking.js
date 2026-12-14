import { json, fail, required, supabase, getUser } from "../_lib/payment.js";

export async function onRequestPost({ request, env }) {
  try {
    required(env, ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SECRET_KEY"]);
    const user = await getUser(request, env);
    if (!user?.id) return fail("Please sign in to cancel your booking.", 401);
    const body = await request.json();
    const bookingId = String(body.booking_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(bookingId)) return fail("Invalid booking.", 400);

    const claim = await supabase(env, "rpc/hijamanest_claim_advance_refund", {
      method: "POST",
      body: JSON.stringify({ p_booking_id: bookingId, p_user_id: user.id })
    });
    if (!claim?.payment_id || !Number.isInteger(Number(claim.amount_paise))) {
      return fail("Could not verify the advance payment for this booking.", 409);
    }

    const auth = btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET);
    const refundResponse = await fetch(
      "https://api.razorpay.com/v1/payments/" + encodeURIComponent(claim.payment_id) + "/refund",
      {
        method: "POST",
        headers: { authorization: "Basic " + auth, "content-type": "application/json" },
        body: JSON.stringify({
          amount: Number(claim.amount_paise),
          notes: { booking_id: bookingId, customer_user_id: user.id, reason: "Customer cancelled within 24 hours" }
        })
      }
    );
    const refund = await refundResponse.json();
    if (!refundResponse.ok || !refund.id) {
      await supabase(env, "refund_transactions?booking_id=eq." + encodeURIComponent(bookingId), {
        method: "PATCH", headers: { prefer: "return=minimal" },
        body: JSON.stringify({ status: "failed" })
      });
      return fail(refund.error?.description || "Razorpay could not process the refund. Please contact HijamaNest.", 502);
    }

    await supabase(env, "refund_transactions?booking_id=eq." + encodeURIComponent(bookingId), {
      method: "PATCH", headers: { prefer: "return=minimal" },
      body: JSON.stringify({ status: "processed", razorpay_refund_id: refund.id, processed_at: new Date().toISOString() })
    });
    await supabase(env, "bookings?id=eq." + encodeURIComponent(bookingId) + "&user_id=eq." + encodeURIComponent(user.id), {
      method: "PATCH", headers: { prefer: "return=minimal" },
      body: JSON.stringify({ booking_status: "cancelled", refund_amount: Number(claim.amount_paise) / 100, refunded_at: new Date().toISOString() })
    });
    return json({ cancelled: true, refund_status: refund.status || "processed", refund_id: refund.id,
      amount: Number(claim.amount_paise) / 100, message: "Cancellation submitted and Razorpay refund initiated." });
  } catch (error) {
    return fail(error.message || "Could not cancel this booking.", 409);
  }
}
