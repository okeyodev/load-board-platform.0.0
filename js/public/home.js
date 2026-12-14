// js/public/home.js — Homepage: hero slider, mini quote/tracking, goods gallery, services, fleet (trucks + bikes).
import { CONFIG } from "../core/config.js";
import { escapeHtml } from "../core/utils.js";
document.addEventListener("DOMContentLoaded", async () => {
  // --- Dynamic hero: auto-rotate, dots, prev/next, pause on hover/focus, keyboard ---
  const slides = [...document.querySelectorAll("[data-hero-slide]")];
  const dots = [...document.querySelectorAll("[data-hero-dot]")];
  if (slides.length) {
    let idx = 0,
      timer = null;
    const show = (n) => {
      idx = (n + slides.length) % slides.length;
      slides.forEach((s, i) => s.classList.toggle("is-active", i === idx));
      dots.forEach((d, i) => d.classList.toggle("is-active", i === idx));
      document
        .querySelector("[data-hero-progress]")
        ?.style.setProperty("width", `${((idx + 1) / slides.length) * 100}%`);
    };
    const start = () => {
      stop();
      timer = setInterval(() => show(idx + 1), 5000);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
    };
    dots.forEach((d, i) =>
      d.addEventListener("click", () => {
        show(i);
        start();
      }),
    );
    document
      .querySelector("[data-hero-prev]")
      ?.addEventListener("click", () => {
        show(idx - 1);
        start();
      });
    document
      .querySelector("[data-hero-next]")
      ?.addEventListener("click", () => {
        show(idx + 1);
        start();
      });
    const slider = document.querySelector("[data-hero-slider]");
    slider?.addEventListener("mouseenter", stop);
    slider?.addEventListener("mouseleave", start);
    slider?.addEventListener("focusin", stop);
    slider?.addEventListener("focusout", start);
    show(0);
    start();
  }
  // Mini quote / tracking
  const mini = document.querySelector("#home-quote-form");
  mini?.addEventListener("submit", (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(mini).entries());
    const q = new URLSearchParams({
      origin: d.origin || "",
      destination: d.destination || "",
      weightKg: d.weightKg || "",
      cargoType: d.cargoType || "",
    });
    location.href = `public/quote.html?${q.toString()}`;
  });
  const mt = document.querySelector("#home-track-form");
  mt?.addEventListener("submit", (e) => {
    e.preventDefault();
    const ref = mt.querySelector("[name='reference']").value.trim();
    if (ref) location.href = `public/track.html?ref=${encodeURIComponent(ref)}`;
  });
  if (!CONFIG.useMock) {
    document
      .querySelectorAll("[data-mock-only]")
      .forEach((section) => section.remove());
    return;
  }
  const { mockDB } = await import("../data/mock/index.js");
  document.querySelectorAll("[data-mock-only]").forEach((section) => {
    section.hidden = false;
  });
  document.querySelectorAll("[data-tracking-demo]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.querySelector("#ht-ref");
      if (input) input.value = button.dataset.trackingDemo;
    });
  });
  // Recent activity
  const act = document.querySelector("[data-public-activity]");
  if (act) {
    act.innerHTML = mockDB.publicActivity
      .map(
        (a) =>
          `<tr><td><a class="link" href="public/track.html?ref=${encodeURIComponent(a.trackingId)}">${escapeHtml(a.trackingId)}</a></td><td>${escapeHtml(a.route)}</td><td>${escapeHtml(a.cargo)}</td><td><span class="badge badge--info">${escapeHtml(a.status)}</span></td><td class="small muted">${escapeHtml(a.updated)}</td></tr>`,
      )
      .join("");
  }
  // Fleet with images + bikes
  const fleet = document.querySelector("[data-fleet]");
  if (fleet) {
    fleet.innerHTML = mockDB.fleetShowcase
      .map(
        (v) =>
          `<article class="card card--media" style="position:relative"><span class="fleet-badge ${v.type === "Bike" ? "fleet-badge--bike" : ""}">${escapeHtml(v.type)}</span><img class="card__media" src="${escapeHtml(v.image)}" alt="${escapeHtml(v.name)} — company-owned ${escapeHtml(v.type.toLowerCase())}" loading="lazy"><div class="card__body"><h3>${escapeHtml(v.name)}</h3><p class="amount">${escapeHtml(v.capacity)}</p><p class="muted small">${escapeHtml(v.ideal)}</p><div class="row" style="margin-top:12px">${v.features.map((f) => `<span class="badge badge--neutral">${escapeHtml(f)}</span>`).join("")}</div><a class="btn btn--outline" style="margin-top:16px" href="public/quote.html?vehicleType=${encodeURIComponent(v.name)}">Get a quote for this ${escapeHtml(v.type.toLowerCase())}</a></div></article>`,
      )
      .join("");
  }
  // Goods gallery — cards + table, More opens detail (card + table in modal)
  const goods = mockDB.goodsGallery || [];
  const renderCards = () => {
    const el = document.querySelector("[data-goods-cards]");
    if (!el) return;
    el.innerHTML = goods
      .map(
        (g) =>
          `<article class="card card--media goods-card" data-goods-id="${g.id}" tabindex="0" role="button" aria-label="More about ${escapeHtml(g.name)}"><img class="card__media" src="${escapeHtml(g.image)}" alt="${escapeHtml(g.name)}" loading="lazy"><div class="card__body"><h3>${escapeHtml(g.name)}</h3><p class="muted small">${escapeHtml(g.route)} · ${escapeHtml(g.weight)}</p><p><span class="badge badge--info">${escapeHtml(g.status)}</span> <span class="badge badge--neutral">${escapeHtml(g.vehicle)}</span></p><button class="btn btn--outline" style="margin-top:12px" data-more="${g.id}">More →</button></div></article>`,
      )
      .join("");
  };
  const renderTable = () => {
    const el = document.querySelector("[data-goods-table-body]");
    if (!el) return;
    el.innerHTML = goods
      .map(
        (g) =>
          `<tr><td><img class="media-thumb" src="${escapeHtml(g.image)}" alt=""></td><td><strong>${escapeHtml(g.name)}</strong><br><span class="small muted">${escapeHtml(g.trackingId)}</span></td><td>${escapeHtml(g.route)}</td><td>${escapeHtml(g.weight)}</td><td>${escapeHtml(g.vehicle)}</td><td><span class="badge badge--info">${escapeHtml(g.status)}</span></td><td><button class="btn btn--outline btn--sm" data-more="${g.id}">More</button></td></tr>`,
      )
      .join("");
  };
  renderCards();
  renderTable();
  // View toggle
  document.querySelectorAll("[data-goods-view]").forEach((b) =>
    b.addEventListener("click", () => {
      document
        .querySelectorAll("[data-goods-view]")
        .forEach((x) => x.classList.toggle("is-active", x === b));
      const view = b.dataset.goodsView;
      document
        .querySelector("[data-goods-cards]")
        ?.classList.toggle("hidden", view !== "cards");
      document
        .querySelector("[data-goods-table-wrap]")
        ?.classList.toggle("hidden", view !== "table");
    }),
  );
  // More detail — modal with card + table
  const modal = document.querySelector("#goods-modal");
  const modalBody = document.querySelector("[data-goods-modal-body]");
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-more]");
    if (!btn) return;
    e.preventDefault();
    const g = goods.find((x) => x.id === btn.dataset.more);
    if (!g || !modal || !modalBody) return;
    modalBody.innerHTML = `<img class="card__media" style="height:240px" src="${escapeHtml(g.image)}" alt="${escapeHtml(g.name)}"><div style="padding:16px 0"><h3>${escapeHtml(g.name)}</h3><p class="muted">${escapeHtml(g.note)}</p></div><div class="table-wrap"><table class="data"><thead><tr><th>Tracking</th><th>Route</th><th>Weight</th><th>Vehicle</th><th>Status</th></tr></thead><tbody><tr><td>${escapeHtml(g.trackingId)}</td><td>${escapeHtml(g.route)}</td><td>${escapeHtml(g.weight)}</td><td>${escapeHtml(g.vehicle)}</td><td><span class="badge badge--info">${escapeHtml(g.status)}</span></td></tr></tbody></table></div><div class="row" style="margin-top:16px"><a class="btn btn--primary" href="public/track.html?ref=${encodeURIComponent(g.trackingId)}">Track this shipment</a><a class="btn btn--secondary" href="public/quote.html">Get a similar quote</a></div>`;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    modal.querySelector("[data-modal-close]")?.focus();
  });
  // Keyboard: Enter on card opens More
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches?.("[data-goods-id]")) {
      e.target.querySelector("[data-more]")?.click();
    }
  });
  document.querySelectorAll("[data-modal-close]").forEach((b) =>
    b.addEventListener("click", () => {
      modal?.classList.remove("open");
      modal?.setAttribute("aria-hidden", "true");
    }),
  );
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) {
      modal.classList.remove("open");
    }
  });
  // Testimonials
  const test = document.querySelector("[data-testimonials]");
  if (test) {
    test.innerHTML = mockDB.testimonials
      .map(
        (t) =>
          `<figure class="card"><blockquote>“${escapeHtml(t.quote)}”</blockquote><figcaption class="row" style="margin-top:16px"><span class="avatar">${escapeHtml(t.initials)}</span><span><strong>${escapeHtml(t.name)}</strong><br><span class="small muted">${escapeHtml(t.role)}</span></span></figcaption></figure>`,
      )
      .join("");
  }
  document.querySelectorAll("[data-dev-note]").forEach((el) => {
    el.textContent =
      "Development data for demonstration. Production figures come from the backend.";
  });
});
