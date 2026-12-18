
/* ---------- Telegram Mini App ---------- */
(() => {
  const tg = window.Telegram?.WebApp;

  if (!tg) return;

  tg.ready();
  tg.expand();
  
  window.SOUL_TG_USER = tg.initDataUnsafe?.user || null;
  document.documentElement.classList.add("telegram-mini-app");
})();

/* ================= تنظیمات (اینجا را ویرایش کن) ================= */
const CONFIG = {
  pricePerGB: 5600,
  apkUrl: "",        // لینک دانلود مستقیم برنامه Bio VPN (اختیاری، در config.js پر می‌شود)
  botUsername: "",   // آیدی ربات تلگرام بدون @ (در config.js پر می‌شود)
  bioPlans: {
    bio_1m: { name: "Bio VPN یک‌ماهه", price: 250000, months: 1 },
    bio_3m: { name: "Bio VPN سه‌ماهه", price: 450000, months: 3 },
  },
  minGB: 1,
  maxGB: 500,
  // --- Supabase (از Project Settings > API بردار). خالی بگذاری، سایت روی localStorage کار می‌کند ---
  supabaseUrl: "",   // مثل https://abcdxyz.supabase.co
  supabaseKey: "",   // کلید anon / public (نه service_role!)
  adminTelegram: "YOUR_TELEGRAM_ID", // آیدی تلگرام خودت بدون @ (برای دکمه ارسال رسید)
  storageKey: "soulvpn_orders_v1",
};
/* ================================================================ */
// مقادیر config.js (اگر پر باشند) روی مقادیر بالا اولویت دارند
Object.entries(window.SOUL_CONFIG || {}).forEach(([k, v]) => { if (v) CONFIG[k] = String(v).trim(); });

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fa = n => Number(n).toLocaleString("fa-IR");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toEn = s => String(s).replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
/* ---------- پر کردن خودکار اطلاعات تلگرام ---------- */
function fillTelegramInfo() {
  const tg = window.Telegram?.WebApp;
  const user = tg?.initDataUnsafe?.user || window.SOUL_TG_USER;

  if (!user) return;

  const nameInput = document.querySelector("#fName");
  const tgInput = document.querySelector("#fTg");

  const fullName = [user.first_name, user.last_name]
    .filter(Boolean)
    .join(" ");

  if (nameInput && !nameInput.value.trim() && fullName) {
    nameInput.value = fullName;
  }

  if (tgInput && !tgInput.value.trim() && user.username) {
    tgInput.value = "@" + user.username;
  }
}

/* ---------- ذخیره‌سازی ---------- */
const store = {
  get() { try { return JSON.parse(localStorage.getItem(CONFIG.storageKey)) || []; } catch { return []; } },
  set(v) { try { localStorage.setItem(CONFIG.storageKey, JSON.stringify(v)); } catch {} },
};


/* ---------- لایه دیتابیس (Supabase یا localStorage) ---------- */
const sb = (CONFIG.supabaseUrl && CONFIG.supabaseKey && window.supabase)
  ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey) : null;
const fromRow = r => ({ no: r.order_no, name: r.name, phone: r.phone, tg: r.telegram, gb: r.gb, price: Number(r.price), note: r.note || "", status: r.status, at: Date.parse(r.created_at), kind: r.kind || "config", plan: r.plan || null, bioUser: r.bio_username || "", bioPass: r.bio_password || "", receipt: !!r.receipt_at });

// تولید نام کاربری/رمز تصادفی (فقط برای حالت آزمایشی بدون Supabase؛ در حالت واقعی دیتابیس می‌سازد)
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_";
function genCred(n) {
  let out = "";
  while (out.length < n) { const b = crypto.getRandomValues(new Uint8Array(32)); for (const v of b) { if (v < 252 && out.length < n) out += ALPHA[v % 63]; } }
  return out;
}
const db = {
  async add(o) {
    if (!sb) { const l = store.get(); l.unshift(o); store.set(l); return; }
    const { error } = await sb.from("orders").insert({ order_no: o.no, name: o.name, phone: o.phone, telegram: o.tg, gb: o.gb, price: o.price, note: o.note || null, kind: o.kind || "config", plan: o.plan || null });
    if (error) throw error;
  },
  async list() {
    if (!sb) return store.get();
    const { data, error } = await sb.from("orders").select("*").order("created_at", { ascending: false });
    if (error) throw error; return data.map(fromRow);
  },
  async track(no, tg) {
    no = no.trim().toUpperCase(); tg = tg.trim().replace(/^@/, "").toLowerCase();
    if (!sb) { const o = store.get().find(x => x.no === no && x.tg.toLowerCase() === tg); return o ? { status: o.status, gb: o.gb, price: o.price, at: o.at, kind: o.kind || "config", plan: o.plan || null, notify: false, receipt: false, user: o.status === "done" ? (o.bioUser || "") : "", pass: o.status === "done" ? (o.bioPass || "") : "" } : null; }
    const { data, error } = await sb.rpc("track_order", { p_order_no: no, p_telegram: tg });
    if (error) throw error;
    const r = data && data[0]; return r ? { status: r.status, gb: r.gb, price: Number(r.price), at: Date.parse(r.created_at), kind: r.kind || "config", plan: r.plan || null, user: r.bio_username || "", pass: r.bio_password || "", notify: !!r.notify, receipt: !!r.receipt } : null;
  },
  async setStatus(no, status) {
    if (!sb) { const l = store.get(), o = l.find(x => x.no === no); if (o) { o.status = status; if (o.kind === "bio" && status !== "pending" && !o.bioUser) { o.bioUser = genCred(7); while (!/^[A-Za-z]/.test(o.bioUser)) o.bioUser = genCred(7); o.bioPass = genCred(7); } } store.set(l); return; }
    const { error } = await sb.from("orders").update({ status }).eq("order_no", no); if (error) throw error;
  },
  async remove(no) {
    if (!sb) { store.set(store.get().filter(x => x.no !== no)); return; }
    const { error } = await sb.from("orders").delete().eq("order_no", no); if (error) throw error;
  },
  async clear() {
    if (!sb) { store.set([]); return; }
    const { error } = await sb.from("orders").delete().neq("order_no", ""); if (error) throw error;
  },
};

/* ---------- ابزارها ---------- */
let toastT;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200);
}
async function copy(text, msg = "کپی شد") {
  try { await navigator.clipboard.writeText(text); }
  catch { const a = document.createElement("textarea"); a.value = text; document.body.appendChild(a); a.select(); document.execCommand("copy"); a.remove(); }
  toast(msg);
}
function openModal(id) { $(id).hidden = false; document.body.style.overflow = "hidden"; }
function closeModal(el) { el.hidden = true; if (!$$(".modal").some(m => !m.hidden)) document.body.style.overflow = ""; }
document.addEventListener("click", e => {
  if (e.target.closest("[data-close]")) closeModal(e.target.closest(".modal"));
  else if (e.target.classList.contains("modal") && !e.target.classList.contains("full")) closeModal(e.target);
});
document.addEventListener("keydown", e => { if (e.key === "Escape") $$(".modal").forEach(m => !m.hidden && closeModal(m)); });

/* ---------- قیمت و حجم ---------- */
const gbNum = $("#gbNum"), gbRange = $("#gbRange");
let shown = 0, tween;
function clampGB(v) { v = Math.round(Number(toEn(v)) || CONFIG.minGB); return Math.min(CONFIG.maxGB, Math.max(CONFIG.minGB, v)); }
function animateTotal(to) {
  cancelAnimationFrame(tween);
  const from = shown, t0 = performance.now();
  const tick = t => {
    const k = Math.min(1, (t - t0) / 380), e = 1 - Math.pow(1 - k, 3);
    shown = Math.round(from + (to - from) * e);
    $("#totalNum").textContent = fa(shown);
    const bt = $("#barTotal"); if (bt) bt.textContent = fa(shown);
    if (k < 1) tween = requestAnimationFrame(tick);
  };
  tween = requestAnimationFrame(tick);
}
function setGB(v, fromInput) {
  v = clampGB(v);
  if (!fromInput) gbNum.value = v;
  gbRange.value = v;
  gbRange.style.setProperty("--p", ((v - CONFIG.minGB) / (CONFIG.maxGB - CONFIG.minGB)) * 100 + "%");
  $("#calcLine").textContent = `${fa(v)} گیگ × ${fa(CONFIG.pricePerGB)} تومان`;
  animateTotal(v * CONFIG.pricePerGB);
  $$("#chips button").forEach(b => b.classList.toggle("on", +b.dataset.gb === v));
  return v;
}
gbRange.addEventListener("input", () => setGB(gbRange.value));
gbNum.addEventListener("input", () => { if (gbNum.value !== "") setGB(gbNum.value, true); });
gbNum.addEventListener("blur", () => setGB(gbNum.value));
$$(".step").forEach(b => b.addEventListener("click", () => setGB(clampGB(gbNum.value) + +b.dataset.step)));
$("#chips").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setGB(b.dataset.gb); });
$("#priceFact").textContent = fa(CONFIG.pricePerGB);
setGB(10);
/* ---------- نوع سفارش: کانفیگ حجمی یا Bio VPN ---------- */
let kind = "config";
const bioKey = () => (document.querySelector('input[name="bioPlan"]:checked') || {}).value || "bio_1m";
function updateBio() {
  const p = CONFIG.bioPlans[bioKey()];
  $$(".bio-card").forEach(c => c.classList.toggle("on", c.querySelector("input").checked));
  $("#calcLine").textContent = `${p.name} — دو کاربره نامحدود`;
  animateTotal(p.price);
}
function setKind(k) {
  kind = k;
  $$("#planTabs .plan").forEach(b => { const on = b.dataset.kind === k; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
  $("#cfgBox").hidden = k !== "config"; $("#bioBox").hidden = k !== "bio";
  if (k === "config") setGB(gbNum.value); else updateBio();
}
$("#planTabs").addEventListener("click", e => { const b = e.target.closest(".plan"); if (b) setKind(b.dataset.kind); });
$$('input[name="bioPlan"]').forEach(r => r.addEventListener("change", updateBio));
$("#copyCard").addEventListener("click", () => copy("6219861950186808", "شماره کارت کپی شد"));
$("#cardNum").addEventListener("click", () => copy("6219861950186808", "شماره کارت کپی شد"));

/* ---------- ثبت سفارش ---------- */
const form = $("#orderForm");
function fail(id, msg) {
  const i = $("#" + id); i.classList.remove("bad"); void i.offsetWidth; i.classList.add("bad");
  $(`.err[data-for="${id}"]`).textContent = msg; return false;
}
$$("#orderForm input, #orderForm textarea").forEach(i => i.addEventListener("input", () => {
  i.classList.remove("bad"); const e = $(`.err[data-for="${i.id}"]`); if (e) e.textContent = "";
}));
const newOrderNo = () => "SV-" + Math.floor(10000 + Math.random() * 89999);

form.addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("#fName").value.trim();
  const phone = toEn($("#fPhone").value.trim()).replace(/[\s-]/g, "");
  const tg = $("#fTg").value.trim().replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, "");
  let ok = true;
  if (name.length < 3) ok = fail("fName", "نام را کامل وارد کن.");
  if (!/^(\+98|0098|0)?9\d{9}$/.test(phone)) ok = fail("fPhone", "شماره موبایل معتبر نیست (مثلاً 09123456789).");
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(tg)) ok = fail("fTg", "آیدی تلگرام باید ۵ تا ۳۲ حرف انگلیسی، عدد یا _ باشد.");
  if (!ok) { toast("فیلدهای قرمز را اصلاح کن"); goStep(3); return; }

  const bk = kind === "bio" ? bioKey() : null, btn = form.querySelector("button[type=submit]");
  const gb = kind === "bio" ? 0 : clampGB(gbNum.value);
  const price = kind === "bio" ? CONFIG.bioPlans[bk].price : gb * CONFIG.pricePerGB;
  const order = { no: newOrderNo(), name, phone, tg, gb, price, kind, plan: bk, note: $("#fNote").value.trim(), status: "pending", at: Date.now() };
  const what = kind === "bio" ? `${CONFIG.bioPlans[bk].name} (دو کاربره نامحدود)` : `${fa(gb)} گیگ`;
  btn.disabled = true; const label = btn.textContent; btn.textContent = "در حال ثبت…";
  try {
    for (let t = 0; ; t++) {
      try { await db.add(order); break; }
      catch (err) { if (err.code === "23505" && t < 4) order.no = newOrderNo(); else throw err; }
    }
  } catch (err) {
    console.error(err);
    const m = String((err && err.message) || ""), c = String((err && err.code) || "");
    toast(/PGRST204|42703/.test(c) || /column/i.test(m) ? "دیتابیس آپدیت نشده؛ فایل supabase-bio-plan.sql را اجرا کن"
      : c === "42501" ? (loadPrices(), "ثبت رد شد؛ قیمت‌ها را به‌روز کردم. یک بار دیگر بزن")
      : c === "23514" ? "مقادیر سفارش با قیدهای دیتابیس نمی‌خواند"
      : "ثبت نشد. اینترنت را بررسی و دوباره تلاش کن");
    btn.disabled = false; btn.textContent = label; return;
  }
  btn.disabled = false; btn.textContent = label;

  try { localStorage.setItem("soul_last", JSON.stringify({ no: order.no, tg })); } catch {}
  $("#tNo").value = order.no; $("#tTg").value = "@" + tg;
  $("#okNo").textContent = order.no;
  $("#okSummary").textContent = `${what} — ${fa(order.price)} تومان`;
  const live0 = { no: order.no, status: "pending", kind, plan: bk, gb, price: order.price, at: order.at, user: "", pass: "", notify: false };
  $("#okLive").innerHTML = trackHtml(live0, true);
  liveWatch("ok", order.no, tg, (r, changed) => { $("#okLive").innerHTML = trackHtml(r, true); if (changed) { const L = $("#okLive"); L.classList.remove("flash"); void L.offsetWidth; L.classList.add("flash"); } });
  const msg = `سلام، رسید پرداخت سفارش ${order.no}\nپلن: ${kind === "bio" ? CONFIG.bioPlans[bk].name + " (دو کاربره نامحدود)" : gb + " گیگ"}\nمبلغ: ${order.price.toLocaleString("en")} تومان\nآیدی من: @${tg}`;
  const bot = String(CONFIG.botUsername || "").replace(/^@/, "").trim(), okTg = $("#okTg");
  if (bot) { okTg.href = `https://t.me/${bot}?start=rcpt_${order.no}`; okTg.setAttribute("data-bot", "1"); okTg.textContent = "ارسال رسید به ربات"; }
  else { okTg.href = `https://t.me/${CONFIG.adminTelegram}?text=${encodeURIComponent(msg)}`; okTg.removeAttribute("data-bot"); okTg.textContent = "ارسال رسید در تلگرام"; }
  $("#okCopy").onclick = () => copy(order.no, "شماره پیگیری کپی شد");
  openModal("#okModal");
  form.reset(); setKind(kind); goStep(1);
});

/* ---------- پنل ادمین ---------- */
function planLabel(o) { return o.kind === "bio" ? `Bio VPN ${(CONFIG.bioPlans[o.plan] || {}).months === 3 ? "سه‌ماهه" : "یک‌ماهه"} — دو کاربره نامحدود` : `کانفیگ حجمی — ${fa(o.gb)} گیگ`; }
const STATUS = { pending: "در انتظار پرداخت", paid: "پرداخت شده", done: "کانفیگ تحویل شد" };
const NEXT = { pending: "paid", paid: "done", done: "pending" };
const NEXT_LABEL = { pending: "تأیید پرداخت", paid: "ثبت تحویل کانفیگ", done: "برگشت به انتظار" };
let filter = "all", query = "", cache = [], poll;

async function isAdmin() {
  if (!sb) return sessionStorage.getItem("soul_admin") === "1";
  const { data } = await sb.auth.getSession(); return !!data.session;
}
async function loadAdmin() {
  try { cache = await db.list(); renderAdmin(); }
  catch (err) { console.error(err); toast("خواندن سفارش‌ها ناموفق بود: " + (err.message || "")); }
}
async function showAdmin() {
  openModal("#adminModal"); startLive(); fillPriceForm(); await loadAdmin();
  clearInterval(poll); poll = setInterval(() => { if (!$("#adminModal").hidden) loadAdmin(); else clearInterval(poll); }, 15000);
}
$("#loginEmailWrap").hidden = !sb;
$("#dbState").textContent = sb ? "اتصال دیتابیس: برقرار" : (CONFIG.supabaseUrl && CONFIG.supabaseKey ? "کتابخانه Supabase لود نشد؛ صفحه را رفرش کن یا VPN را عوض کن." : "کلیدهای Supabase خالی‌اند (حالت آزمایشی)");
$("#adminOpen").addEventListener("click", async () => {
  if (await isAdmin()) return showAdmin();
  $("#adminPass").value = ""; $("#loginErr").textContent = ""; openModal("#loginModal");
  setTimeout(() => ($("#loginEmailWrap").hidden ? $("#adminPass") : $("#adminEmail")).focus(), 60);
});
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const bad = msg => { $("#loginErr").textContent = msg; const i = $("#adminPass"); i.classList.remove("bad"); void i.offsetWidth; i.classList.add("bad"); };
  if (sb) {
    let error;
    try { ({ error } = await sb.auth.signInWithPassword({ email: $("#adminEmail").value.trim(), password: $("#adminPass").value })); }
    catch (err) { error = err; }
    if (error) {
      const m = String(error.message || "");
      return bad(/invalid login/i.test(m) ? "ایمیل یا رمز اشتباه است (یا کاربر ادمین در Supabase ساخته نشده)." : /confirm/i.test(m) ? "ایمیل این کاربر در Supabase تأیید نشده (Auto Confirm را روشن کن)." : "خطا: " + m);
    }
  } else {
    if ($("#adminPass").value !== (CONFIG.adminPassword || "soul@2026")) return bad("رمز اشتباه است.");
    sessionStorage.setItem("soul_admin", "1");
  }
  closeModal($("#loginModal")); showAdmin();
});
$("#logoutBtn").addEventListener("click", async () => {
  if (sb) await sb.auth.signOut(); sessionStorage.removeItem("soul_admin");
  clearInterval(poll); closeModal($("#adminModal")); toast("از پنل خارج شدی");
});
$("#adminSearch").addEventListener("input", e => { query = e.target.value.trim().toLowerCase(); renderAdmin(); });
$("#tabs").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  filter = b.dataset.f; $$("#tabs button").forEach(x => x.classList.toggle("on", x === b)); renderAdmin();
});
$("#clearBtn").addEventListener("click", async () => {
  if (cache.length && confirm("همه سفارش‌ها برای همیشه حذف شوند؟")) {
    try { await db.clear(); toast("همه حذف شد"); loadAdmin(); } catch { toast("حذف ناموفق بود"); }
  }
});
$("#exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(cache, null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "soulvpn-orders.json"; a.click(); URL.revokeObjectURL(a.href);
});
$("#orderList").addEventListener("click", async e => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  if (b.dataset.act === "cp") return copy(b.dataset.v, "کپی شد");
  const o = cache.find(x => x.no === b.dataset.no); if (!o) return;
  try {
    if (b.dataset.act === "tg") return copy("@" + o.tg, "آیدی کپی شد");
    if (b.dataset.act === "next") await db.setStatus(o.no, NEXT[o.status]);
    if (b.dataset.act === "del") { if (!confirm(`سفارش ${o.no} حذف شود؟`)) return; await db.remove(o.no); }
    loadAdmin();
  } catch (err) { console.error(err); toast("عملیات ناموفق بود"); }
});
function renderAdmin() {
  const all = cache;
  $("#stCount").textContent = fa(all.length);
  $("#stGb").textContent = fa(all.reduce((s, o) => s + o.gb, 0));
  $("#stSum").textContent = fa(all.reduce((s, o) => s + o.price, 0));
  $("#stPend").textContent = fa(all.filter(o => o.status === "pending").length);
  const rows = all.filter(o => (filter === "all" || o.status === filter) &&
    (!query || [o.no, o.name, o.tg, o.phone].some(v => String(v).toLowerCase().includes(query))));
  $("#orderList").innerHTML = rows.length ? rows.map((o, i) => `
    <article class="o" style="animation-delay:${Math.min(i, 8) * 40}ms">
      <div class="o-head"><span class="o-no" dir="ltr">${esc(o.no)}</span><span class="badge ${o.status}">${STATUS[o.status]}</span>${o.receipt && o.status === "pending" ? `<span class="badge receipt">🧾 رسید فرستاده</span>` : ""}</div>
      <div class="o-grid">
        <div><span>نام کاربر</span><b>${esc(o.name)}</b></div>
        <div><span>آیدی تلگرام</span><b dir="ltr" style="text-align:right">@${esc(o.tg)}</b></div>
        <div><span>شماره تماس</span><b dir="ltr" style="text-align:right">${esc(o.phone)}</b></div>
        <div><span>نوع سفارش</span><b><span class="o-kind ${o.kind}">${o.kind === "bio" ? "Bio VPN" : "کانفیگ"}</span> ${planLabel(o)}</b></div>
        <div><span>مبلغ</span><b>${fa(o.price)} تومان</b></div>
        <div><span>زمان ثبت</span><b>${new Date(o.at).toLocaleString("fa-IR")}</b></div>
        ${o.note ? `<div style="grid-column:1/-1"><span>توضیحات</span><b>${esc(o.note)}</b></div>` : ""}
        ${o.kind === "bio" && o.bioUser ? `<div class="cred" style="grid-column:1/-1"><div><span>نام کاربری</span><code>${esc(o.bioUser)}</code><button type="button" data-act="cp" data-v="${esc(o.bioUser)}">کپی</button></div><div><span>رمز عبور</span><code>${esc(o.bioPass)}</code><button type="button" data-act="cp" data-v="${esc(o.bioPass)}">کپی</button></div><p class="cred-hint">این اکانت را با همین مشخصات در پنل Bio VPN بساز.</p></div>` : ""}
      </div>
      <div class="o-act">
        <button class="btn primary sm" data-act="next" data-no="${esc(o.no)}">${NEXT_LABEL[o.status]}</button>
        <button class="btn ghost sm" data-act="tg" data-no="${esc(o.no)}">کپی آیدی تلگرام</button>
        <a class="btn ghost sm" target="_blank" rel="noopener" href="https://t.me/${esc(o.tg)}">باز کردن چت</a>
        <button class="btn ghost sm danger" data-act="del" data-no="${esc(o.no)}">حذف</button>
      </div>
    </article>`).join("") : `<div class="empty">سفارشی پیدا نشد.</div>`;
}

/* ---------- پیگیری سفارش (زنده) ---------- */
const LV = { pending: 1, paid: 2, done: 3 };
const TMSG = {
  pending: "سفارشت ثبت شده و منتظر <b>تأیید پرداخت</b> است. اگر واریز کرده‌ای، رسید را در تلگرام بفرست.",
  paid: "پرداختت <b>تأیید شد</b>. کانفیگ به‌زودی در تلگرام برایت ارسال می‌شود.",
  done: "کانفیگ <b>تحویل داده شد</b>. پیام‌های تلگرامت را بررسی کن.",
};
function trackMsg(r) {
  if (r.status === "pending" && r.receipt) return "رسید پرداختت <b>دریافت شد</b> و در حال بررسی است؛ به‌محض تأیید همین‌جا خبرت می‌کنم.";
  return r.kind === "bio"
    ? { pending: TMSG.pending, paid: "پرداختت <b>تأیید شد</b>. اکانت Bio VPN در حال آماده‌سازی است؛ بعد از تحویل، نام کاربری و رمز عبور همین‌جا نمایش داده می‌شود.", done: "اکانت Bio VPN <b>تحویل داده شد</b>. با اطلاعات زیر وارد شو." }[r.status]
    : TMSG[r.status];
}
function credBoxHtml(r) {
  return (r.kind === "bio" && r.status === "done" && r.user)
    ? `<div class="cred"><div><span>نام کاربری</span><code>${esc(r.user)}</code><button type="button" data-cp="${esc(r.user)}">کپی</button></div><div><span>رمز عبور</span><code>${esc(r.pass)}</code><button type="button" data-cp="${esc(r.pass)}">کپی</button></div><p class="cred-hint">این اطلاعات را با کسی به اشتراک نگذار.</p></div>` : "";
}
function apkHtml(r) {
  if (r.kind !== "bio") return "";
  const bot = String(CONFIG.botUsername || "").replace(/^@/, "").trim(), url = String(CONFIG.apkUrl || "").trim();
  if (!bot && !url) return "";
  const tgBtn = bot && r.no ? `<a class="btn primary" data-bot="1" target="_blank" rel="noopener" href="https://t.me/${esc(bot)}?start=app_${esc(r.no)}"><span>دریافت در تلگرام</span></a>` : "";
  const dl = url ? `<a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener" download><span>دانلود مستقیم</span></a>` : "";
  return `<div class="apkbox"><div class="apk-t">📲 برنامه Bio VPN <small>(فقط اندروید)</small></div><p>برنامه را همین حالا نصب کن تا وقتی اکانتت آماده شد، فقط وارد شوی. اگر اندروید درباره «نصب از منابع ناشناس» پرسید، اجازه بده.</p><div class="row">${tgBtn}${dl}</div></div>`;
}
function botBtnHtml(r) {
  const bot = String(CONFIG.botUsername || "").replace(/^@/, "").trim();
  if (!bot || !r.no || r.status === "done") return "";
  if (r.notify) return `<p class="notify-on"><i></i>اعلان‌های این سفارش همین‌الان در تلگرام برایت ارسال می‌شود.</p>`;
  return `<a class="btn primary wide botlink" href="https://t.me/${esc(bot)}?start=${esc(r.no)}" target="_blank" rel="noopener" data-bot="1"><span>دریافت پیام در تلگرام</span></a><p class="bot-hint">با یک لمس، وضعیت سفارش (و اطلاعات تحویل) مستقیم در چت ربات برایت ارسال می‌شود.</p>`;
}
function trackHtml(r, live) {
  const lv = LV[r.status], steps = ["ثبت سفارش", "تأیید پرداخت", "تحویل کانفیگ"];
  const what = r.kind === "bio" ? `${(CONFIG.bioPlans[r.plan] || {}).months === 3 ? "Bio VPN سه‌ماهه" : "Bio VPN یک‌ماهه"} — دو کاربره` : fa(r.gb) + " گیگ";
  return `${live && r.status !== "done" ? `<p class="live-note"><i></i>این بخش زنده است؛ به‌محض تأیید پرداخت، خودکار عوض می‌شود.</p>` : ""}
    <ol class="tl">${steps.map((n, i) => `<li class="${i < lv ? "done" : i === lv ? "cur" : ""}"><i>${i < lv ? "✓" : fa(i + 1)}</i>${n}</li>`).join("")}</ol>
    <p class="tr-msg">${trackMsg(r)}</p>
    ${credBoxHtml(r)}
    ${apkHtml(r)}
    ${botBtnHtml(r)}
    <div class="tr-meta"><span>${what}</span><span>${fa(r.price)} تومان</span><span>${new Date(r.at).toLocaleDateString("fa-IR")}</span></div>`;
}

/* کانفتی جشن */
function confetti(n = 150) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (document.documentElement.classList.contains("lite")) n = Math.min(n, 50);
  let cv = $("#confetti"); if (!cv) { cv = document.createElement("canvas"); cv.id = "confetti"; document.body.appendChild(cv); }
  const dpr = Math.min(devicePixelRatio || 1, 2), ctx = cv.getContext("2d");
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cols = ["#ffb23e", "#ff7a2f", "#ff5e5e", "#6ee7ff", "#3d8bff", "#ffffff", "#ffe2b3"];
  const ps = Array.from({ length: n }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * innerWidth * .3, y: innerHeight * .62, vx: (Math.random() - .5) * 17, vy: -(8 + Math.random() * 14), g: .38 + Math.random() * .12, w: 6 + Math.random() * 7, h: 4 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[Math.floor(Math.random() * cols.length)] }));
  (function loop() {
    ctx.clearRect(0, 0, innerWidth, innerHeight); let any = false;
    for (const p of ps) {
      p.vy += p.g; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      if (p.y > innerHeight + 30) continue; any = true;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
    if (any) requestAnimationFrame(loop); else cv.remove();
  })();
}
const watchers = {}, celebrated = new Set();
function stopWatch(k) { clearInterval(watchers[k]); delete watchers[k]; }
function celebrate(r) {
  if (r.status === "paid") { toast("پرداختت تأیید شد ✓"); confetti(120); }
  else if (r.status === "done") { toast(r.kind === "bio" ? "اکانت Bio VPN تحویل داده شد ✓" : "کانفیگ تحویل داده شد ✓"); confetti(220); }
}
function liveWatch(k, no, tg, render) {
  stopWatch(k);
  let last = null, lastS = null, lastN = false, busy = false, ticks = 0;
  const tick = async () => {
    if (busy || document.visibilityState !== "visible") return;
    if (++ticks > 1500) { stopWatch(k); return; }
    busy = true;
    try {
      const r = await db.track(no, tg);
      if (!r) stopWatch(k);
      else {
        r.no = no;
        const key = r.status + (r.notify ? "+n" : "") + (r.receipt ? "+r" : "");
        if (last !== key) {
          if (render) render(r, last !== null);
          if (last !== null && r.notify && !lastN) toast("ربات به سفارشت وصل شد ✓");
          const ck = no + ":" + r.status;
          if (lastS !== null && lastS !== r.status && !celebrated.has(ck)) { celebrated.add(ck); celebrate(r); }
          last = key; lastS = r.status; lastN = !!r.notify;
        }
        if (r.status === "done") stopWatch(k);
      }
    } catch (e) { /* خطای گذرا */ }
    busy = false;
  };
  tick(); watchers[k] = setInterval(tick, 5000);
}
(() => {
  let lastSaved = null;
  try { lastSaved = JSON.parse(localStorage.getItem("soul_last")); if (lastSaved) { $("#tNo").value = lastSaved.no; $("#tTg").value = "@" + lastSaved.tg; } } catch {}
  const form = $("#trackForm"), box = $("#trackRes");
  box.addEventListener("click", e => { const b = e.target.closest("[data-cp]"); if (b) copy(b.dataset.cp, "کپی شد"); });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const no = $("#tNo").value, tg = $("#tTg").value, btn = form.querySelector("button");
    if (!no.trim() || !tg.trim()) { toast("هر دو فیلد را پر کن"); return; }
    btn.disabled = true; const t = btn.textContent; btn.textContent = "در حال بررسی…";
    try {
      const r = await db.track(no, tg); box.hidden = false;
      if (!r) { stopWatch("track"); box.innerHTML = `<p class="tr-bad">سفارشی با این شماره پیگیری و آیدی پیدا نشد.</p>`; }
      else {
        r.no = no.trim().toUpperCase();
        box.innerHTML = trackHtml(r, true);
        liveWatch("track", no.trim().toUpperCase(), tg, (x, changed) => {
          box.innerHTML = trackHtml(x, true);
          if (changed) { box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash"); }
        });
      }
    } catch (err) { console.error(err); toast(/too_many/i.test(err.message || "") ? "تلاش‌های زیاد؛ ۱۵ دقیقه دیگر دوباره امتحان کن" : "بررسی ناموفق بود. دوباره تلاش کن"); }
    btn.disabled = false; btn.textContent = t;
  });
  // مشتری قدیمی: اگر سفارش آخرش هنوز تحویل نشده، در پس‌زمینه زنده دنبالش می‌کنیم تا همان لحظه خبرش کنیم
  if (lastSaved && lastSaved.no && lastSaved.tg) {
    db.track(lastSaved.no, lastSaved.tg).then(r => { if (r && r.status !== "done") liveWatch("last", lastSaved.no, lastSaved.tg, null); }).catch(() => {});
  }
})();

/* ---------- جلوه‌های ظاهری ---------- */
(() => {
  // اسپات‌لایت دنبال‌کننده موس روی کارت‌ها
  let sp = 0;
  document.addEventListener("pointermove", e => {
    const el = e.target.closest && e.target.closest(".bx,.flow article"); if (!el || sp) return;
    sp = requestAnimationFrame(() => {
      sp = 0; const r = el.getBoundingClientRect();
      el.style.setProperty("--sx", e.clientX - r.left + "px"); el.style.setProperty("--sy", e.clientY - r.top + "px");
    });
  });
  // نمایش تدریجی بخش‌ها
  const io = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }), { threshold: .12 }) : null;
  $$(".reveal").forEach(el => io ? io.observe(el) : el.classList.add("in"));
  // هدر
  addEventListener("scroll", () => $(".top").classList.toggle("sc", scrollY > 30), { passive: true });
})();

/* ---------- حالت سبک خودکار: اگر دستگاه کند بود افکت‌های سنگین خاموش می‌شود ---------- */
(() => {
  const root = document.documentElement, q = location.search;
  if (q.includes("full")) return;
  if (q.includes("lite") || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)) { root.classList.add("lite"); return; }
  let f = 0, t0 = 0;
  const tick = t => {
    if (!t0) t0 = t; f++;
    if (t - t0 < 1600) requestAnimationFrame(tick);
    else if (f / ((t - t0) / 1000) < 35) root.classList.add("lite");
  };
  setTimeout(() => requestAnimationFrame(tick), 2200);
})();

/* ---------- Dark Identity: شمارنده، تیلت، نور موس ---------- */
(() => {
  const nums = $$("[data-to]");
  const run = el => {
    const to = +el.dataset.to, t0 = performance.now();
    const f = t => { const k = Math.min(1, (t - t0) / 1400); el.textContent = fa(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  };
  if ("IntersectionObserver" in window) {
    const o = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { run(x.target); o.unobserve(x.target); } }), { threshold: .6 });
    nums.forEach(n => o.observe(n));
  } else nums.forEach(n => n.textContent = fa(n.dataset.to));

})();

/* ---------- آمار زنده و بازدید ---------- */
let liveT, statT;
async function loadLive() {
  if (!sb) return;
  const { data, error } = await sb.rpc("online_now");
  if (error || !data) { $("#liveHint").textContent = "برای آمار زنده، فایل supabase-analytics.sql را در Supabase اجرا کن."; return; }
  $("#liveHint").textContent = "";
  $("#liveNow").textContent = fa(data.online); $("#liveMob").textContent = fa(data.mobile);
  $("#liveDesk").textContent = fa(data.desktop); $("#liveTab").textContent = fa(data.tablet);
}
async function loadVisitStats() {
  if (!sb) return;
  const { data, error } = await sb.rpc("visit_stats");
  if (error || !data) return;
  $("#vToday").textContent = fa(data.today); $("#vUToday").textContent = fa(data.unique_today);
  $("#vTotal").textContent = fa(data.total); $("#vUTotal").textContent = fa(data.unique_total);
  const map = {}; (data.days || []).forEach(d => map[d.day] = d.views);
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 864e5).toLocaleDateString("sv-SE", { timeZone: "Asia/Tehran" }));
  const max = Math.max(1, ...days.map(d => map[d] || 0));
  $("#bars").innerHTML = days.map(d => `<div class="bar"><b>${fa(map[d] || 0)}</b><i style="height:${Math.round(((map[d] || 0) / max) * 70)}px"></i><span>${new Date(d + "T12:00:00").toLocaleDateString("fa-IR", { month: "numeric", day: "numeric" })}</span></div>`).join("");
}
function startLive() {
  clearInterval(liveT); clearInterval(statT);
  $("#liveBox").hidden = !sb;
  if (!sb) return;
  loadLive(); loadVisitStats();
  liveT = setInterval(() => { if ($("#adminModal").hidden) { clearInterval(liveT); clearInterval(statT); } else loadLive(); }, 5000);
  statT = setInterval(loadVisitStats, 30000);
}

/* ثبت بازدید و ضربان آنلاین بودن بازدیدکننده */
(() => {
  if (!sb) return;
  const ua = navigator.userAgent;
  if (navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(ua)) return;
  let vid;
  try { vid = localStorage.getItem("soul_vid"); if (!vid) { vid = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)); localStorage.setItem("soul_vid", vid); } }
  catch { vid = "t-" + Math.random().toString(36).slice(2, 14); }
  const device = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "mobile" : "desktop";
  const isAdminNow = async () => { try { return !!(await sb.auth.getSession()).data.session; } catch { return false; } };
  const ping = async () => {
    if (document.visibilityState !== "visible" || await isAdminNow()) return;
    sb.rpc("ping", { p_visitor: vid, p_device: device, p_page: location.hash || "#home" }).then(() => {}, () => {});
  };
  (async () => {
    if (await isAdminNow()) return;
    try {
      if (!sessionStorage.getItem("soul_logged")) {
        sessionStorage.setItem("soul_logged", "1");
        let ref = null; try { ref = document.referrer ? new URL(document.referrer).hostname.slice(0, 200) : null; } catch {}
        sb.from("visits").insert({ visitor_id: vid, path: location.pathname.slice(0, 100), device, referrer: ref }).then(() => {}, () => {});
      }
    } catch {}
  })();
  ping(); setInterval(ping, 25000);
  document.addEventListener("visibilitychange", ping);
})();

/* ---------- قیمت‌های قابل تغییر (از دیتابیس خوانده می‌شود) ---------- */
function priceOf(k) { return k === "gb" ? CONFIG.pricePerGB : CONFIG.bioPlans[k].price; }
function applyPrices(map) {
  if (map.config_per_gb) CONFIG.pricePerGB = Number(map.config_per_gb);
  if (map.bio_1m) CONFIG.bioPlans.bio_1m.price = Number(map.bio_1m);
  if (map.bio_3m) CONFIG.bioPlans.bio_3m.price = Number(map.bio_3m);
}
function renderPrices() {
  $$("[data-price]").forEach(el => { el.textContent = fa(priceOf(el.dataset.price)); });
  $$("[data-save]").forEach(el => { el.textContent = fa(Math.max(0, CONFIG.bioPlans.bio_1m.price * 3 - CONFIG.bioPlans.bio_3m.price)); });
  $$("[data-pto]").forEach(el => { const v = priceOf(el.dataset.pto); el.dataset.to = v; if (el.textContent !== "۰") el.textContent = fa(v); });
  const pf = $("#priceFact"); if (pf) pf.textContent = fa(CONFIG.pricePerGB);
  setKind(kind);
  if (typeof calcRender === "function") calcRender();
}
async function loadPrices() {
  try {
    let map = {};
    if (sb) {
      const { data, error } = await sb.from("prices").select("key,value");
      if (error) throw error;
      (data || []).forEach(r => { map[r.key] = Number(r.value); });
    } else { map = JSON.parse(localStorage.getItem("soul_prices") || "{}"); }
    applyPrices(map);
  } catch (e) { console.warn("prices", e); }
  renderPrices();
}
function fillPriceForm() {
  $("#pGb").value = CONFIG.pricePerGB; $("#pB1").value = CONFIG.bioPlans.bio_1m.price; $("#pB3").value = CONFIG.bioPlans.bio_3m.price;
  $("#priceHint").textContent = "";
}
$("#savePrices").addEventListener("click", async () => {
  const vals = { config_per_gb: Number(toEn($("#pGb").value)), bio_1m: Number(toEn($("#pB1").value)), bio_3m: Number(toEn($("#pB3").value)) };
  const hint = $("#priceHint");
  if (!Object.values(vals).every(v => Number.isInteger(v) && v >= 1 && v <= 100000000)) { hint.textContent = "هر سه قیمت باید عدد صحیح بین ۱ تا ۱۰۰,۰۰۰,۰۰۰ باشد."; return; }
  const btn = $("#savePrices"); btn.disabled = true;
  try {
    if (sb) {
      for (const [key, value] of Object.entries(vals)) {
        const { data, error } = await sb.from("prices").update({ value, updated_at: new Date().toISOString() }).eq("key", key).select();
        if (error) throw error;
        if (!data || !data.length) throw new Error("forbidden");
      }
    } else { localStorage.setItem("soul_prices", JSON.stringify(vals)); }
    applyPrices(vals); renderPrices(); hint.textContent = ""; toast("قیمت‌ها ذخیره شد");
  } catch (err) {
    console.error(err);
    hint.textContent = "ذخیره نشد. فایل supabase-prices.sql را اجرا کن و مطمئن شو ایمیل ادمین در آن درست است.";
  }
  btn.disabled = false;
});
loadPrices();

/* ---------- فرم مرحله‌ای ---------- */
let wcur = 1, buyVis = false;
const cartbar = $("#cartbar");
function updateCart() { if (cartbar) cartbar.classList.toggle("show", buyVis && wcur < 4); }
function goStep(n) {
  n = Math.max(1, Math.min(4, n));
  $("#wview").style.setProperty("--dx", (n >= wcur ? -46 : 46) + "px");
  wcur = n;

if (n === 3) fillTelegramInfo();
  $$(".wstep").forEach(x => x.classList.toggle("on", +x.dataset.s === n));
  $$("#rail li").forEach(li => { const i = +li.dataset.s; li.classList.toggle("on", i === n); li.classList.toggle("done", i < n); });
  $("#rail").style.setProperty("--p", (n - 1) / 3);
  $("#wBack").hidden = n === 1;
  $(".wnav").classList.toggle("s4", n === 4);
  updateCart();
}
function validInfo() {
  const name = $("#fName").value.trim(), phone = toEn($("#fPhone").value.trim()).replace(/[\s-]/g, ""), tg = $("#fTg").value.trim().replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, "");
  let ok = true;
  if (name.length < 3) ok = fail("fName", "نام را کامل وارد کن.");
  if (!/^(\+98|0098|0)?9\d{9}$/.test(phone)) ok = fail("fPhone", "شماره موبایل معتبر نیست (مثلاً 09123456789).");
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(tg)) ok = fail("fTg", "آیدی تلگرام باید ۵ تا ۳۲ حرف انگلیسی، عدد یا _ باشد.");
  return ok;
}
function focusWizard() { const r = $("#rail").getBoundingClientRect(); if (r.top < 70 || r.top > innerHeight * .6) $("#rail").scrollIntoView({ behavior: "smooth", block: "center" }); }
function nextStep() {
  if (wcur === 3 && !validInfo()) { toast("فیلدهای قرمز را اصلاح کن"); return; }
  if (wcur === 2 && kind === "config") setGB(gbNum.value);
  goStep(wcur + 1); focusWizard();
}
$("#wNext").addEventListener("click", nextStep);
$("#wBack").addEventListener("click", () => { goStep(wcur - 1); focusWizard(); });
$("#rail").addEventListener("click", e => { const li = e.target.closest("li.done"); if (li) { goStep(+li.dataset.s); focusWizard(); } });
$("#planTabs").addEventListener("click", e => { if (e.target.closest(".plan")) setTimeout(() => { if (wcur === 1) goStep(2); }, 420); });
$("#orderForm").addEventListener("keydown", e => { if (e.key === "Enter" && wcur < 4 && e.target.tagName === "INPUT") { e.preventDefault(); nextStep(); } });
if ("IntersectionObserver" in window) new IntersectionObserver(es => { buyVis = es[0].intersectionRatio > .1; updateCart(); }, { threshold: [0, .1, .2, .5] }).observe($("#buy"));
goStep(1);
if (cartbar) cartbar.addEventListener("click", () => $("#buy").scrollIntoView({ behavior: "smooth" }));

/* ---------- کره‌ی زنده ---------- */
(() => {
  const cv = $("#globe"); if (!cv) return;
  const ctx = cv.getContext("2d"), root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W = 0, H = 0, R = 0, dpr = 1, rot = 0, vis = true, spd = 0;
  const hash = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
  const sm = t => t * t * (3 - 2 * t);
  const noise = (x, y, z) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = sm(x - xi), yf = sm(y - yi), zf = sm(z - zi); let v = 0; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) v += hash(xi + a, yi + b, zi + c) * (a ? xf : 1 - xf) * (b ? yf : 1 - yf) * (c ? zf : 1 - zf); return v; };
  const N = 2600, pts = [], land = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963229728653, x = Math.cos(th) * r, z = Math.sin(th) * r;
    const n = noise(x * 2 + 5, y * 2 + 5, z * 2 + 5) * .62 + noise(x * 4.4 + 9, y * 4.4 + 9, z * 4.4 + 9) * .38;
    const p = { x, y, z, land: n > .49 }; pts.push(p); if (p.land) land.push(p);
  }
  const arcs = Array.from({ length: 4 }, (_, i) => ({ t: -i * .35, sp: .006 + Math.random() * .004, a: null, b: null }));
  const pick = () => land[Math.floor(Math.random() * land.length)];
  const fresh = a => { a.a = pick(); do { a.b = pick(); } while (a.b === a.a || a.a.x * a.b.x + a.a.y * a.b.y + a.a.z * a.b.z > .92 || a.a.x * a.b.x + a.a.y * a.b.y + a.a.z * a.b.z < -.2); a.t = 0; a.sp = .006 + Math.random() * .004; };
  arcs.forEach(a => { const t0 = a.t; fresh(a); a.t = t0; });
  let tilt = .4, inertia = 0, dragging = false, lx = 0, ly = 0;
  const proj = (x, y, z, s) => {
    const cr = Math.cos(rot), sr = Math.sin(rot), x1 = x * cr + z * sr, z1 = -x * sr + z * cr, ct = Math.cos(tilt), st = Math.sin(tilt), y1 = y * ct - z1 * st, z2 = y * st + z1 * ct;
    return [W / 2 + x1 * R * s, H / 2 - y1 * R * s, z2];
  };
  const slerp = (a, b, t) => { const d = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)), o = Math.acos(d), so = Math.sin(o) || 1, k1 = Math.sin((1 - t) * o) / so, k2 = Math.sin(t * o) / so; return [a.x * k1 + b.x * k2, a.y * k1 + b.y * k2, a.z * k1 + b.z * k2]; };
  function size() { const r = cv.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); R = Math.min(W, H) * .38; draw(); }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    let g = ctx.createRadialGradient(W / 2, H / 2, R * .6, W / 2, H / 2, Math.min(W, H) * .5);
    g.addColorStop(0, "rgba(255,138,61,.20)"); g.addColorStop(.5, "rgba(61,139,255,.10)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    g = ctx.createRadialGradient(W / 2 - R * .35, H / 2 - R * .4, R * .1, W / 2, H / 2, R);
    g.addColorStop(0, "#16224a"); g.addColorStop(1, "#070c20");
    ctx.beginPath(); ctx.arc(W / 2, H / 2, R, 0, 7); ctx.fillStyle = g; ctx.fill();
    for (const p of pts) {
      const [x, y, z] = proj(p.x, p.y, p.z, 1), f = (z + 1) / 2;
      if (p.land) { ctx.fillStyle = `rgba(255,${150 + 60 * f | 0},62,${.12 + .85 * f})`; ctx.fillRect(x - 1.3, y - 1.3, 2.6 + f * .9, 2.6 + f * .9); }
      else if (z > -.15) { ctx.fillStyle = `rgba(120,150,255,${.06 + .3 * f})`; ctx.fillRect(x - .7, y - .7, 1.4, 1.4); }
    }
    ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(255,178,62,.35)"; ctx.beginPath(); ctx.arc(W / 2, H / 2, R * 1.015, 0, 7); ctx.stroke();
    for (const a of arcs) {
      if (a.t < 0) continue;
      for (let k = 0; k < 26; k++) {
        const tt = a.t - k * .014; if (tt < 0 || tt > 1) continue;
        const [x, y, z] = slerp(a.a, a.b, tt), lift = 1 + .24 * Math.sin(Math.PI * tt), [px, py, pz] = proj(x, y, z, lift);
        if (pz < -.1) continue;
        ctx.fillStyle = `rgba(255,${210 - k * 3},120,${(1 - k / 26) * .95})`; ctx.beginPath(); ctx.arc(px, py, k === 0 ? 3.4 : 2.2 * (1 - k / 40), 0, 7); ctx.fill();
        if (k === 0) { ctx.fillStyle = "rgba(255,178,62,.25)"; ctx.beginPath(); ctx.arc(px, py, 9, 0, 7); ctx.fill(); }
      }
    }
  }
  function step() {
    if (root.classList.contains("lite") || reduce) { draw(); return; }
    if (vis && !document.hidden) {
      rot += .0032 + spd * .002 + inertia; spd *= .96; inertia *= .95;
      for (const a of arcs) { a.t += a.sp; if (a.t > 1.25) fresh(a); }
      draw();
    }
    requestAnimationFrame(step);
  }
  const still = () => root.classList.contains("lite") || reduce;
  cv.addEventListener("pointerdown", e => { dragging = true; lx = e.clientX; ly = e.clientY; inertia = 0; cv.setPointerCapture(e.pointerId); cv.classList.add("grab"); const h = $("#dragHint"); if (h) h.classList.add("gone"); });
  cv.addEventListener("pointermove", e => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    rot += dx * .008; inertia = dx * .008; tilt = Math.max(-.25, Math.min(.95, tilt + dy * .004));
    if (still()) draw();
  });
  const endDrag = () => { dragging = false; cv.classList.remove("grab"); };
  cv.addEventListener("pointerup", endDrag); cv.addEventListener("pointercancel", endDrag);
  size(); addEventListener("resize", size);
  if ("ResizeObserver" in window) new ResizeObserver(size).observe(cv);
  if ("IntersectionObserver" in window) new IntersectionObserver(es => { vis = es[0].isIntersecting; }, { threshold: 0 }).observe(cv);
  addEventListener("pointermove", e => { spd = (e.clientX / innerWidth - .5) * 3; }, { passive: true });
  step();
})();

/* ---------- جلوه‌های حرکتی ---------- */
(() => {
  const bar = $("#progress"); let st = 0;
  const upd = () => { st = 0; const h = document.documentElement.scrollHeight - innerHeight; bar.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`; };
  addEventListener("scroll", () => { if (!st) st = requestAnimationFrame(upd); }, { passive: true }); upd();
  const hero = $(".hero"); let pt = 0, mx = 0, my = 0;
  addEventListener("pointermove", e => {
    mx = (e.clientX / innerWidth - .5) * 2; my = (e.clientY / innerHeight - .5) * 2;
    if (!pt) pt = requestAnimationFrame(() => { pt = 0; hero.style.setProperty("--px", mx.toFixed(3)); hero.style.setProperty("--py", my.toFixed(3)); });
  }, { passive: true });
  $$(".mag").forEach(el => {
    el.addEventListener("pointermove", e => { const r = el.getBoundingClientRect(); el.style.translate = `${((e.clientX - r.left) / r.width - .5) * 14}px ${((e.clientY - r.top) / r.height - .5) * 10}px`; });
    el.addEventListener("pointerleave", () => { el.style.translate = ""; });
  });
  document.addEventListener("click", e => {
    const b = e.target.closest(".btn"); if (!b) return;
    const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height), rp = document.createElement("i");
    rp.className = "rp"; rp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
    b.appendChild(rp); setTimeout(() => rp.remove(), 750);
  });
})();

/* ---------- ماشین‌حساب زنده صفحه اول ---------- */
var calcRender;
(() => {
  const cr = $("#cRange"); if (!cr) return;
  const odo = $("#cOdo"), D = "۰۱۲۳۴۵۶۷۸۹";
  let gb = 10, cols = [], used = false, lastMood = "";
  function build(str) {
    odo.innerHTML = ""; cols = [];
    [...str].forEach(ch => {
      const k = D.indexOf(ch);
      if (k < 0) { const s = document.createElement("span"); s.className = "sep"; s.textContent = ch; odo.appendChild(s); cols.push(null); }
      else { const c = document.createElement("span"), r = document.createElement("span"); c.className = "dg"; r.className = "reel"; r.innerHTML = [...D].map(d => `<i>${d}</i>`).join(""); c.appendChild(r); odo.appendChild(c); cols.push(r); }
    });
  }
  function setOdo(str) {
    if (cols.length !== str.length) build(str);
    [...str].forEach((ch, i) => { const r = cols[i], k = D.indexOf(ch); if (r && k >= 0) { r.style.transitionDelay = (i * 35) + "ms"; r.style.transform = `translateY(${-k * 1.25}em)`; } });
  }
  const mood = g => g <= 10 ? "شروع سبک" : g <= 30 ? "مناسب استفاده روزمره" : g <= 100 ? "مناسب کاربر پرمصرف" : g <= 250 ? "مناسب خانواده یا کار حرفه‌ای" : "حجم خیلی بالا";
  calcRender = function () {
    const price = gb * CONFIG.pricePerGB;
    setOdo(fa(price));
    $("#cGb").textContent = fa(gb);
    $("#cRing").style.strokeDashoffset = 100 - Math.max(2, (gb / CONFIG.maxGB) * 100);
    cr.value = gb; cr.style.setProperty("--p", ((gb - 1) / (CONFIG.maxGB - 1)) * 100 + "%");
    const m = mood(gb), el = $("#cMood");
    if (m !== lastMood) { lastMood = m; el.textContent = m; el.style.animation = "none"; void el.offsetWidth; el.style.animation = ""; }
    $$("#cChips button").forEach(b => b.classList.toggle("on", +b.dataset.g === gb));
    const bio = CONFIG.bioPlans.bio_1m.price, tip = $("#cTip");
    if (price >= bio) { $("#cTipTxt").textContent = `با ${fa(bio)} تومان می‌توانی اشتراک Bio VPN یک‌ماهه دو کاربره نامحدود بگیری.`; tip.hidden = false; } else tip.hidden = true;
    const p = $(".calc-price"); p.classList.remove("bump"); void p.offsetWidth; p.classList.add("bump");
  };
  cr.addEventListener("input", () => { gb = clampGB(cr.value); used = true; $("#calc").classList.remove("idle"); calcRender(); });
  $("#cChips").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { gb = +b.dataset.g; $("#calc").classList.remove("idle"); calcRender(); } });
  $("#cGo").addEventListener("click", () => {
    setKind("config"); setGB(gb); goStep(3);
    $("#buy").scrollIntoView({ behavior: "smooth" });
    toast(`${fa(gb)} گیگ انتخاب شد؛ مشخصاتت را وارد کن`);
  });
  $("#cTipGo").addEventListener("click", () => { setKind("bio"); goStep(2); $("#buy").scrollIntoView({ behavior: "smooth" }); });
  build(fa(gb * CONFIG.pricePerGB)); requestAnimationFrame(calcRender);
})();

/* ---------- باز کردن لینک ربات داخل مینی‌اپ تلگرام ---------- */
document.addEventListener("click", e => {
  const a = e.target.closest("a[data-bot]"); if (!a) return;
  const w = window.Telegram && window.Telegram.WebApp;
  if (w && w.openTelegramLink) { e.preventDefault(); w.openTelegramLink(a.href); }
});

/* ---------- وضعیت سرویس (نمایش روی سایت + کنترل از پنل ادمین) ---------- */
const SVC = {
  ok:   { dot: "ok",   def: "همه‌چیز عادی است" },
  warn: { dot: "warn", def: "اختلال موقت در بعضی سرورها" },
  down: { dot: "down", def: "سرویس موقتاً قطع است" },
};
let svcNow = { level: "ok", message: "" };
function showStatus(st) {
  const lv = SVC[st.level] ? st.level : "ok", msg = (st.message || "").trim() || SVC[lv].def;
  svcNow = { level: lv, message: st.message || "" };
  const pill = $("#svc"), banner = $("#svcBanner");
  if (pill) { pill.dataset.lv = lv; $("#svcTxt").textContent = msg; }
  if (banner) { banner.hidden = lv === "ok"; banner.dataset.lv = lv; banner.textContent = msg; }
  const sel = $("#svcSel"); if (sel) { $$("#svcSel button").forEach(b => b.classList.toggle("on", b.dataset.lv === lv)); const m = $("#svcMsg"); if (m && document.activeElement !== m) m.value = st.message || ""; }
}
async function loadStatus() {
  try {
    if (sb) { const { data, error } = await sb.from("site_status").select("level,message").eq("id", 1).maybeSingle(); if (!error && data) showStatus(data); }
    else showStatus(JSON.parse(localStorage.getItem("soul_status") || "{}"));
  } catch { /* بدون تغییر */ }
}
$("#svcSel").addEventListener("click", e => { const b = e.target.closest("button[data-lv]"); if (b) { $$("#svcSel button").forEach(x => x.classList.toggle("on", x === b)); svcNow.level = b.dataset.lv; } });
$("#svcSave").addEventListener("click", async () => {
  const level = svcNow.level, message = $("#svcMsg").value.trim().slice(0, 200), hint = $("#svcHint");
  try {
    if (sb) {
      const { data, error } = await sb.from("site_status").update({ level, message, updated_at: new Date().toISOString() }).eq("id", 1).select();
      if (error || !data || !data.length) throw error || new Error("forbidden");
    } else localStorage.setItem("soul_status", JSON.stringify({ level, message }));
    showStatus({ level, message }); hint.textContent = ""; toast("وضعیت سرویس ذخیره شد");
  } catch (err) { console.error(err); hint.textContent = "ذخیره نشد. فایل supabase-bot-suite.sql را اجرا کرده‌ای؟"; }
});
loadStatus(); setInterval(() => { if (document.visibilityState === "visible") loadStatus(); }, 60000);
