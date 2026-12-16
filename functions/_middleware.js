// Permanently redirect the exact pages.dev hostname to the canonical
// domain, preserving path and query. API routes are excluded so any
// webhook or API call on pages.dev keeps working untouched.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
  if (url.hostname === "hijamanest.pages.dev" && !isApi) {
    url.protocol = "https:";
    url.hostname = "hijamanest.in";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
