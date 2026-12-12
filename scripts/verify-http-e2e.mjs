import assert from "node:assert/strict";

const baseUrl = process.env.E2E_BASE_URL || "http://localhost:3000";

async function req(method, path, cookie = "", body = undefined, headers = {}) {
  const reqHeaders = { ...headers };
  if (cookie) reqHeaders["Cookie"] = cookie;
  if (body !== undefined) reqHeaders["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const text = await res.text();
  return {
    status: res.status,
    location: res.headers.get("location") || "",
    setCookies: res.headers.getSetCookie ? res.headers.getSetCookie() : [],
    body: text,
  };
}

async function main() {
  console.log(`Verifying HTTP E2E against ${baseUrl}...`);

  const health = await req("GET", "/api/health");
  assert.equal(health.status, 200, "Health endpoint should return 200");

  // Unauthenticated access checks (including hardened utility endpoints)
  for (const protectedPath of [
    ["GET", "/api/orders"],
    ["POST", "/api/system/benchmark"],
    ["POST", "/api/demo/seed"],
  ]) {
    const [m, p] = protectedPath;
    const res = await req(m, p);
    assert.equal(res.status, 401, `${m} ${p} should reject unauthenticated access with 401`);
  }

  // Login over plain HTTP should issue session cookie without Secure attribute
  const login = await req("POST", "/api/auth/login", "", {
    email: "admin@acmecommerce.com",
    password: "password123",
  });
  assert.equal(login.status, 200, "Admin login should return 200");
  const sc = login.setCookies.find((c) => c.startsWith("storefront_session="));
  assert.ok(sc, "Login should set storefront_session cookie");
  assert.equal(sc.includes("; Secure"), false, "Plain HTTP login must not set Secure cookie flag");

  const httpsLogin = await req(
    "POST",
    "/api/auth/login",
    "",
    { email: "admin@acmecommerce.com", password: "password123" },
    { "x-forwarded-proto": "https" }
  );
  const httpsSc = httpsLogin.setCookies.find((c) => c.startsWith("storefront_session="));
  assert.ok(httpsSc?.includes("; Secure"), "HTTPS forwarded login must include Secure cookie flag");

  const cookieVal = sc.match(/^(storefront_session=[^;]+)/)[1];

  // Verify returns and finance P&L endpoints have live seeded data
  const returnsRes = await req("GET", "/api/returns", cookieVal);
  assert.equal(returnsRes.status, 200);
  const returnsJson = JSON.parse(returnsRes.body);
  assert.ok(Array.isArray(returnsJson.returns) && returnsJson.returns.length > 0, "Returns should contain seeded rows");

  const pnlRes = await req("GET", "/api/finance/pnl", cookieVal);
  assert.equal(pnlRes.status, 200);
  const pnlJson = JSON.parse(pnlRes.body);
  assert.ok(pnlJson.pnl?.revenue?.grossSalesMinor > 0, "Finance P&L should report positive gross sales");

  // Tampered OAuth state must be rejected with 400
  const oauthTamper = await req("GET", "/api/integrations/shopify/callback?code=abc&shop=test.myshopify.com&state=tampered");
  assert.equal(oauthTamper.status, 400, "Tampered Shopify OAuth state must return 400");

  // Protected workspace pages render 200
  for (const pagePath of ["/acme-commerce/today", "/acme-commerce/returns", "/acme-commerce/finance", "/acme-commerce/integrations", "/acme-commerce/marketing"]) {
    const res = await req("GET", pagePath, cookieVal);
    assert.equal(res.status, 200, `Authenticated GET ${pagePath} should return 200`);
  }

  // RBAC enforcement for support role over HTTP
  const supportLogin = await req("POST", "/api/auth/login", "", {
    email: "support@acmecommerce.com",
    password: "password123",
  });
  assert.equal(supportLogin.status, 200, "Support login should return 200");
  const supportSc = supportLogin.setCookies.find((c) => c.startsWith("storefront_session="));
  assert.ok(supportSc, "Support login should set storefront_session cookie");
  const supportCookie = supportSc.match(/^(storefront_session=[^;]+)/)[1];

  const supportOrders = await req("GET", "/api/orders", supportCookie);
  assert.equal(supportOrders.status, 200, "Support role should read orders");

  const supportFinanceApi = await req("GET", "/api/finance/pnl", supportCookie);
  assert.equal(supportFinanceApi.status, 403, "Support role must receive 403 on Finance API");

  const supportAdminApi = await req("GET", "/api/admin/tenants", supportCookie);
  assert.equal(supportAdminApi.status, 403, "Support role must receive 403 on Superadmin API");

  const supportFinancePage = await req("GET", "/acme-commerce/finance", supportCookie);
  assert.equal(supportFinancePage.status, 307, "Support role must be redirected away from Finance page");
  assert.ok(
    supportFinancePage.location.includes("/acme-commerce/unauthorized"),
    `Expected redirect to /acme-commerce/unauthorized, got ${supportFinancePage.location}`
  );

  // Logout revokes jti so replaying the old session token fails with 401
  const logoutRes = await req("POST", "/api/auth/logout", supportCookie);
  assert.equal(logoutRes.status, 200, "Logout should return 200");
  const replayAfterLogout = await req("GET", "/api/orders", supportCookie);
  assert.equal(
    replayAfterLogout.status,
    401,
    "Replaying a session cookie after logout must return 401"
  );

  // Orders & Inventory readback checks
  const ordersRes = await req("GET", "/api/orders?pageSize=5", cookieVal);
  assert.equal(ordersRes.status, 200, "Orders list should return 200");
  const ordersJson = JSON.parse(ordersRes.body);
  assert.ok(Array.isArray(ordersJson.items) && ordersJson.items.length > 0, "Orders should contain seeded rows");

  const inventoryRes = await req("GET", "/api/inventory", cookieVal);
  assert.equal(inventoryRes.status, 200, "Inventory list should return 200");
  const inventoryJson = JSON.parse(inventoryRes.body);
  assert.ok(Array.isArray(inventoryJson.items) && inventoryJson.items.length > 0, "Inventory should contain seeded rows");

  // Rate limiter returns 429 with Retry-After after exceeding forgot-password quota
  const testEmail = `ratelimit-${Date.now()}@example.com`;
  const testIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  for (let i = 0; i < 5; i++) {
    const okReq = await req("POST", "/api/auth/forgot-password", "", { email: testEmail }, { "x-forwarded-for": testIp });
    assert.equal(okReq.status, 200, `Forgot-password attempt ${i + 1} within quota should succeed`);
  }
  const throttledReq = await req("POST", "/api/auth/forgot-password", "", { email: testEmail }, { "x-forwarded-for": testIp });
  assert.equal(throttledReq.status, 429, "Forgot-password beyond quota must return 429 Too Many Requests");

  // Public tracking lookup rate limit enforcement (30 req / 5 min per IP)
  const trackIp = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
  for (let i = 0; i < 30; i++) {
    const tRes = await req("GET", "/api/track?orgSlug=acme-commerce&orderNumber=NONEXISTENT", "", undefined, { "x-forwarded-for": trackIp });
    assert.equal(tRes.status, 404, `Public tracking attempt ${i + 1} within quota should return 404`);
  }
  const trackLimited = await req("GET", "/api/track?orgSlug=acme-commerce&orderNumber=NONEXISTENT", "", undefined, { "x-forwarded-for": trackIp });
  assert.equal(trackLimited.status, 429, "Public tracking beyond quota must return 429 Too Many Requests");

  console.log("All HTTP E2E checks passed!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
