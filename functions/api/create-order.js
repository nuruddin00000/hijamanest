import { json, fail, required, supabase, getUser } from "../_lib/payment.js";

export async function onRequestPost({ request, env }) {
  try {
    required(env, ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SECRET_KEY"]);
    const user = await getUser(request, env);
    if (!user?.id) return fail("Please sign in to continue.", 401);
    const body = await request.json();
    const bookingId = String(body.booking_id || "");
    const purpose = body.purpose;
    if (purpose !== "advance" && purpose !== "balance") return fail("Invalid payment purpose.");
    if (!/^[0-9a-f-]{36}$/i.test(bookingId)) return fail("Invalid booking.");
    const rows = await supabase(env,
      "bookings?id=eq." + encodeURIComponent(bookingId) + "&user_id=eq." + encodeURIComponent(user.id) +
      "&select=id,user_id,booking_status,cups_used,cup_rate,advance_amount,paid_amount&limit=1");
    const booking = rows?.[0];
    if (!booking) return fail("Booking not found.", 404);
    if (!["confirmed", "completed"].includes(booking.booking_status)) return fail("Payment is available only after HijamaNest confirms the appointment.", 409);
    const paid = Number(booking.paid_amount || 0);
    const advanceAmount = Number(booking.advance_amount || 100);
    let amount;
    if (purpose === "advance") {
      amount = Math.max(0, advanceAmount - paid);
      if (paid >= advanceAmount) return fail("Advance has already been paid.", 409);
    } else {
      if (paid < advanceAmount) return fail("Please pay the ₹100 advance first. Balance payment opens after the advance is verified.", 409);
      const cups = Number(booking.cups_used || 0), rate = Number(booking.cup_rate ?? 70);
      if (!Number.isInteger(cups) || cups < 1 || cups > 100 || !Number.isFinite(rate) || rate < 0)
        return fail("The admin must first record 1–100 cups for this bill.", 409);
      amount = Math.max(0, cups * rate - paid);
      if (amount <= 0) return fail("There is no outstanding balance.", 409);
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return fail("Invalid payment amount.", 400);
    const amountPaise = Math.round(amount * 100);
    const receipt = "hn_" + bookingId.replace(/-/g, "").slice(0, 20) + "_" + Date.now();
    const auth = btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET);
    const orderResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST", headers: { authorization: "Basic " + auth, "content-type": "application/json" },
      body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt,
        notes: { booking_id: bookingId, user_id: user.id, purpose } })
    });
    const order = await orderResponse.json();
    if (!orderResponse.ok || !order.id) return fail("Razorpay could not create the order.", 502);
    await supabase(env, "payment_transactions", {
      method: "POST", headers: { prefer: "return=minimal" },
      body: JSON.stringify({ booking_id: bookingId, user_id: user.id, purpose, amount_paise: amountPaise,
        currency: "INR", razorpay_order_id: order.id, status: "created" })
    });
    return json({ key_id: env.RAZORPAY_KEY_ID, order_id: order.id, amount: amountPaise,
      currency: "INR", booking_id: bookingId, purpose });
  } catch (error) { return fail(error.message || "Could not create payment order.", 500); }
}
