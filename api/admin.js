const { sql, setup } = require("../lib/database");
const { products } = require("../lib/products");
const { safe, token, authorized } = require("../lib/admin");
const { refundTransaction } = require("../lib/authorize");
const send = (res, status, data) => res.status(status).json(data),
  text = (v, n = 200) =>
    String(v ?? "")
      .trim()
      .slice(0, n),
  number = (v) => Number(v || 0),
  percent = (a, b) =>
    b ? Number(((100 * number(a)) / number(b)).toFixed(1)) : 0;
function period(req) {
  const end = new Date(req.query.end || Date.now()),
    start = new Date(req.query.start || new Date().setHours(0, 0, 0, 0));
  return {
    start: isNaN(start) ? new Date(0) : start,
    end: isNaN(end) ? new Date() : end,
  };
}
const paging = (req, total, size = 50) => {
  const pages = Math.max(1, Math.ceil(total / size)),
    page = Math.min(pages, Math.max(1, number(req.query.page) || 1));
  return { page, pageSize: size, total, pages, offset: (page - 1) * size };
};
function leadCookie(req) {
  return String(req.headers.cookie || "").includes("happ_leads=ok");
}
function redact(row) {
  return {
    ...row,
    first_name: "Protected",
    last_name: "Lead",
    email: "••••••",
    phone: "••••••",
  };
}
const csvCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
module.exports = async (req, res) => {
  try {
    await setup();
    const action = text(req.query.action || "report");
    if (action === "login" && req.method === "POST") {
      if (!safe(req.body?.pin, process.env.HAPP_ADMIN_PIN || "127"))
        return send(res, 401, { error: "Incorrect PIN" });
      res.setHeader(
        "Set-Cookie",
        `happ_admin=${encodeURIComponent(token())}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`,
      );
      return send(res, 200, { ok: true });
    }
    if (!authorized(req))
      return send(res, 401, { error: "Admin sign-in required" });
    if (action === "leads/unlock" && req.method === "POST") {
      if (!safe(req.body?.pin, process.env.HAPP_LEAD_PIN || "0720"))
        return send(res, 401, { error: "Incorrect lead access PIN" });
      res.setHeader(
        "Set-Cookie",
        "happ_leads=ok; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600",
      );
      return send(res, 200, { ok: true });
    }
    if (action === "dashboard") {
      const automations =
        await sql`SELECT * FROM happ_automations ORDER BY created_at DESC`;
      return send(res, 200, {
        updatedAt: new Date(),
        stats: {},
        leads: [],
        orders: [],
        automations,
        messages: [],
      });
    }
    if (action === "automations" && req.method === "POST") {
      const b = req.body || {};
      await sql`INSERT INTO happ_automations(name,channel,delay_minutes,subject,message,enabled,trigger_event) VALUES(${text(b.name)},${text(b.channel)},${number(b.delay_minutes)},${text(b.subject) || null},${text(b.message, 10000)},${Boolean(b.enabled)},${text(b.trigger_event) || "opt_in"})`;
      return send(res, 201, { ok: true });
    }
    if (action === "email-center") {
      const buyers =
        await sql`SELECT COUNT(DISTINCT customer_id)::int buyers FROM orders WHERE status='paid'`;
      return send(res, 200, {
        configured: false,
        audiences: {
          all: buyers[0].buyers,
          leads: 0,
          buyers: buyers[0].buyers,
        },
        stats: { scheduled: 0, sent: 0, opened: 0, failed: 0 },
        activity: [],
      });
    }
    if (action === "email-sender")
      return send(res, 409, { error: "Email relay is not configured" });
    if (action === "email-send")
      return send(res, 409, { error: "Email provider is not configured" });
    if (action === "buyer-member-stats")
      return send(res, 200, { created: false });
    if (action === "leads/export") {
      if (!leadCookie(req))
        return send(res, 403, { error: "Lead access PIN required" });
      const rows = await sql`SELECT first_name,last_name,email,phone,affiliate_id,created_at FROM customers ORDER BY created_at DESC`,
        csv = [
          ["First Name", "Last Name", "Email", "Phone", "Affiliate", "Created"],
          ...rows.map((x) => [x.first_name, x.last_name, x.email, x.phone, x.affiliate_id, x.created_at]),
        ].map((row) => row.map(csvCell).join(",")).join("\r\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="happ-leads.csv"');
      return res.status(200).send("\uFEFF" + csv);
    }
    if (action === "sales/export") {
      const rows = await sql`SELECT c.first_name,c.last_name,c.email,c.phone,COUNT(o.id)::int purchases,STRING_AGG(DISTINCT o.product_name,', ') products,SUM(o.amount-o.refunded_amount) net_sales,MAX(o.created_at) last_purchase FROM customers c JOIN orders o ON o.customer_id=c.id WHERE o.status='paid' GROUP BY c.id ORDER BY MAX(o.created_at) DESC`,
        csv = [
          ["First Name", "Last Name", "Email", "Phone", "Purchases", "Products", "Net Sales", "Last Purchase"],
          ...rows.map((x) => [x.first_name, x.last_name, x.email, x.phone, x.purchases, x.products, x.net_sales, x.last_purchase]),
        ].map((row) => row.map(csvCell).join(",")).join("\r\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="happ-sales.csv"');
      return res.status(200).send("\uFEFF" + csv);
    }
    if (action === "buyer-orders") {
      const items =
        await sql`SELECT id,product_name,amount,refunded_amount,refund_status,transaction_id,gateway,updated_at FROM orders WHERE customer_id=${number(req.query.leadId)} AND status='paid' ORDER BY updated_at DESC`;
      return send(res, 200, { items });
    }
    if (action === "orders") {
      const { start, end } = period(req),
        q = text(req.query.q),
        like = "%" + q + "%",
        count =
          await sql`SELECT COUNT(*)::int total FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.created_at>=${start} AND o.created_at<${end} AND (${q}='' OR c.email ILIKE ${like} OR CONCAT(c.first_name,' ',c.last_name) ILIKE ${like} OR o.product_name ILIKE ${like} OR COALESCE(o.transaction_id,'') ILIKE ${like})`,
        p = paging(req, number(count[0].total));
      const items =
        await sql`SELECT o.*,c.first_name,c.last_name FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.created_at>=${start} AND o.created_at<${end} AND (${q}='' OR c.email ILIKE ${like} OR CONCAT(c.first_name,' ',c.last_name) ILIKE ${like} OR o.product_name ILIKE ${like} OR COALESCE(o.transaction_id,'') ILIKE ${like}) ORDER BY o.updated_at DESC LIMIT ${p.pageSize} OFFSET ${p.offset}`;
      return send(res, 200, {
        items,
        pagination: p,
        range: { start, end },
        query: q,
      });
    }
    if (action === "leads" && req.method === "GET") {
      const q = text(req.query.q),
        like = "%" + q + "%",
        count =
          await sql`SELECT COUNT(*)::int total FROM customers WHERE ${q}='' OR email ILIKE ${like} OR CONCAT(first_name,' ',last_name) ILIKE ${like} OR COALESCE(phone,'') ILIKE ${like}`,
        p = paging(
          req,
          number(count[0].total),
          Math.min(100, number(req.query.pageSize) || 50),
        );
      let items =
        await sql`SELECT c.id,c.first_name,c.last_name,c.email,c.phone,'customer' display_status,COALESCE(c.affiliate_id,'direct') source,c.affiliate_id aid,NULL::text tid,NULL::text utm_source,NULL::text utm_campaign,'/checkout' landing_page,TRUE email_consent,FALSE sms_consent,c.created_at FROM customers c WHERE ${q}='' OR c.email ILIKE ${like} OR CONCAT(c.first_name,' ',c.last_name) ILIKE ${like} OR COALESCE(c.phone,'') ILIKE ${like} ORDER BY c.created_at DESC LIMIT ${p.pageSize} OFFSET ${p.offset}`;
      const locked = !leadCookie(req);
      if (locked) items = items.map(redact);
      return send(res, 200, { items, locked, pagination: p, query: q });
    }
    if (action === "leads" && req.method === "POST") {
      const b = req.body || {},
        row =
          await sql`INSERT INTO customers(first_name,last_name,email,phone,affiliate_id) VALUES(${text(b.first_name) || "Unknown"},${text(b.last_name) || "Lead"},${text(b.email, 320).toLowerCase()},${text(b.phone) || null},'admin') RETURNING id`;
      return send(res, 201, { ok: true, id: Number(row[0].id) });
    }
    if (action === "sales") {
      const q = text(req.query.q),
        like = "%" + q + "%",
        base =
          await sql`SELECT c.id,c.first_name,c.last_name,c.email,c.phone,COUNT(o.id) FILTER(WHERE o.status='paid')::int purchase_count,STRING_AGG(DISTINCT o.product_name,', ') FILTER(WHERE o.status='paid') products,COALESCE(SUM(o.amount) FILTER(WHERE o.status='paid'),0) gross_sales,COALESCE(SUM(o.refunded_amount),0) refund_amount,COUNT(o.id) FILTER(WHERE o.refunded_amount>0)::int refund_count,COALESCE(SUM(o.amount-o.refunded_amount) FILTER(WHERE o.status='paid'),0) net_sales,COUNT(o.id) FILTER(WHERE o.status='paid' AND o.amount>o.refunded_amount)::int refundable_count,MIN(o.created_at) first_purchase_at,MAX(o.created_at) last_purchase_at,FALSE contact_hidden FROM customers c JOIN orders o ON o.customer_id=c.id WHERE o.status='paid' AND (${q}='' OR c.email ILIKE ${like} OR CONCAT(c.first_name,' ',c.last_name) ILIKE ${like} OR COALESCE(c.phone,'') ILIKE ${like}) GROUP BY c.id ORDER BY MAX(o.created_at) DESC`;
      const p = paging(req, base.length),
        items = base.slice(p.offset, p.offset + p.pageSize);
      return send(res, 200, { items, pagination: p, query: q });
    }
    if (action === "refunds" && req.method === "POST") {
      const orderId = number(req.body?.orderId),
        amount = number(req.body?.amount);
      if (!safe(req.body?.pin, process.env.HAPP_ADMIN_PIN || "127"))
        return send(res, 401, { error: "Incorrect PIN" });
      const rows = await sql`SELECT * FROM orders WHERE id=${orderId} LIMIT 1`,
        order = rows[0],
        remaining = order
          ? number(order.amount) - number(order.refunded_amount)
          : 0;
      if (!order?.transaction_id || !(amount > 0) || amount > remaining)
        return send(res, 400, { error: "Invalid refund request" });
      const gateway = await refundTransaction(order.transaction_id, amount);
      await sql`UPDATE orders SET refunded_amount=refunded_amount+${amount},refund_status=${amount === remaining ? "refunded" : "partially_refunded"},updated_at=NOW() WHERE id=${orderId}`;
      return send(res, 200, {
        ok: true,
        action: gateway.action,
        amount,
        transactionId: gateway.transactionId,
      });
    }
    const spendMatch = action.match(/^traffic-spend\/(\d+)$/);
    if (spendMatch && req.method === "DELETE") {
      await sql`DELETE FROM traffic_spend WHERE id=${number(spendMatch[1])}`;
      return send(res, 200, { ok: true });
    }
    if (spendMatch && req.method === "PUT") {
      const b = req.body || {};
      await sql`UPDATE traffic_spend SET spend_date=${b.spend_date},amount=${number(b.amount)},clicks=${number(b.clicks)},impressions=${number(b.impressions)},source=${text(b.source) || null},notes=${text(b.notes, 500) || null} WHERE id=${number(spendMatch[1])}`;
      return send(res, 200, { ok: true });
    }
    if (action === "traffic-spend" && req.method === "POST") {
      const b = req.body || {};
      await sql`INSERT INTO traffic_spend(spend_date,amount,clicks,impressions,source,notes) VALUES(${b.spend_date},${number(b.amount)},${number(b.clicks)},${number(b.impressions)},${text(b.source) || null},${text(b.notes, 500) || null})`;
      return send(res, 201, { ok: true });
    }
    if (action === "traffic-spend") {
      const { start, end } = period(req),
        items =
          await sql`SELECT * FROM traffic_spend WHERE spend_date>=${start.toISOString().slice(0, 10)} AND spend_date<${end.toISOString().slice(0, 10)} ORDER BY spend_date DESC,id DESC`,
        sales =
          await sql`SELECT COALESCE(SUM(amount) FILTER(WHERE status='paid'),0) gross,COALESCE(SUM(refunded_amount),0) refunds FROM orders WHERE created_at>=${start} AND created_at<${end}`,
        refundItems =
          await sql`SELECT o.created_at,c.first_name,c.last_name,c.email,o.product_name,'refund' action,o.refunded_amount amount FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.refunded_amount>0 AND o.updated_at>=${start} AND o.updated_at<${end}`,
        total = items.reduce((n, x) => n + number(x.amount), 0),
        gross = number(sales[0].gross),
        refunds = number(sales[0].refunds);
      return send(res, 200, {
        items,
        grossRevenue: gross,
        refunds,
        chargebacks: 0,
        totalSpend: total,
        profit: gross - refunds - total,
        refundItems,
        chargebackItems: [],
      });
    }
    if (action !== "report")
      return send(res, 404, { error: "Admin operation not found" });
    const { start, end } = period(req),
      [orders, events, spend] = await Promise.all([
        sql`SELECT o.*,c.affiliate_id FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.created_at>=${start} AND o.created_at<${end}`,
        sql`SELECT * FROM traffic_events WHERE created_at>=${start} AND created_at<${end}`,
        sql`SELECT * FROM traffic_spend WHERE spend_date>=${start.toISOString().slice(0, 10)} AND spend_date<${end.toISOString().slice(0, 10)}`,
      ]);
    const paid = orders.filter((x) => x.status === "paid"),
      declined = orders.filter((x) => x.status === "declined"),
      sessionIds = new Set(events.map((x) => x.session_id).filter(Boolean)),
      visitorIds = new Set(
        events
          .filter((x) => x.event_type === "page_view")
          .map((x) => x.session_id)
          .filter(Boolean),
      ),
      checkoutIds = new Set(
        events
          .filter((x) => x.path === "/checkout")
          .map((x) => x.session_id)
          .filter(Boolean),
      ),
      buyers = new Set(paid.map((x) => x.customer_id)),
      people = new Set(orders.map((x) => x.customer_id)),
      revenue = paid.reduce((n, x) => n + number(x.amount), 0),
      refunds = paid.reduce((n, x) => n + number(x.refunded_amount), 0),
      views = events.filter((x) => x.event_type === "page_view").length,
      trafficSpend = spend.reduce((n, x) => n + number(x.amount), 0),
      clicks = spend.reduce((n, x) => n + number(x.clicks), 0),
      impressions = spend.reduce((n, x) => n + number(x.impressions), 0);
    const summary = {
      visitors: visitorIds.size,
      views,
      leads: people.size,
      buyers: buyers.size,
      revenue,
      net_revenue: revenue - refunds,
      attempts: orders.length,
      approvals: paid.length,
      declines: declined.length,
      errors: 0,
      payment_people: people.size,
      declined_people: new Set(declined.map((x) => x.customer_id)).size,
      checkout_visitors: checkoutIds.size,
      checkout_started: checkoutIds.size,
      video_engaged: 0,
      video_25: 0,
      video_50: 0,
      video_75: 0,
      video_100: 0,
      step2_webinar_clicks: 0,
      step2_webinar_clickers: 0,
      thankyou_visitors: new Set(
        events
          .filter((x) => String(x.path).includes("thankyou"))
          .map((x) => x.session_id),
      ).size,
      traffic_spend: trafficSpend,
      ad_clicks: clicks,
      ad_impressions: impressions,
      refunds,
      chargebacks_count: 0,
      chargeback_sales_count: paid.length,
      approval_rate: percent(paid.length, orders.length),
      conversion: percent(buyers.size, visitorIds.size),
      lead_conversion: percent(buyers.size, people.size),
      aov: buyers.size ? revenue / buyers.size : 0,
      rpv: visitorIds.size ? revenue / visitorIds.size : 0,
      rpl: people.size ? revenue / people.size : 0,
    };
    const routeMap = {},
      deviceMap = {},
      trendMap = {},
      offerMap = {},
      paymentMap = {},
      attrMap = {};
    for (const e of events) {
      if (e.event_type === "page_view") {
        routeMap[e.path] ??= { path: e.path, views: 0, ids: new Set() };
        routeMap[e.path].views++;
        if (e.session_id) routeMap[e.path].ids.add(e.session_id);
        deviceMap[e.device || "Unknown"] ??= new Set();
        if (e.session_id) deviceMap[e.device || "Unknown"].add(e.session_id);
        const bucket = new Date(e.created_at);
        bucket.setMinutes(0, 0, 0);
        const key = bucket.toISOString();
        trendMap[key] ??= { bucket: key, views: 0, leads: 0, revenue: 0 };
        trendMap[key].views++;
      }
    }
    for (const o of orders) {
      offerMap[o.product_id] ??= {
        offer_key: o.product_id,
        product_name: o.product_name,
        people: new Set(),
        attempts: 0,
        approvals: 0,
        declines: 0,
        revenue: 0,
      };
      const f = offerMap[o.product_id];
      f.people.add(o.customer_id);
      f.attempts++;
      if (o.status === "paid") {
        f.approvals++;
        f.revenue += number(o.amount);
      } else f.declines++;
      const key = o.status === "paid" ? "1" : "2",
        label = o.status === "paid" ? "Approved" : "Declined";
      paymentMap[key] ??= {
        response_code: key,
        response: label,
        gateway: "authorize_net",
        status: o.status,
        people: new Set(),
        attempts: 0,
        amount: 0,
      };
      paymentMap[key].people.add(o.customer_id);
      paymentMap[key].attempts++;
      paymentMap[key].amount += number(o.amount);
      const hour = new Date(o.created_at);
      hour.setMinutes(0, 0, 0);
      const k = hour.toISOString();
      trendMap[k] ??= { bucket: k, views: 0, leads: 0, revenue: 0 };
      trendMap[k].leads++;
      if (o.status === "paid") trendMap[k].revenue += number(o.amount);
      const source = o.affiliate_id || "direct";
      attrMap[source] ??= {
        source,
        campaign: o.affiliate_id || "—",
        leads: new Set(),
        buyers: new Set(),
      };
      attrMap[source].leads.add(o.customer_id);
      if (o.status === "paid") attrMap[source].buyers.add(o.customer_id);
    }
    return send(res, 200, {
      range: { start, end },
      summary,
      trend: Object.values(trendMap).sort((a, b) =>
        a.bucket.localeCompare(b.bucket),
      ),
      routes: Object.values(routeMap).map((x) => ({
        path: x.path,
        views: x.views,
        visitors: x.ids.size,
      })),
      devices: Object.entries(deviceMap).map(([device, ids]) => ({
        device,
        visitors: ids.size,
      })),
      offers: Object.values(offerMap).map((x) => ({
        ...x,
        people: x.people.size,
      })),
      payments: Object.values(paymentMap).map((x) => ({
        ...x,
        people: x.people.size,
      })),
      attribution: Object.values(attrMap).map((x) => ({
        source: x.source,
        campaign: x.campaign,
        leads: x.leads.size,
        buyers: x.buyers.size,
      })),
    });
  } catch (error) {
    console.error(error);
    return send(res, 500, { error: "Reporting service unavailable" });
  }
};
