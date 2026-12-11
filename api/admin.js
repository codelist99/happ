const { sql, setup } = require("../lib/database");
const { products } = require("../lib/products");
const { safe, token, authorized } = require("../lib/admin");
const out = (res, s, d) => res.status(s).json(d),
  clean = (v, n = 100) =>
    String(v || "")
      .trim()
      .slice(0, n),
  range = (req) => {
    const preset = clean(req.query.preset || "today"),
      now = new Date(),
      end = new Date(now),
      start = new Date(now);
    if (preset === "total") start.setUTCFullYear(2020);
    else if (preset === "current") start.setUTCDate(1);
    else if (preset === "yesterday") {
      start.setUTCDate(start.getUTCDate() - 1);
      end.setUTCDate(end.getUTCDate() - 1);
    }
    start.setUTCHours(0, 0, 0, 0);
    if (preset === "yesterday") end.setUTCHours(23, 59, 59, 999);
    else end.setTime(Date.now() + 1);
    return { start, end };
  };
module.exports = async (req, res) => {
  try {
    await setup();
    const action = clean(req.query.action);
    if (action === "login" && req.method === "POST") {
      if (!safe(req.body?.pin, process.env.HAPP_ADMIN_PIN || "127"))
        return out(res, 401, { error: "Incorrect PIN" });
      res.setHeader(
        "Set-Cookie",
        `happ_admin=${encodeURIComponent(token())}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`,
      );
      return out(res, 200, { ok: true });
    }
    if (!authorized(req))
      return out(res, 401, { error: "Admin sign-in required" });
    if (action === "logout") {
      res.setHeader(
        "Set-Cookie",
        "happ_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
      );
      return out(res, 200, { ok: true });
    }
    if (action === "spend" && req.method === "POST") {
      const amount = Number(req.body?.amount);
      if (!(amount > 0))
        return out(res, 400, { error: "Enter a valid amount" });
      await sql`INSERT INTO traffic_spend(spend_date,source,amount,notes) VALUES(${req.body.spendDate},${clean(req.body.source) || null},${amount},${clean(req.body.notes, 500) || null})`;
      return out(res, 201, { ok: true });
    }
    const { start, end } = range(req);
    if (action === "orders") {
      const q = clean(req.query.q);
      const like = "%" + q + "%";
      const rows =
        await sql`SELECT o.*,c.first_name,c.last_name,c.email,c.phone FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.created_at>=${start} AND o.created_at<=${end} AND (${q}='' OR c.email ILIKE ${like} OR CONCAT(c.first_name,' ',c.last_name) ILIKE ${like} OR o.product_name ILIKE ${like} OR COALESCE(o.transaction_id,'') ILIKE ${like}) ORDER BY o.created_at DESC LIMIT 250`;
      return out(res, 200, { items: rows });
    }
    if (action === "buyers") {
      const rows =
        await sql`SELECT c.id,c.first_name,c.last_name,c.email,c.phone,c.affiliate_id,c.created_at,COUNT(o.id) FILTER(WHERE o.status='paid')::int purchases,COALESCE(SUM(o.amount) FILTER(WHERE o.status='paid'),0) revenue,STRING_AGG(DISTINCT o.product_name,', ') FILTER(WHERE o.status='paid') products FROM customers c LEFT JOIN orders o ON o.customer_id=c.id GROUP BY c.id ORDER BY c.created_at DESC LIMIT 500`;
      return out(res, 200, { items: rows });
    }
    const [summary, offers, trend, routes, devices, spend] = await Promise.all([
      sql`SELECT COUNT(*)::int attempts,COUNT(*) FILTER(WHERE status='paid')::int approvals,COUNT(*) FILTER(WHERE status='declined')::int declines,COUNT(DISTINCT customer_id) FILTER(WHERE status='paid')::int buyers,COALESCE(SUM(amount) FILTER(WHERE status='paid'),0) revenue FROM orders WHERE created_at>=${start} AND created_at<=${end}`,
      sql`SELECT product_id,product_name,COUNT(*)::int attempts,COUNT(*) FILTER(WHERE status='paid')::int approvals,COUNT(*) FILTER(WHERE status='declined')::int declines,COALESCE(SUM(amount) FILTER(WHERE status='paid'),0) revenue FROM orders WHERE created_at>=${start} AND created_at<=${end} GROUP BY product_id,product_name ORDER BY MIN(created_at)`,
      sql`SELECT TO_CHAR(created_at AT TIME ZONE 'America/Chicago','YYYY-MM-DD') AS sale_day,COUNT(*) FILTER(WHERE status='paid')::int sales,COALESCE(SUM(amount) FILTER(WHERE status='paid'),0) revenue FROM orders WHERE created_at>=${start} AND created_at<=${end} GROUP BY 1 ORDER BY 1`,
      sql`SELECT path,COUNT(*)::int views,COUNT(DISTINCT session_id)::int visitors FROM traffic_events WHERE event_type='page_view' AND created_at>=${start} AND created_at<=${end} GROUP BY path ORDER BY views DESC`,
      sql`SELECT device,COUNT(DISTINCT session_id)::int visitors FROM traffic_events WHERE event_type='page_view' AND created_at>=${start} AND created_at<=${end} GROUP BY device`,
      sql`SELECT COALESCE(SUM(amount),0) total FROM traffic_spend WHERE spend_date>=${start.toISOString().slice(0, 10)} AND spend_date<=${end.toISOString().slice(0, 10)}`,
    ]);
    const s = summary[0],
      front = offers.find((x) => x.product_id === "front"),
      visitors = routes.reduce((n, x) => n + Number(x.visitors), 0),
      cost = Number(spend[0].total);
    return out(res, 200, {
      updatedAt: new Date(),
      summary: {
        ...s,
        visitors,
        frontSales: Number(front?.approvals || 0),
        averageOrderValue: Number(s.buyers)
          ? Number(s.revenue) / Number(s.buyers)
          : 0,
        conversionRate: visitors ? (Number(s.buyers) / visitors) * 100 : 0,
        trafficSpend: cost,
        profit: Number(s.revenue) - cost,
      },
      offers,
      trend,
      routes,
      devices,
      products: Object.values(products),
    });
  } catch (e) {
    console.error(e);
    return out(res, 500, { error: "Unable to load admin data" });
  }
};
