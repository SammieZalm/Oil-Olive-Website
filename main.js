// static/js/main.js
// =============================================================================
// AUTOMATIC NAVIGATION, BREADCRUMBS, INTERLINKS, SHARED CART & SAFE API FETCHER
// =============================================================================
(function () {
  "use strict";

  const CART_STORAGE_KEY = "oil_olive_estate_bag_v1";

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url, fallback) {
    const raw = String(url ?? "").trim();
    if (!raw) return fallback || "";
    if (raw.startsWith("/") || raw.startsWith("https://") || raw.startsWith("http://")) {
      return escapeHtml(raw);
    }
    return fallback || "";
  }

  // Shared cross-page cart helper
  const EstateCart = {
    getItems() {
      try {
        const parsed = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
        return Array.isArray(parsed) ? parsed : [];
      } catch (_e) {
        return [];
      }
    },
    saveItems(items) {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
      this.syncBadge();
      window.dispatchEvent(new CustomEvent("estate:cart-updated", { detail: { items } }));
    },
    addItem(item) {
      const items = this.getItems();
      const idx = items.findIndex((x) => String(x.id) === String(item.id));
      if (idx >= 0) {
        items[idx].qty = (Number(items[idx].qty) || 1) + (Number(item.qty) || 1);
      } else {
        items.push({
          id: item.id,
          title: item.title,
          price: Number(item.price) || 0,
          image_url: item.image_url || "",
          qty: Number(item.qty) || 1,
        });
      }
      this.saveItems(items);
    },
    getCount() {
      return this.getItems().reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
    },
    syncBadge() {
      const count = this.getCount();
      document.querySelectorAll("[data-cart-count], #headerCartCount").forEach((el) => {
        el.textContent = String(count);
      });
    },
  };
  window.EstateCart = EstateCart;

  const FALLBACK_PAGES = [
    {
      slug: "home",
      route_path: "/",
      nav_label: "Home",
      nav_order: 1,
      title: "The Cellar & Harvest Provisions — Oil & Olive Estate",
      hero_title: "The Cellar & Harvest Provisions",
      hero_subtitle: "Cold-pressed Andalusian olive oils, cellar reserves, and seasonal provisions from Sierra Subbética.",
      hero_image: "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=1200&q=85",
      content: "Cold-extracted at 19°C within three hours of hand-picking in Priego de Córdoba.",
      is_active: true,
    },
    {
      slug: "culinary-journal",
      route_path: "/culinary-journal.html",
      nav_label: "Culinary Journal",
      nav_order: 2,
      title: "Culinary Journal — Oil & Olive Estate",
      hero_title: "Culinary Journal & Gastronomy Monographs",
      hero_subtitle: "Chef pairings, oleochemistry notes, and seasonal tasting rituals.",
      hero_image: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=85",
      content: "Explore pairing notes for high-polyphenol Picual, Hojiblanca, and Arbequina.",
      is_active: true,
    },
    {
      slug: "early-harvest",
      route_path: "/Early_Harvest.html",
      nav_label: "Early Harvest",
      nav_order: 3,
      title: "Early Harvest — Oil & Olive Estate",
      hero_title: "Early Harvest Green Pressings",
      hero_subtitle: "Early October hand-picked pressings with high oleocanthal and 0.12% acidity.",
      hero_image: "https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=1200&q=85",
      content: "Vibrant emerald chlorophyll and robust peppery finish.",
      is_active: true,
    },
    {
      slug: "harvest-club",
      route_path: "/Harvest-Club.html",
      nav_label: "Harvest Club",
      nav_order: 4,
      title: "Harvest Club — Oil & Olive Estate",
      hero_title: "The Harvest Club Patron Allocation",
      hero_subtitle: "Seasonal numbered bottles and first-refusal cellar allocations.",
      hero_image: "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=85",
      content: "Dispatched in 14°C–16°C thermal liners.",
      is_active: true,
    },
    {
      slug: "liquid-gold",
      route_path: "/Liquid_Gold.html",
      nav_label: "Liquid Gold",
      nav_order: 5,
      title: "Liquid Gold — Oil & Olive Estate",
      hero_title: "Liquid Gold Reserve Monovarietals",
      hero_subtitle: "Estate reserves in UV-shielded glass and opaque nitrogen-sealed tins.",
      hero_image: "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1200&q=85",
      content: "ISO 17025 verified low acidity and high polyphenols.",
      is_active: true,
    },
    {
      slug: "olive-groves",
      route_path: "/Olive-Groves.html",
      nav_label: "Olive Groves",
      nav_order: 6,
      title: "Olive Groves — Oil & Olive Estate",
      hero_title: "Sierra Subbética Groves & Terroir",
      hero_subtitle: "High-altitude karst limestone terraces in Priego de Córdoba.",
      hero_image: "https://images.unsplash.com/photo-1620706857370-e1b9770e8bb1?auto=format&fit=crop&w=1200&q=85",
      content: "Regenerative and biodynamic olive stewardship.",
      is_active: true,
    },
  ];

  const FALLBACK_PRODUCTS = [
    {
      id: 1,
      page_slug: "liquid-gold",
      title: "Centenario Olive Grove Coupage",
      description: "300-year-old limestone grove coupage with wild fig leaf and green walnut notes.",
      price: 54.0,
      image_url: "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=900&q=85",
      category: "Coupage Reserve",
      is_featured: true,
      stock: 85,
    },
    {
      id: 2,
      page_slug: "early-harvest",
      title: "Early Harvest Picual 2026",
      description: "Early-October green pressing with crushed tomato leaf, artichoke, and pepper finish.",
      price: 42.0,
      image_url: "https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=900&q=85",
      category: "Picual Early",
      is_featured: true,
      stock: 140,
    },
  ];

  const FALLBACK_ARTICLES = [
    {
      id: 1,
      page_slug: "culinary-journal",
      title: "Pairing High-Polyphenol Picual with Charred Sourdough & Manchego",
      excerpt: "How oleocanthal warmth and green artichoke aromatics elevate cured sheep’s milk cheese.",
      content: "Warm country sourdough brushed with estate EVOO pairs naturally with aged Manchego.",
      cover_image: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=900&q=85",
      author: "Chef Camille Laurent",
    },
  ];

  function detectCurrentSlug() {
    const bodySlug = document.body.dataset.pageSlug;
    if (bodySlug) return bodySlug.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    if (path === "/" || path.endsWith("/cellar2.html")) return "home";
    if (path.includes("culinary-journal") || path.includes("curlinary-journal")) return "culinary-journal";
    if (path.endsWith("/early_harvest.html")) return "early-harvest";
    if (path.endsWith("/harvest-club.html")) return "harvest-club";
    if (path.endsWith("/liquid_gold.html")) return "liquid-gold";
    if (path.endsWith("/olive-groves.html")) return "olive-groves";
    return "home";
  }

  function renderNavbar(pages, currentSlug, settings) {
    const mount = document.getElementById("site-nav-mount");
    if (!mount) return;
    const isHome = currentSlug === "home";
    const activePages = pages.filter((p) => p.is_active !== false);
    const siteName = escapeHtml(settings.site_name || "Oil & Olive");
    const tagline = escapeHtml(settings.tagline || "Estate Cold-Pressed Provisions");
    const badgeText = escapeHtml(settings.hero_badge || "Batch #04 Live · Acidity 0.11% – 0.14%");

    const topBannerHtml = isHome
      ? `
        <div class="bg-[#15281C] text-[#FBF8F1] py-2 px-4 border-b border-[#D89628]/30">
          <div class="max-w-7xl mx-auto flex items-center justify-between text-[11px] font-bold tracking-[0.14em] uppercase">
            <span class="text-[#D89628]">${badgeText}</span>
            <div class="flex items-center gap-4">
              <span class="text-[#FBF8F1]/90">Cellar Bag (<span data-cart-count>${EstateCart.getCount()}</span>)</span>
              <a href="/Admin_panel.html" class="text-[#FBF8F1]/90 hover:text-[#D89628] transition-colors">Admin Vault →</a>
            </div>
          </div>
        </div>
      `
      : "";

    const brandBlockHtml = isHome
      ? `
        <a href="/" class="flex items-center gap-3 group">
          <span class="w-10 h-10 rounded-xl bg-[#15281C] text-[#D89628] flex items-center justify-center font-serif font-bold text-2xl">O</span>
          <div>
            <div id="site-brand-name" class="font-serif text-2xl font-bold text-[#15281C] leading-none group-hover:text-[#B57014] transition-colors">${siteName}</div>
            <div class="text-[10px] font-bold uppercase tracking-[0.2em] text-[#9B3B24] mt-0.5">${tagline}</div>
          </div>
        </a>
      `
      : "";

    mount.innerHTML = `
      <header class="sticky top-0 z-40 bg-[#FBF8F1]/95 backdrop-blur-md border-b border-[#DFD6C5]">
        ${topBannerHtml}
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          ${brandBlockHtml}
          <nav aria-label="Primary Estate Navigation" class="flex flex-wrap items-center gap-2 sm:gap-5 text-xs font-bold uppercase tracking-[0.1em]">
            ${activePages
              .map((p) => {
                const isCurrent = p.slug === currentSlug;
                const cls = isCurrent
                  ? "px-3.5 py-1.5 rounded-full bg-[#15281C] text-[#D89628]"
                  : "px-3 py-1.5 rounded-full text-[#49554C] hover:text-[#15281C] hover:bg-[#F2ECE0] transition-colors";
                return `<a href="${safeUrl(p.route_path, "/")}" class="${cls}" ${isCurrent ? 'aria-current="page"' : ""}>${escapeHtml(p.nav_label)}</a>`;
              })
              .join("")}
          </nav>
        </div>
      </header>
    `;
  }

  function renderBreadcrumbs(pages, currentSlug) {
    const bc = document.getElementById("site-breadcrumbs");
    if (!bc) return;
    const homePage = pages.find((p) => p.slug === "home") || FALLBACK_PAGES[0];
    const currentPage = pages.find((p) => p.slug === currentSlug) || homePage;

    if (currentSlug === "home") {
      bc.innerHTML = `<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 text-xs font-semibold text-[#49554C]"><span>Home</span> / <span class="text-[#15281C]">Estate Cellar</span></div>`;
      return;
    }

    bc.innerHTML = `
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 flex items-center gap-2 text-xs font-semibold text-[#49554C]">
        <a href="${safeUrl(homePage.route_path, "/")}" class="hover:text-[#B57014] underline-offset-4 hover:underline">${escapeHtml(homePage.nav_label)}</a>
        <span>/</span>
        <span class="text-[#15281C] font-bold">${escapeHtml(currentPage.nav_label)}</span>
      </div>
    `;
  }

  function renderInterlinks(pages, currentSlug) {
    const sec = document.getElementById("site-page-interlinks");
    if (!sec) return;
    const active = pages.filter((p) => p.is_active !== false);
    if (active.length <= 1) return;

    const idx = Math.max(0, active.findIndex((p) => p.slug === currentSlug));
    const nextPage = active[(idx + 1) % active.length];
    const related = active.filter((p) => p.slug !== currentSlug && p.slug !== nextPage.slug).slice(0, 3);

    sec.innerHTML = `
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-[#DFD6C5] space-y-8">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div class="lg:col-span-8 space-y-4">
            <span class="text-[11px] font-bold uppercase tracking-[0.18em] text-[#B57014]">Related Estate Pages</span>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              ${related
                .map(
                  (rp) => `
                <a href="${safeUrl(rp.route_path, "/")}" class="block bg-white border border-[#DFD6C5] hover:border-[#B57014] rounded-xl overflow-hidden shadow-xs transition-all group">
                  <div class="h-28 overflow-hidden bg-[#E7DFD0]">
                    <img src="${safeUrl(rp.hero_image)}" alt="${escapeHtml(rp.title)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                  </div>
                  <div class="p-3.5">
                    <div class="font-serif text-lg font-bold text-[#15281C] group-hover:text-[#B57014]">${escapeHtml(rp.nav_label)}</div>
                    <p class="text-[11px] text-[#49554C] line-clamp-2 mt-1">${escapeHtml(rp.hero_subtitle)}</p>
                  </div>
                </a>
              `
                )
                .join("")}
            </div>
          </div>

          <div class="lg:col-span-4 flex flex-col justify-between bg-[#15281C] text-[#FBF8F1] rounded-2xl p-6 border border-[#D89628]/40">
            <div>
              <span class="text-[10px] font-bold uppercase tracking-[0.18em] text-[#D89628]">Continue Exploring · Next Page</span>
              <h3 class="font-serif text-2xl font-bold text-white mt-1.5">${escapeHtml(nextPage.hero_title)}</h3>
              <p class="text-xs text-[#FBF8F1]/80 mt-2 leading-relaxed">${escapeHtml(nextPage.hero_subtitle)}</p>
            </div>
            <a href="${safeUrl(nextPage.route_path, "/")}" class="mt-5 inline-flex items-center justify-between px-4 py-3 rounded-full bg-[#D89628] hover:bg-[#B57014] text-[#0D1A12] hover:text-white text-xs font-bold uppercase tracking-[0.12em] transition-colors">
              <span>Go to ${escapeHtml(nextPage.nav_label)}</span>
              <span>→</span>
            </a>
          </div>
        </div>
      </div>
    `;
  }

  function applyPageContent(pageObj) {
    if (!pageObj) return;
    if (pageObj.title) document.title = pageObj.title;
    const heroTitleEl = document.getElementById("dynamic-hero-title");
    const heroSubEl = document.getElementById("dynamic-hero-subtitle");
    const heroImgEl = document.getElementById("dynamic-hero-image");
    const heroContentEl = document.getElementById("dynamic-page-content");

    if (heroTitleEl && pageObj.hero_title) heroTitleEl.textContent = pageObj.hero_title;
    if (heroSubEl && pageObj.hero_subtitle) heroSubEl.textContent = pageObj.hero_subtitle;
    if (heroImgEl && pageObj.hero_image) heroImgEl.src = pageObj.hero_image;
    if (heroContentEl && pageObj.content) heroContentEl.textContent = pageObj.content;
  }

  function renderDynamicProducts(products) {
    const container = document.getElementById("dynamic-products-grid");
    if (!container) return;
    container.innerHTML = products
      .map(
        (p) => `
      <article class="bg-white border border-[#DFD6C5] hover:border-[#B57014] rounded-2xl overflow-hidden shadow-xs flex flex-col justify-between transition-all">
        <div>
          <div class="aspect-[4/3] overflow-hidden bg-[#E7DFD0] relative">
            <img src="${safeUrl(p.image_url)}" alt="${escapeHtml(p.title)}" class="w-full h-full object-cover hover:scale-103 transition-transform duration-700" />
            <span class="absolute top-3 left-3 px-3 py-1 rounded-full bg-[#15281C] text-[#D89628] text-[10px] font-bold uppercase tracking-[0.14em]">${escapeHtml(p.category || "Estate Reserve")}</span>
          </div>
          <div class="p-6">
            <h3 class="font-serif text-2xl font-bold text-[#15281C]">${escapeHtml(p.title)}</h3>
            <p class="text-xs text-[#49554C] mt-2 leading-relaxed">${escapeHtml(p.description)}</p>
          </div>
        </div>
        <div class="px-6 pb-6 pt-4 border-t border-[#DFD6C5] bg-[#FBF8F1]/60 flex items-center justify-between gap-3">
          <div>
            <span class="text-[10px] font-bold uppercase tracking-[0.14em] text-[#49554C] block">Estate Price</span>
            <span class="font-serif text-2xl font-bold text-[#15281C]">€${Number(p.price || 0).toFixed(2)}</span>
          </div>
         ${
            Number(p.stock ?? 25) <= 0
              ? `<button
                  type="button"
                  disabled
                  class="px-4 py-2 rounded-full bg-[#49554C]/40 text-[#49554C] text-[11px] font-bold uppercase tracking-[0.12em] cursor-not-allowed"
                >
                  Sold Out
                </button>`
              : `<button
                  type="button"
                  data-add-product-id="${escapeHtml(p.id)}"
                  class="px-4 py-2 rounded-full bg-[#15281C] hover:bg-[#B57014] text-white text-[11px] font-bold uppercase tracking-[0.12em] transition-colors"
                >
                  Add (${Number(p.stock ?? 25)})
                </button>`
          }
        </div>
      </article>
    `
      )
      .join("");

    container.querySelectorAll("[data-add-product-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = btn.getAttribute("data-add-product-id");
        const prod = products.find((item) => String(item.id) === String(pid));
        if (prod) {
          EstateCart.addItem(prod);
          const original = btn.textContent;
          btn.textContent = "Added ✓";
          setTimeout(() => {
            btn.textContent = original;
          }, 900);
        }
      });
    });
  }

  function renderDynamicArticles(articles) {
    const container = document.getElementById("dynamic-articles-grid");
    if (!container) return;
    container.innerHTML = articles
      .map(
        (a) => `
      <article class="bg-white border border-[#DFD6C5] hover:border-[#B57014] rounded-2xl overflow-hidden shadow-xs flex flex-col justify-between transition-all">
        <div>
          <div class="aspect-[16/10] overflow-hidden bg-[#E7DFD0]">
            <img src="${safeUrl(a.cover_image)}" alt="${escapeHtml(a.title)}" class="w-full h-full object-cover" />
          </div>
          <div class="p-6">
            <div class="text-[11px] font-bold uppercase tracking-[0.14em] text-[#9B3B24]">By ${escapeHtml(a.author || "Estate Master")}</div>
            <h3 class="font-serif text-2xl font-bold text-[#15281C] mt-1">${escapeHtml(a.title)}</h3>
            <p class="text-xs text-[#49554C] mt-2 leading-relaxed">${escapeHtml(a.excerpt)}</p>
            <p class="text-xs text-[#171C18] mt-3 leading-relaxed">${escapeHtml(a.content)}</p>
          </div>
        </div>
      </article>
    `
      )
      .join("");
  }

  function applySettings(settings) {
    if (!settings) return;
    const footerEl = document.getElementById("dynamic-footer-text");
    if (footerEl && settings.footer_text) footerEl.textContent = settings.footer_text;
    const waEl = document.getElementById("dynamic-whatsapp");
    if (waEl && settings.whatsapp_number) waEl.textContent = settings.whatsapp_number;
  }

  async function initDynamicSite() {
    const currentSlug = detectCurrentSlug();
    let pages = FALLBACK_PAGES;
    let settings = {};
    let pageData = FALLBACK_PAGES.find((p) => p.slug === currentSlug) || FALLBACK_PAGES[0];
    let products = FALLBACK_PRODUCTS;
    let articles = FALLBACK_ARTICLES;

    try {
      const [pagesRes, settingsRes, pageDetailRes] = await Promise.all([
        fetch("/api/pages"),
        fetch("/api/settings"),
        fetch(`/api/pages/${encodeURIComponent(currentSlug)}`),
      ]);

      if (pagesRes.ok) {
        const pJson = await pagesRes.json();
        if (Array.isArray(pJson.pages) && pJson.pages.length > 0) pages = pJson.pages;
      }
      if (settingsRes.ok) {
        const sJson = await settingsRes.json();
        settings = sJson.settings || {};
      }
      if (pageDetailRes.ok) {
        const dJson = await pageDetailRes.json();
        if (dJson.page) pageData = dJson.page;
        products = Array.isArray(dJson.products) ? dJson.products : [];
        articles = Array.isArray(dJson.articles) ? dJson.articles : [];
      }

      if (currentSlug === "home") {
        const [allProdRes, allArtRes] = await Promise.all([
          fetch("/api/products"),
          fetch("/api/articles?page=culinary-journal"),
        ]);
        if (allProdRes.ok) {
          const ap = await allProdRes.json();
          if (Array.isArray(ap.products)) products = ap.products;
        }
        if (allArtRes.ok) {
          const aa = await allArtRes.json();
          if (Array.isArray(aa.articles)) articles = aa.articles;
        }
      }
    } catch (_err) {
      if (currentSlug !== "home") {
        products = FALLBACK_PRODUCTS.filter((p) => p.page_slug === currentSlug);
        articles = FALLBACK_ARTICLES.filter((a) => a.page_slug === currentSlug);
      }
    }

    renderNavbar(pages, currentSlug, settings);
    renderBreadcrumbs(pages, currentSlug);
    applyPageContent(pageData);
    renderDynamicProducts(products);
    renderDynamicArticles(articles);
    renderInterlinks(pages, currentSlug);
    applySettings(settings);
    EstateCart.syncBadge();
  }

  document.addEventListener("DOMContentLoaded", initDynamicSite);
})();