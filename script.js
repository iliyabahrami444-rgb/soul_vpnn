/* ================= تنظیمات (اینجا را ویرایش کن) ================= */
const CONFIG = {
  pricePerGB: 5600,
  bioPlans: {
    bio_1m: { name: "Bio VPN یک‌ماهه", price: 250000, months: 1 },
    bio_3m: { name: "Bio VPN سه‌ماهه", price: 450000, months: 3 },
  },
  minGB: 1,
  maxGB: 500,
  // --- Supabase (از Project Settings > API بردار). خالی بگذاری، سایت روی localStorage کار می‌کند ---
  supabaseUrl: "", // مثل https://abcdxyz.supabase.co
  supabaseKey: "", // کلید anon / public (نه service_role!)
  adminTelegram: "YOUR_TELEGRAM_ID", // آیدی تلگرام خودت بدون @ (برای دکمه ارسال رسید)
  storageKey: "soulvpn_orders_v1",
};
/* ================================================================ */
// مقادیر config.js (اگر پر باشند) روی مقادیر بالا اولویت دارند
Object.entries(window.SOUL_CONFIG || {}).forEach(([k, v]) => {
  if (v) CONFIG[k] = String(v).trim();
});

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fa = (n) => Number(n).toLocaleString("fa-IR");
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[
        c
      ])
  );
const toEn = (s) =>
  String(s)
    .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));

/* ---------- ذخیره‌سازی ---------- */
const store = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(CONFIG.storageKey)) || [];
    } catch {
      return [];
    }
  },
  set(v) {
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify(v));
    } catch {}
  },
};

/* ---------- لایه دیتابیس (Supabase یا localStorage) ---------- */
const sb =
  CONFIG.supabaseUrl && CONFIG.supabaseKey && window.supabase
    ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey)
    : null;
const fromRow = (r) => ({
  no: r.order_no,
  name: r.name,
  phone: r.phone,
  tg: r.telegram,
  gb: r.gb,
  price: Number(r.price),
  note: r.note || "",
  status: r.status,
  at: Date.parse(r.created_at),
  kind: r.kind || "config",
  plan: r.plan || null,
  bioUser: r.bio_username || "",
  bioPass: r.bio_password || "",
});

// تولید نام کاربری/رمز تصادفی (فقط برای حالت آزمایشی بدون Supabase؛ در حالت واقعی دیتابیس می‌سازد)
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_";
function genCred(n) {
  let out = "";
  while (out.length < n) {
    const b = crypto.getRandomValues(new Uint8Array(32));
    for (const v of b) {
      if (v < 252 && out.length < n) out += ALPHA[v % 63];
    }
  }
  return out;
}
const db = {
  async add(o) {
    if (!sb) {
      const l = store.get();
      l.unshift(o);
      store.set(l);
      return;
    }
    const { error } = await sb
      .from("orders")
      .insert({
        order_no: o.no,
        name: o.name,
        phone: o.phone,
        telegram: o.tg,
        gb: o.gb,
        price: o.price,
        note: o.note || null,
        kind: o.kind || "config",
        plan: o.plan || null,
      });
    if (error) throw error;
  },
  async list() {
    if (!sb) return store.get();
    const { data, error } = await sb
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data.map(fromRow);
  },
  async track(no, tg) {
    no = no.trim().toUpperCase();
    tg = tg.trim().replace(/^@/, "").toLowerCase();
    if (!sb) {
      const o = store
        .get()
        .find((x) => x.no === no && x.tg.toLowerCase() === tg);
      return o
        ? {
            status: o.status,
            gb: o.gb,
            price: o.price,
            at: o.at,
            kind: o.kind || "config",
            plan: o.plan || null,
            user: o.status === "done" ? o.bioUser || "" : "",
            pass: o.status === "done" ? o.bioPass || "" : "",
          }
        : null;
    }
    const { data, error } = await sb.rpc("track_order", {
      p_order_no: no,
      p_telegram: tg,
    });
    if (error) throw error;
    const r = data && data[0];
    return r
      ? {
          status: r.status,
          gb: r.gb,
          price: Number(r.price),
          at: Date.parse(r.created_at),
          kind: r.kind || "config",
          plan: r.plan || null,
          user: r.bio_username || "",
          pass: r.bio_password || "",
        }
      : null;
  },
  async setStatus(no, status) {
    if (!sb) {
      const l = store.get(),
        o = l.find((x) => x.no === no);
      if (o) {
        o.status = status;
        if (o.kind === "bio" && status !== "pending" && !o.bioUser) {
          o.bioUser = genCred(7);
          while (!/^[A-Za-z]/.test(o.bioUser)) o.bioUser = genCred(7);
          o.bioPass = genCred(7);
        }
      }
      store.set(l);
      return;
    }
    const { error } = await sb
      .from("orders")
      .update({ status })
      .eq("order_no", no);
    if (error) throw error;
  },
  async remove(no) {
    if (!sb) {
      store.set(store.get().filter((x) => x.no !== no));
      return;
    }
    const { error } = await sb.from("orders").delete().eq("order_no", no);
    if (error) throw error;
  },
  async clear() {
    if (!sb) {
      store.set([]);
      return;
    }
    const { error } = await sb.from("orders").delete().neq("order_no", "");
    if (error) throw error;
  },
};

/* ---------- ابزارها ---------- */
let toastT;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("show"), 2200);
}
async function copy(text, msg = "کپی شد") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const a = document.createElement("textarea");
    a.value = text;
    document.body.appendChild(a);
    a.select();
    document.execCommand("copy");
    a.remove();
  }
  toast(msg);
}
function openModal(id) {
  $(id).hidden = false;
  document.body.style.overflow = "hidden";
}
function closeModal(el) {
  el.hidden = true;
  if (!$$(".modal").some((m) => !m.hidden)) document.body.style.overflow = "";
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) closeModal(e.target.closest(".modal"));
  else if (
    e.target.classList.contains("modal") &&
    !e.target.classList.contains("full")
  )
    closeModal(e.target);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape")
    $$(".modal").forEach((m) => !m.hidden && closeModal(m));
});

/* ---------- قیمت و حجم ---------- */
const gbNum = $("#gbNum"),
  gbRange = $("#gbRange");
let shown = 0,
  tween;
function clampGB(v) {
  v = Math.round(Number(toEn(v)) || CONFIG.minGB);
  return Math.min(CONFIG.maxGB, Math.max(CONFIG.minGB, v));
}
function animateTotal(to) {
  cancelAnimationFrame(tween);
  const from = shown,
    t0 = performance.now();
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / 380),
      e = 1 - Math.pow(1 - k, 3);
    shown = Math.round(from + (to - from) * e);
    $("#totalNum").textContent = fa(shown);
    if (k < 1) tween = requestAnimationFrame(tick);
  };
  tween = requestAnimationFrame(tick);
}
function setGB(v, fromInput) {
  v = clampGB(v);
  if (!fromInput) gbNum.value = v;
  gbRange.value = v;
  gbRange.style.setProperty(
    "--p",
    ((v - CONFIG.minGB) / (CONFIG.maxGB - CONFIG.minGB)) * 100 + "%"
  );
  $("#calcLine").textContent = `${fa(v)} گیگ × ${fa(CONFIG.pricePerGB)} تومان`;
  animateTotal(v * CONFIG.pricePerGB);
  $$("#chips button").forEach((b) =>
    b.classList.toggle("on", +b.dataset.gb === v)
  );
  return v;
}
gbRange.addEventListener("input", () => setGB(gbRange.value));
gbNum.addEventListener("input", () => {
  if (gbNum.value !== "") setGB(gbNum.value, true);
});
gbNum.addEventListener("blur", () => setGB(gbNum.value));
$$(".step").forEach((b) =>
  b.addEventListener("click", () =>
    setGB(clampGB(gbNum.value) + +b.dataset.step)
  )
);
$("#chips").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) setGB(b.dataset.gb);
});
$("#priceFact").textContent = fa(CONFIG.pricePerGB);
setGB(10);
/* ---------- نوع سفارش: کانفیگ حجمی یا Bio VPN ---------- */
let kind = "config";
const bioKey = () =>
  (document.querySelector('input[name="bioPlan"]:checked') || {}).value ||
  "bio_1m";
function updateBio() {
  const p = CONFIG.bioPlans[bioKey()];
  $$(".bio-card").forEach((c) =>
    c.classList.toggle("on", c.querySelector("input").checked)
  );
  $("#calcLine").textContent = `${p.name} · دو کاربره نامحدود`;
  animateTotal(p.price);
}
function setKind(k) {
  kind = k;
  $$("#planTabs .plan").forEach((b) => {
    const on = b.dataset.kind === k;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on);
  });
  $("#cfgBox").hidden = k !== "config";
  $("#bioBox").hidden = k !== "bio";
  if (k === "config") setGB(gbNum.value);
  else updateBio();
}
$("#planTabs").addEventListener("click", (e) => {
  const b = e.target.closest(".plan");
  if (b) setKind(b.dataset.kind);
});
$$('input[name="bioPlan"]').forEach((r) =>
  r.addEventListener("change", updateBio)
);
$("#copyCard").addEventListener("click", () =>
  copy("6219861950186808", "شماره کارت کپی شد")
);
$("#cardNum").addEventListener("click", () =>
  copy("6219861950186808", "شماره کارت کپی شد")
);

/* ---------- ثبت سفارش ---------- */
const form = $("#orderForm");
function fail(id, msg) {
  const i = $("#" + id);
  i.classList.remove("bad");
  void i.offsetWidth;
  i.classList.add("bad");
  $(`.err[data-for="${id}"]`).textContent = msg;
  return false;
}
$$("#orderForm input, #orderForm textarea").forEach((i) =>
  i.addEventListener("input", () => {
    i.classList.remove("bad");
    const e = $(`.err[data-for="${i.id}"]`);
    if (e) e.textContent = "";
  })
);
const newOrderNo = () => "SV-" + Math.floor(10000 + Math.random() * 89999);

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("#fName").value.trim();
  const phone = toEn($("#fPhone").value.trim()).replace(/[\s-]/g, "");
  const tg = $("#fTg")
    .value.trim()
    .replace(/^@/, "")
    .replace(/^https?:\/\/t\.me\//i, "");
  let ok = true;
  if (name.length < 3) ok = fail("fName", "نام را کامل وارد کن.");
  if (!/^(\+98|0098|0)?9\d{9}$/.test(phone))
    ok = fail("fPhone", "شماره موبایل معتبر نیست (مثلاً 09123456789).");
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(tg))
    ok = fail("fTg", "آیدی تلگرام باید ۵ تا ۳۲ حرف انگلیسی، عدد یا _ باشد.");
  if (!ok) {
    toast("فیلدهای قرمز را اصلاح کن");
    return;
  }

  const bk = kind === "bio" ? bioKey() : null,
    btn = form.querySelector("button[type=submit]");
  const gb = kind === "bio" ? 0 : clampGB(gbNum.value);
  const price =
    kind === "bio" ? CONFIG.bioPlans[bk].price : gb * CONFIG.pricePerGB;
  const order = {
    no: newOrderNo(),
    name,
    phone,
    tg,
    gb,
    price,
    kind,
    plan: bk,
    note: $("#fNote").value.trim(),
    status: "pending",
    at: Date.now(),
  };
  const what =
    kind === "bio"
      ? `${CONFIG.bioPlans[bk].name} (دو کاربره نامحدود)`
      : `${fa(gb)} گیگ`;
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = "در حال ثبت…";
  try {
    for (let t = 0; ; t++) {
      try {
        await db.add(order);
        break;
      } catch (err) {
        if (err.code === "23505" && t < 4) order.no = newOrderNo();
        else throw err;
      }
    }
  } catch (err) {
    console.error(err);
    const m = String((err && err.message) || ""),
      c = String((err && err.code) || "");
    toast(
      /PGRST204|42703/.test(c) || /column/i.test(m)
        ? "دیتابیس آپدیت نشده؛ فایل supabase-bio-plan.sql را اجرا کن"
        : c === "42501"
        ? "ثبت توسط قوانین دیتابیس رد شد؛ SQL را دوباره اجرا کن"
        : c === "23514"
        ? "مقادیر سفارش با قیدهای دیتابیس نمی‌خواند"
        : "ثبت نشد. اینترنت را بررسی و دوباره تلاش کن"
    );
    btn.disabled = false;
    btn.textContent = label;
    return;
  }
  btn.disabled = false;
  btn.textContent = label;

  try {
    localStorage.setItem("soul_last", JSON.stringify({ no: order.no, tg }));
  } catch {}
  $("#tNo").value = order.no;
  $("#tTg").value = "@" + tg;
  $("#okNo").textContent = order.no;
  $("#okSummary").textContent = `${what} · ${fa(order.price)} تومان`;
  const msg = `سلام، رسید پرداخت سفارش ${order.no}\nپلن: ${ kind === "bio" ? CONFIG.bioPlans[bk].name + " (دو کاربره نامحدود)" : gb + " گیگ" }\nمبلغ: ${order.price.toLocaleString("en")} تومان\nآیدی من: @${tg}`;
  $("#okTg").href = `https://t.me/${ CONFIG.adminTelegram }?text=${encodeURIComponent(msg)}`;
  $("#okCopy").onclick = () => copy(order.no, "شماره پیگیری کپی شد");
  openModal("#okModal");
  form.reset();
  setKind(kind);
});

/* ---------- پنل ادمین ---------- */
function planLabel(o) {
  return o.kind === "bio"
    ? `Bio VPN ${ (CONFIG.bioPlans[o.plan] || {}).months === 3 ? "سه‌ماهه" : "یک‌ماهه" } · دو کاربره نامحدود`
    : `کانفیگ حجمی · ${fa(o.gb)} گیگ`;
}
const STATUS = {
  pending: "در انتظار پرداخت",
  paid: "پرداخت شده",
  done: "کانفیگ تحویل شد",
};
const NEXT = { pending: "paid", paid: "done", done: "pending" };
const NEXT_LABEL = {
  pending: "تأیید پرداخت",
  paid: "ثبت تحویل کانفیگ",
  done: "برگشت به انتظار",
};
let filter = "all",
  query = "",
  cache = [],
  poll;

async function isAdmin() {
  if (!sb) return sessionStorage.getItem("soul_admin") === "1";
  const { data } = await sb.auth.getSession();
  return !!data.session;
}
async function loadAdmin() {
  try {
    cache = await db.list();
    renderAdmin();
  } catch (err) {
    console.error(err);
    toast("خواندن سفارش‌ها ناموفق بود: " + (err.message || ""));
  }
}
async function showAdmin() {
  openModal("#adminModal");
  startLive();
  await loadAdmin();
  clearInterval(poll);
  poll = setInterval(() => {
    if (!$("#adminModal").hidden) loadAdmin();
    else clearInterval(poll);
  }, 15000);
}
$("#loginEmailWrap").hidden = !sb;
$("#dbState").textContent = sb
  ? "اتصال دیتابیس: برقرار"
  : CONFIG.supabaseUrl && CONFIG.supabaseKey
  ? "کتابخانه Supabase لود نشد؛ صفحه را رفرش کن یا VPN را عوض کن."
  : "کلیدهای Supabase خالی‌اند (حالت آزمایشی)";
$("#adminOpen").addEventListener("click", async () => {
  if (await isAdmin()) return showAdmin();
  $("#adminPass").value = "";
  $("#loginErr").textContent = "";
  openModal("#loginModal");
  setTimeout(
    () =>
      ($("#loginEmailWrap").hidden
        ? $("#adminPass")
        : $("#adminEmail")
      ).focus(),
    60
  );
});
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const bad = (msg) => {
    $("#loginErr").textContent = msg;
    const i = $("#adminPass");
    i.classList.remove("bad");
    void i.offsetWidth;
    i.classList.add("bad");
  };
  if (sb) {
    let error;
    try {
      ({ error } = await sb.auth.signInWithPassword({
        email: $("#adminEmail").value.trim(),
        password: $("#adminPass").value,
      }));
    } catch (err) {
      error = err;
    }
    if (error) {
      const m = String(error.message || "");
      return bad(
        /invalid login/i.test(m)
          ? "ایمیل یا رمز اشتباه است (یا کاربر ادمین در Supabase ساخته نشده)."
          : /confirm/i.test(m)
          ? "ایمیل این کاربر در Supabase تأیید نشده (Auto Confirm را روشن کن)."
          : "خطا: " + m
      );
    }
  } else {
    if ($("#adminPass").value !== (CONFIG.adminPassword || "soul@2026"))
      return bad("رمز اشتباه است.");
    sessionStorage.setItem("soul_admin", "1");
  }
  closeModal($("#loginModal"));
  showAdmin();
});
$("#logoutBtn").addEventListener("click", async () => {
  if (sb) await sb.auth.signOut();
  sessionStorage.removeItem("soul_admin");
  clearInterval(poll);
  closeModal($("#adminModal"));
  toast("از پنل خارج شدی");
});
$("#adminSearch").addEventListener("input", (e) => {
  query = e.target.value.trim().toLowerCase();
  renderAdmin();
});
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  filter = b.dataset.f;
  $$("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
  renderAdmin();
});
$("#clearBtn").addEventListener("click", async () => {
  if (cache.length && confirm("همه سفارش‌ها برای همیشه حذف شوند؟")) {
    try {
      await db.clear();
      toast("همه حذف شد");
      loadAdmin();
    } catch {
      toast("حذف ناموفق بود");
    }
  }
});
$("#exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(cache, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "soulvpn-orders.json";
  a.click();
  URL.revokeObjectURL(a.href);
});
$("#orderList").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  if (b.dataset.act === "cp") return copy(b.dataset.v, "کپی شد");
  const o = cache.find((x) => x.no === b.dataset.no);
  if (!o) return;
  try {
    if (b.dataset.act === "tg") return copy("@" + o.tg, "آیدی کپی شد");
    if (b.dataset.act === "next") await db.setStatus(o.no, NEXT[o.status]);
    if (b.dataset.act === "del") {
      if (!confirm(`سفارش ${o.no} حذف شود؟`)) return;
      await db.remove(o.no);
    }
    loadAdmin();
  } catch (err) {
    console.error(err);
    toast("عملیات ناموفق بود");
  }
});
function renderAdmin() {
  const all = cache;
  $("#stCount").textContent = fa(all.length);
  $("#stGb").textContent = fa(all.reduce((s, o) => s + o.gb, 0));
  $("#stSum").textContent = fa(all.reduce((s, o) => s + o.price, 0));
  $("#stPend").textContent = fa(
    all.filter((o) => o.status === "pending").length
  );
  const rows = all.filter(
    (o) =>
      (filter === "all" || o.status === filter) &&
      (!query ||
        [o.no, o.name, o.tg, o.phone].some((v) =>
          String(v).toLowerCase().includes(query)
        ))
  );
  $("#orderList").innerHTML = rows.length
    ? rows
        .map(
          (o, i) => ` <article class="o" style="animation-delay:${Math.min(i, 8) * 40}ms"> <div class="o-head"><span class="o-no" dir="ltr">${esc( o.no )}</span><span class="badge ${o.status}">${STATUS[o.status]}</span></div> <div class="o-grid"> <div><span>نام کاربر</span><b>${esc(o.name)}</b></div> <div><span>آیدی تلگرام</span><b dir="ltr" style="text-align:right">@${esc( o.tg )}</b></div> <div><span>شماره تماس</span><b dir="ltr" style="text-align:right">${esc( o.phone )}</b></div> <div><span>نوع سفارش</span><b><span class="o-kind ${o.kind}">${ o.kind === "bio" ? "Bio VPN" : "کانفیگ" }</span> ${planLabel(o)}</b></div> <div><span>مبلغ</span><b>${fa(o.price)} تومان</b></div> <div><span>زمان ثبت</span><b>${new Date(o.at).toLocaleString( "fa-IR" )}</b></div> ${ o.note ? `<div style="grid-column:1/-1"><span>توضیحات</span><b>${esc( o.note )}</b></div>` : "" } ${ o.kind === "bio" && o.bioUser ? `<div class="cred" style="grid-column:1/-1"><div><span>نام کاربری</span><code>${esc( o.bioUser )}</code><button type="button" data-act="cp" data-v="${esc( o.bioUser )}">کپی</button></div><div><span>رمز عبور</span><code>${esc( o.bioPass )}</code><button type="button" data-act="cp" data-v="${esc( o.bioPass )}">کپی</button></div><p class="cred-hint">این اکانت را با همین مشخصات در پنل Bio VPN بساز.</p></div>` : "" } </div> <div class="o-act"> <button class="btn primary sm" data-act="next" data-no="${esc(o.no)}">${ NEXT_LABEL[o.status] }</button> <button class="btn ghost sm" data-act="tg" data-no="${esc( o.no )}">کپی آیدی تلگرام</button> <a class="btn ghost sm" target="_blank" rel="noopener" href="https://t.me/${esc( o.tg )}">باز کردن چت</a> <button class="btn ghost sm danger" data-act="del" data-no="${esc( o.no )}">حذف</button> </div> </article>`
        )
        .join("")
    : `<div class="empty">سفارشی پیدا نشد.</div>`;
}

/* ---------- چشم زنده ---------- */
(() => {
  const iris = $("#iris-g"),
    lid = $("#lid"),
    eye = $("#eye");
  const move = (x, y) => {
    const r = eye.getBoundingClientRect(),
      cx = r.left + r.width / 2,
      cy = r.top + r.height * 0.55;
    const dx = Math.max(-1, Math.min(1, (x - cx) / (innerWidth / 2))),
      dy = Math.max(-1, Math.min(1, (y - cy) / (innerHeight / 2)));
    iris.style.transform = `translate(${dx * 38}px,${dy * 16}px)`;
  };
  let ex = 0,
    ey = 0,
    et = 0;
  addEventListener("pointermove", (e) => {
    ex = e.clientX;
    ey = e.clientY;
    if (!et)
      et = requestAnimationFrame(() => {
        et = 0;
        move(ex, ey);
      });
  });
  addEventListener("deviceorientation", (e) => {
    if (e.gamma != null)
      move(innerWidth / 2 + e.gamma * 8, innerHeight / 2 + (e.beta - 45) * 6);
  });
  const blink = () => {
    lid.setAttribute("height", 230);
    setTimeout(() => lid.setAttribute("height", 0), 130);
    setTimeout(blink, 2200 + Math.random() * 3500);
  };
  setTimeout(blink, 2500);
  const g = $(".glitch");
  setInterval(() => {
    g.classList.add("on");
    setTimeout(() => g.classList.remove("on"), 160);
  }, 4200);
  eye.addEventListener("click", () => {
    lid.setAttribute("height", 230);
    setTimeout(() => lid.setAttribute("height", 0), 160);
  });
})();

/* ---------- پس‌زمینه ذرات سبز ---------- */
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = $("#bg"),
    x = c.getContext("2d");
  let w,
    h,
    pts = [],
    m = { x: -999, y: -999 };
  const init = () => {
    w = c.width = innerWidth;
    h = c.height = innerHeight;
    const n = Math.min(38, Math.floor((w * h) / 30000));
    pts = Array.from({ length: n }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      r: Math.random() * 1.5 + 0.5,
    }));
  };
  addEventListener("resize", init);
  addEventListener("pointermove", (e) => {
    m.x = e.clientX;
    m.y = e.clientY;
  });
  let last = 0;
  (function loop(t) {
    if (document.documentElement.classList.contains("lite")) {
      x.clearRect(0, 0, w, h);
      return;
    }
    if (t - last < 32) {
      requestAnimationFrame(loop);
      return;
    }
    last = t;
    x.clearRect(0, 0, w, h);
    for (const p of pts) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0 || p.x > w) p.vx *= -1;
      if (p.y < 0 || p.y > h) p.vy *= -1;
      x.fillStyle = "rgba(77,255,61,.55)";
      x.beginPath();
      x.arc(p.x, p.y, p.r, 0, 7);
      x.fill();
      for (const q of pts) {
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < 120) {
          x.strokeStyle = `rgba(77,255,61,${(1 - d / 120) * 0.14})`;
          x.beginPath();
          x.moveTo(p.x, p.y);
          x.lineTo(q.x, q.y);
          x.stroke();
        }
      }
      const dm = Math.hypot(p.x - m.x, p.y - m.y);
      if (dm < 170) {
        x.strokeStyle = `rgba(157,255,160,${(1 - dm / 170) * 0.5})`;
        x.beginPath();
        x.moveTo(p.x, p.y);
        x.lineTo(m.x, m.y);
        x.stroke();
      }
    }
    requestAnimationFrame(loop);
  })(performance.now() + 33);
  init();
})();

/* ---------- پیگیری سفارش ---------- */
(() => {
  try {
    const l = JSON.parse(localStorage.getItem("soul_last"));
    if (l) {
      $("#tNo").value = l.no;
      $("#tTg").value = "@" + l.tg;
    }
  } catch {}
  const LV = { pending: 1, paid: 2, done: 3 };
  const MSG = {
    pending:
      "سفارشت ثبت شده و منتظر <b>تأیید پرداخت</b> است. اگر واریز کرده‌ای، رسید را در تلگرام بفرست.",
    paid: "پرداختت <b>تأیید شد</b>. کانفیگ به‌زودی در تلگرام برایت ارسال می‌شود.",
    done: "کانفیگ <b>تحویل داده شد</b>. پیام‌های تلگرامت را بررسی کن.",
  };
  const msgFor = (r) =>
    r.kind === "bio"
      ? {
          pending: MSG.pending,
          paid: "پرداختت <b>تأیید شد</b>. اکانت Bio VPN در حال آماده‌سازی است؛ بعد از تحویل، نام کاربری و رمز عبور همین‌جا نمایش داده می‌شود.",
          done: "اکانت Bio VPN <b>تحویل داده شد</b>. با اطلاعات زیر وارد شو.",
        }[r.status]
      : MSG[r.status];
  const credBox = (r) =>
    r.kind === "bio" && r.status === "done" && r.user
      ? `<div class="cred"><div><span>نام کاربری</span><code>${esc( r.user )}</code><button type="button" data-cp="${esc( r.user )}">کپی</button></div><div><span>رمز عبور</span><code>${esc( r.pass )}</code><button type="button" data-cp="${esc( r.pass )}">کپی</button></div><p class="cred-hint">این اطلاعات را با کسی به اشتراک نگذار.</p></div>`
      : "";
  const form = $("#trackForm"),
    box = $("#trackRes");
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cp]");
    if (b) copy(b.dataset.cp, "کپی شد");
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const no = $("#tNo").value,
      tg = $("#tTg").value,
      btn = form.querySelector("button");
    if (!no.trim() || !tg.trim()) {
      toast("هر دو فیلد را پر کن");
      return;
    }
    btn.disabled = true;
    const t = btn.textContent;
    btn.textContent = "در حال بررسی…";
    try {
      const r = await db.track(no, tg);
      box.hidden = false;
      if (!r)
        box.innerHTML = `<p class="tr-bad">سفارشی با این شماره پیگیری و آیدی پیدا نشد.</p>`;
      else {
        const lv = LV[r.status],
          steps = ["ثبت سفارش", "تأیید پرداخت", "تحویل کانفیگ"];
        box.innerHTML = `<ol class="tl">${steps .map( (n, i) => `<li class="${i < lv ? "done" : i === lv ? "cur" : ""}"><i>${ i < lv ? "✓" : fa(i + 1) }</i>${n}</li>` ) .join("")}</ol> <p class="tr-msg">${msgFor(r)}</p> ${credBox(r)} <div class="tr-meta"><span>${ r.kind === "bio" ? `${ (CONFIG.bioPlans[r.plan] || {}).months === 3 ? "Bio VPN سه‌ماهه" : "Bio VPN یک‌ماهه" } · دو کاربره` : fa(r.gb) + " گیگ" }</span><span>${fa(r.price)} تومان</span><span>${new Date( r.at ).toLocaleDateString("fa-IR")}</span></div>`;
      }
    } catch (err) {
      console.error(err);
      toast(
        /too_many/i.test(err.message || "")
          ? "تلاش‌های زیاد؛ ۱۵ دقیقه دیگر دوباره امتحان کن"
          : "بررسی ناموفق بود. دوباره تلاش کن"
      );
    }
    btn.disabled = false;
    btn.textContent = t;
  });
})();

/* ---------- جلوه‌های ظاهری ---------- */
(() => {
  // اسپات‌لایت دنبال‌کننده موس روی کارت‌ها
  let sp = 0;
  document.addEventListener("pointermove", (e) => {
    const el = e.target.closest && e.target.closest(".card,.step-list article");
    if (!el || sp) return;
    sp = requestAnimationFrame(() => {
      sp = 0;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", e.clientX - r.left + "px");
      el.style.setProperty("--my", e.clientY - r.top + "px");
    });
  });
  // کارت بانکی سه‌بعدی
  const cb = $("#cardBox");
  cb.insertAdjacentHTML("beforeend", '<span class="shine"></span>');
  cb.addEventListener("pointermove", (e) => {
    const r = cb.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width - 0.5,
      y = (e.clientY - r.top) / r.height - 0.5;
    cb.style.transform = `perspective(700px) rotateY(${x * 14}deg) rotateX(${ -y * 14 }deg) translateZ(0)`;
  });
  cb.addEventListener("pointerleave", () => (cb.style.transform = ""));
  // نمایش تدریجی بخش‌ها
  const io =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (es) =>
            es.forEach((x) => {
              if (x.isIntersecting) {
                x.target.classList.add("in");
                io.unobserve(x.target);
              }
            }),
          { threshold: 0.12 }
        )
      : null;
  $$(".reveal").forEach((el) => (io ? io.observe(el) : el.classList.add("in")));
  // هدر
  addEventListener(
    "scroll",
    () => $(".top").classList.toggle("sc", scrollY > 30),
    { passive: true }
  );
})();

/* ---------- حالت سبک خودکار: اگر دستگاه کند بود افکت‌های سنگین خاموش می‌شود ---------- */
(() => {
  const root = document.documentElement,
    q = location.search;
  if (q.includes("full")) return;
  if (
    q.includes("lite") ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)
  ) {
    root.classList.add("lite");
    return;
  }
  let f = 0,
    t0 = 0;
  const tick = (t) => {
    if (!t0) t0 = t;
    f++;
    if (t - t0 < 1600) requestAnimationFrame(tick);
    else if (f / ((t - t0) / 1000) < 35) root.classList.add("lite");
  };
  setTimeout(() => requestAnimationFrame(tick), 2200);
})();

/* ---------- Dark Identity: شمارنده، تیلت، نور موس ---------- */
(() => {
  const nums = $$("[data-to]");
  const run = (el) => {
    const to = +el.dataset.to,
      t0 = performance.now();
    const f = (t) => {
      const k = Math.min(1, (t - t0) / 1400);
      el.textContent = fa(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  };
  if ("IntersectionObserver" in window) {
    const o = new IntersectionObserver(
      (es) =>
        es.forEach((x) => {
          if (x.isIntersecting) {
            run(x.target);
            o.unobserve(x.target);
          }
        }),
      { threshold: 0.6 }
    );
    nums.forEach((n) => o.observe(n));
  } else nums.forEach((n) => (n.textContent = fa(n.dataset.to)));

  const fr = $("#frame");
  fr.addEventListener("pointermove", (e) => {
    const r = fr.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width - 0.5,
      y = (e.clientY - r.top) / r.height - 0.5;
    fr.style.transform = `perspective(800px) rotateY(${x * 10}deg) rotateX(${ -y * 10 }deg)`;
  });
  fr.addEventListener("pointerleave", () => (fr.style.transform = ""));

  if (
    matchMedia("(hover:hover) and (pointer:fine)").matches &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const g = document.createElement("div");
    g.className = "cursor-glow";
    document.body.appendChild(g);
    let gx = 0,
      gy = 0,
      gt = 0;
    addEventListener("pointermove", (e) => {
      gx = e.clientX;
      gy = e.clientY;
      if (!gt)
        gt = requestAnimationFrame(() => {
          gt = 0;
          g.style.transform = `translate3d(${gx}px,${gy}px,0)`;
        });
    });
  }
})();

/* ---------- آمار زنده و بازدید ---------- */
let liveT, statT;
async function loadLive() {
  if (!sb) return;
  const { data, error } = await sb.rpc("online_now");
  if (error || !data) {
    $("#liveHint").textContent =
      "برای آمار زنده، فایل supabase-analytics.sql را در Supabase اجرا کن.";
    return;
  }
  $("#liveHint").textContent = "";
  $("#liveNow").textContent = fa(data.online);
  $("#liveMob").textContent = fa(data.mobile);
  $("#liveDesk").textContent = fa(data.desktop);
  $("#liveTab").textContent = fa(data.tablet);
}
async function loadVisitStats() {
  if (!sb) return;
  const { data, error } = await sb.rpc("visit_stats");
  if (error || !data) return;
  $("#vToday").textContent = fa(data.today);
  $("#vUToday").textContent = fa(data.unique_today);
  $("#vTotal").textContent = fa(data.total);
  $("#vUTotal").textContent = fa(data.unique_total);
  const map = {};
  (data.days || []).forEach((d) => (map[d.day] = d.views));
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.now() - (6 - i) * 864e5).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Tehran",
    })
  );
  const max = Math.max(1, ...days.map((d) => map[d] || 0));
  $("#bars").innerHTML = days
    .map(
      (d) =>
        `<div class="bar"><b>${fa( map[d] || 0 )}</b><i style="height:${Math.round( ((map[d] || 0) / max) * 70 )}px"></i><span>${new Date(d + "T12:00:00").toLocaleDateString( "fa-IR", { month: "numeric", day: "numeric" } )}</span></div>`
    )
    .join("");
}
function startLive() {
  clearInterval(liveT);
  clearInterval(statT);
  $("#liveBox").hidden = !sb;
  if (!sb) return;
  loadLive();
  loadVisitStats();
  liveT = setInterval(() => {
    if ($("#adminModal").hidden) {
      clearInterval(liveT);
      clearInterval(statT);
    } else loadLive();
  }, 5000);
  statT = setInterval(loadVisitStats, 30000);
}

/* ثبت بازدید و ضربان آنلاین بودن بازدیدکننده */
(() => {
  if (!sb) return;
  const ua = navigator.userAgent;
  if (navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(ua))
    return;
  let vid;
  try {
    vid = localStorage.getItem("soul_vid");
    if (!vid) {
      vid = crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem("soul_vid", vid);
    }
  } catch {
    vid = "t-" + Math.random().toString(36).slice(2, 14);
  }
  const device = /iPad|Tablet/i.test(ua)
    ? "tablet"
    : /Mobi|Android|iPhone/i.test(ua)
    ? "mobile"
    : "desktop";
  const isAdminNow = async () => {
    try {
      return !!(await sb.auth.getSession()).data.session;
    } catch {
      return false;
    }
  };
  const ping = async () => {
    if (document.visibilityState !== "visible" || (await isAdminNow())) return;
    sb.rpc("ping", {
      p_visitor: vid,
      p_device: device,
      p_page: location.hash || "#home",
    }).then(
      () => {},
      () => {}
    );
  };
  (async () => {
    if (await isAdminNow()) return;
    try {
      if (!sessionStorage.getItem("soul_logged")) {
        sessionStorage.setItem("soul_logged", "1");
        let ref = null;
        try {
          ref = document.referrer
            ? new URL(document.referrer).hostname.slice(0, 200)
            : null;
        } catch {}
        sb.from("visits")
          .insert({
            visitor_id: vid,
            path: location.pathname.slice(0, 100),
            device,
            referrer: ref,
          })
          .then(
            () => {},
            () => {}
          );
      }
    } catch {}
  })();
  ping();
  setInterval(ping, 25000);
  document.addEventListener("visibilitychange", ping);
})();
