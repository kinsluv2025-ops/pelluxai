import { createElement, useEffect } from "react";

export const STRIPE_PUBLISHABLE_KEY =
  "pk_live_51U69PEFpgmZLKYJP7sWZECaZ9mtUyfSwDdI3sNjxO9zkEz28oIGLvah1fg14IzmOWYH9w1UD98vHLpe06i8DtPht0070PuDtVM";
/** $2.99 Micro credit pack buy button. */
export const MICRO_PACK_BUTTON_ID = "buy_btn_1UReqxFpgmZLKYJPpJFD5AL8";

/** Renders a Stripe buy button; client-reference-id links the payment to the user. */
export function StripeBuyButton({ buttonId, userId }: { buttonId: string; userId?: string | undefined }) {
  useEffect(() => {
    const src = "https://js.stripe.com/v3/buy-button.js";
    if (document.querySelector(`script[src="${src}"]`)) return;
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    document.body.appendChild(el);
  }, []);
  return createElement("stripe-buy-button", {
    "buy-button-id": buttonId,
    "publishable-key": STRIPE_PUBLISHABLE_KEY,
    ...(userId ? { "client-reference-id": userId } : {}),
  });
}
