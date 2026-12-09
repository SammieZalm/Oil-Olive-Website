// static/js/admin.js
// =============================================================================
// ADMIN PANEL CONTROLLER: AUTH, STATS, PREVIEW, CRUD, SEARCH/FILTER/SORT, TOASTS
// =============================================================================
(function () {
  "use strict";

  const TOKEN_KEY = "oil_olive_admin_jwt";

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const state = {
    token: sessionStorage.getItem(TOKEN_KEY) || "",
    pages: [],
    products: [],
    articles: [],
    users: [],
    settings: {},
  };

  function toast(message, isError = false) {
    const el = document.getElementById("adminToast");
    if (!el) return;
    el.textContent = (isError ? "✕ " : "✓ ") + message;
    el.className = `fixed bottom-6 right-6 z-50 translate-y-0 opacity-100 transition-all duration-300 ${
      isError ? "bg-[#9B3B24] border-l-4 border-white" : "bg-[#15281C] border-l-4 border-[#D89628]"
    } text-white px-5 py-3.5 rounded-xl shadow-2xl text-xs font-bold max-w-sm`;
    clearTimeout(window._adminToastTimer);
    window._adminToastTimer = setTimeout(() => {
      el.classList.add("translate-y-20", "opacity-0", "pointer-events-none");
    }, 3200);
  }

  async function apiFetch(url, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (state.token) {
      headers["Authorization"] = `Bearer ${state.token}`;
    }
    if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(url, Object.assign({}, options, { headers, credentials: "include" }));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function showShell(loggedIn) {
    document.getElementById("loginView")?.classList.toggle("hidden", loggedIn);
    document.getElementById("adminShell")?.classList.toggle("hidden", !loggedIn);
  }

  function switchTab(tabName) {
    document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.className = active
        ? "admin-tab-btn px-3.5 py-2.5 rounded-xl text-left text-xs font-bold uppercase tracking-wider bg-[#15281C] text-[#D89628] cursor-pointer"
        : "admin-tab-btn px-3.5 py-2.5 rounded-xl text-left text-xs font-bold uppercase tracking-wider text-[#49554C] hover:bg-[#FBF8F1] cursor-pointer";
    });
    document.querySelectorAll(".admin-panel").forEach((sec) => {
      sec.classList.toggle("hidden", sec.id !== `tab-${tabName}`);
    });
  }

  async function loadAllAdminData() {
    const [statsRes, pagesRes, prodRes, artRes, setRes] = await Promise.all([
      apiFetch("/api/admin/stats"),
      apiFetch("/api/pages?all=true"),
      apiFetch("/api/products?all=true"),
      apiFetch("/api/articles?all=true"),
      apiFetch("/api/settings"),
    ]);

    state.users = statsRes.users || [];
    state.pages = pagesRes.pages || [];
    state.products = prodRes.products || [];
    state.articles = artRes.articles || [];
    state.settings = setRes.settings || {};

    if (document.getElementById("statProducts")) {
      document.getElementById("statProducts").textContent = statsRes.stats?.total_products ?? state.products.length;
    }
    if (document.getElementById("statArticles")) {
      document.getElementById("statArticles").textContent = statsRes.stats?.total_articles ?? state.articles.length;
    }
    if (document.getElementById("statPages")) {
      document.getElementById("statPages").textContent = statsRes.stats?.total_pages ?? state.pages.length;
    }
    if (document.getElementById("statUsers")) {
      document.getElementById("statUsers").textContent = statsRes.stats?.total_users ?? state.users.length;
    }

    populatePageSelects();
    renderProductsTable();
    renderArticlesTable();
    renderPagesEditor();
    renderUsersTable();
    populateSettingsForm();
  }

  function populatePageSelects() {
    const slugSelect = document.getElementById("prodPageSlug");
    const filterSelect = document.getElementById("prodPageFilter");
    if (slugSelect) {
      slugSelect.innerHTML = state.pages
        .filter((p) => p.slug !== "home")
        .map((p) => `<option value="${esc(p.slug)}">${esc(p.nav_label)} (${esc(p.slug)})</option>`)
        .join("");
    }
    if (filterSelect) {
      const cur = filterSelect.value || "all";
      filterSelect.innerHTML =
        `<option value="all">All Pages</option>` +
        state.pages.map((p) => `<option value="${esc(p.slug)}">${esc(p.nav_label)}</option>`).join("");
      filterSelect.value = cur;
    }
  }

  function updateProductPreview() {
    if (!document.getElementById("prodPreviewTitle")) return;
    document.getElementById("prodPreviewTitle").textContent =
      document.getElementById("prodTitle")?.value.trim() || "New Estate Pressing";
    document.getElementById("prodPreviewPage").textContent =
      document.getElementById("prodPageSlug")?.value || "liquid-gold";
    document.getElementById("prodPreviewCat").textContent =
      document.getElementById("prodCategory")?.value.trim() || "Reserve";
    document.getElementById("prodPreviewDesc").textContent =
      document.getElementById("prodDesc")?.value.trim() || "Tasting notes and provenance summary.";
    const priceVal = parseFloat(document.getElementById("prodPrice")?.value || "0");
    document.getElementById("prodPreviewPrice").textContent = `€${priceVal.toFixed(2)}`;
    document.getElementById("prodPreviewStock").textContent = `${document.getElementById("prodStock")?.value || 0} in stock`;
    const imgUrl = document.getElementById("prodImageUrl")?.value.trim();
    if (imgUrl && document.getElementById("prodPreviewImg")) {
      document.getElementById("prodPreviewImg").src = imgUrl;
    }
  }

  function renderProductsTable() {
    const tbody = document.getElementById("productsTableBody");
    if (!tbody) return;
    const q = (document.getElementById("prodSearch")?.value || "").trim().toLowerCase();
    const pageFilter = document.getElementById("prodPageFilter")?.value || "all";
    const sortMode = document.getElementById("prodSort")?.value || "newest";

    let list = state.products.filter((p) => {
      const matchPage = pageFilter === "all" || p.page_slug === pageFilter;
      const matchQ = !q || p.title.toLowerCase().includes(q) || (p.category || "").toLowerCase().includes(q);
      return matchPage && matchQ;
    });

    list = [...list].sort((a, b) => {
      if (sortMode === "price-asc") return a.price - b.price;
      if (sortMode === "price-desc") return b.price - a.price;
      if (sortMode === "stock-desc") return b.stock - a.stock;
      return b.id - a.id;
    });

    tbody.innerHTML = list
      .map(
        (p) => `
      <tr>
        <td class="py-3 px-4 font-bold text-[#15281C]">${esc(p.title)}</td>
        <td class="py-3 px-4 font-mono text-[11px]">${esc(p.page_slug)}</td>
        <td class="py-3 px-4 font-mono font-bold">€${Number(p.price).toFixed(2)}</td>
        <td class="py-3 px-4 font-mono">${esc(p.stock)}</td>
        <td class="py-3 px-4">${
          p.is_published
            ? '<span class="px-2 py-0.5 rounded-full bg-[#215A38]/15 text-[#215A38] font-mono text-[10px] font-bold">PUBLISHED</span>'
            : '<span class="px-2 py-0.5 rounded-full bg-[#F2ECE0] text-[#49554C] font-mono text-[10px] font-bold">DRAFT</span>'
        }</td>
        <td class="py-3 px-4 text-right space-x-2">
          <button type="button" onclick="window.__editProduct(${p.id})" class="px-2.5 py-1 rounded-lg bg-[#F2ECE0] hover:bg-[#15281C] text-[#15281C] hover:text-white font-mono text-[10px] font-bold uppercase cursor-pointer">Edit</button>
          <button type="button" onclick="window.__deleteProduct(${p.id})" class="px-2.5 py-1 rounded-lg bg-[#9B3B24]/10 hover:bg-[#9B3B24] text-[#9B3B24] hover:text-white font-mono text-[10px] font-bold uppercase cursor-pointer">Delete</button>
        </td>
      </tr>
    `
      )
      .join("");
  }

  window.__editProduct = function (id) {
    const p = state.products.find((item) => item.id === id);
    if (!p) return;
    document.getElementById("prodFormHeading").textContent = `Edit Product #${p.id}`;
    document.getElementById("prodId").value = p.id;
    document.getElementById("prodTitle").value = p.title;
    document.getElementById("prodPageSlug").value = p.page_slug;
    document.getElementById("prodPrice").value = p.price;
    document.getElementById("prodStock").value = p.stock;
    document.getElementById("prodCategory").value = p.category;
    document.getElementById("prodDesc").value = p.description;
    document.getElementById("prodImageUrl").value = p.image_url;
    document.getElementById("prodFeatured").checked = Boolean(p.is_featured);
    document.getElementById("prodPublished").checked = Boolean(p.is_published);
    updateProductPreview();
    switchTab("products");
  };

  window.__deleteProduct = async function (id) {
    if (!window.confirm("Delete this product permanently?")) return;
    try {
      await apiFetch(`/api/admin/products/${id}`, { method: "DELETE" });
      toast("Product deleted successfully");
      await loadAllAdminData();
    } catch (err) {
      toast(err.message, true);
    }
  };

  function renderArticlesTable() {
    const tbody = document.getElementById("articlesTableBody");
    if (!tbody) return;
    tbody.innerHTML = state.articles
      .map(
        (a) => `
      <tr>
        <td class="py-3 px-4 font-bold text-[#15281C]">${esc(a.title)}</td>
        <td class="py-3 px-4">${esc(a.author)}</td>
        <td class="py-3 px-4 font-mono text-[10px] font-bold">${a.is_published ? "PUBLISHED" : "DRAFT"}</td>
        <td class="py-3 px-4 text-right space-x-2">
          <button type="button" onclick="window.__editArticle(${a.id})" class="px-2.5 py-1 rounded-lg bg-[#F2ECE0] font-mono text-[10px] font-bold uppercase cursor-pointer">Edit</button>
          <button type="button" onclick="window.__deleteArticle(${a.id})" class="px-2.5 py-1 rounded-lg bg-[#9B3B24]/10 text-[#9B3B24] font-mono text-[10px] font-bold uppercase cursor-pointer">Delete</button>
        </td>
      </tr>
    `
      )
      .join("");
  }

  window.__editArticle = function (id) {
    const a = state.articles.find((item) => item.id === id);
    if (!a) return;
    document.getElementById("artFormHeading").textContent = `Edit Article #${a.id}`;
    document.getElementById("artId").value = a.id;
    document.getElementById("artTitle").value = a.title;
    document.getElementById("artAuthor").value = a.author;
    document.getElementById("artExcerpt").value = a.excerpt;
    document.getElementById("artContent").value = a.content;
    document.getElementById("artCoverImage").value = a.cover_image;
    document.getElementById("artPublished").checked = Boolean(a.is_published);
  };

  window.__deleteArticle = async function (id) {
    if (!window.confirm("Delete this Culinary Journal article?")) return;
    try {
      await apiFetch(`/api/admin/articles/${id}`, { method: "DELETE" });
      toast("Article deleted successfully");
      await loadAllAdminData();
    } catch (err) {
      toast(err.message, true);
    }
  };

  function renderPagesEditor() {
    const wrap = document.getElementById("pagesEditorList");
    if (!wrap) return;
    wrap.innerHTML = state.pages
      .map(
        (pg) => `
      <form data-slug="${esc(pg.slug)}" class="page-cms-form bg-ivory border border-borderwarm rounded-2xl p-5 space-y-3 shadow-xs">
        <div class="flex items-center justify-between">
          <span class="font-mono text-xs font-bold text-[#B57014]">${esc(pg.slug)} (${esc(pg.route_path || "")})</span>
          <label class="inline-flex items-center gap-1.5 text-xs font-bold">
            <input type="checkbox" name="is_active" /> Active in Nav
          </label>
        </div>
        <div>
          <label class="block font-mono text-[10px] font-bold uppercase text-slateolive mb-1">Nav Label</label>
          <input name="nav_label" value="${esc(pg.nav_label)}" class="w-full px-3 py-1.5 rounded-xl bg-parchment border border-borderwarm text-xs font-bold" />
        </div>
        <div>
          <label class="block font-mono text-[10px] font-bold uppercase text-slateolive mb-1">Hero Title</label>
          <input name="hero_title" value="${esc(pg.hero_title)}" class="w-full px-3 py-1.5 rounded-xl bg-parchment border border-borderwarm text-xs font-bold" />
        </div>
        <div>
          <label class="block font-mono text-[10px] font-bold uppercase text-slateolive mb-1">Hero Subtitle</label>
          <textarea name="hero_subtitle" rows="2" class="w-full px-3 py-1.5 rounded-xl bg-parchment border border-borderwarm text-xs">${esc(pg.hero_subtitle)}</textarea>
        </div>
        <div>
          <label class="block font-mono text-[10px] font-bold uppercase text-slateolive mb-1">Hero Image URL</label>
          <input name="hero_image" value="${esc(pg.hero_image)}" class="w-full px-3 py-1.5 rounded-xl bg-parchment border border-borderwarm text-xs" />
        </div>
        <div>
          <label class="block font-mono text-[10px] font-bold uppercase text-slateolive mb-1">Page Content</label>
          <textarea name="content" rows="2" class="w-full px-3 py-1.5 rounded-xl bg-parchment border border-borderwarm text-xs">${esc(pg.content || "")}</textarea>
        </div>
        <button type="submit" class="px-4 py-2 rounded-full bg-[#15281C] hover:bg-[#B57014] text-white text-xs font-bold uppercase tracking-wider cursor-pointer">Save ${esc(pg.nav_label)}</button>
      </form>
    `
      )
      .join("");

    wrap.querySelectorAll(".page-cms-form").forEach((form, i) => {
      form.is_active.checked = Boolean(state.pages[i]?.is_active);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const slug = form.dataset.slug;
        const payload = {
          nav_label: form.nav_label.value.trim(),
          hero_title: form.hero_title.value.trim(),
          hero_subtitle: form.hero_subtitle.value.trim(),
          hero_image: form.hero_image.value.trim(),
          content: form.content.value.trim(),
          is_active: form.is_active.checked,
        };
        try {
          await apiFetch(`/api/admin/pages/${encodeURIComponent(slug)}`, {
            method: "POST",
            body: JSON.stringify(payload),
          });
          toast(`Page "${slug}" updated immediately`);
          await loadAllAdminData();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  function renderUsersTable() {
    const tbody = document.getElementById("usersTableBody");
    if (!tbody) return;
    tbody.innerHTML = state.users
      .map(
        (u) => `
      <tr>
        <td class="py-3 px-4 font-mono">${esc(u.id)}</td>
        <td class="py-3 px-4 font-bold">${esc(u.full_name)}</td>
        <td class="py-3 px-4 font-mono text-xs">${esc(u.email)}</td>
        <td class="py-3 px-4 font-mono text-[10px] font-bold uppercase">${esc(u.role)}</td>
      </tr>
    `
      )
      .join("");
  }

  function populateSettingsForm() {
    if (!document.getElementById("setSiteName")) return;
    document.getElementById("setSiteName").value = state.settings.site_name || "Oil & Olive";
    document.getElementById("setHeroBadge").value = state.settings.hero_badge || "";
    document.getElementById("setWhatsapp").value = state.settings.whatsapp_number || "";
    document.getElementById("setFooterText").value = state.settings.footer_text || "";
  }

  async function uploadImageFile(file) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
    return res.url;
  }

  document.addEventListener("DOMContentLoaded", async () => {
    document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.getElementById("adminLoginForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("loginError");
      errEl?.classList.add("hidden");
      try {
        const res = await fetch("/api/admin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            email: document.getElementById("loginEmail")?.value.trim() || "",
            password: document.getElementById("loginPassword")?.value || "",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Login failed");
        state.token = data.token || "";
        if (state.token) sessionStorage.setItem(TOKEN_KEY, state.token);
        showShell(true);
        await loadAllAdminData();
        toast("Signed in to Estate Admin Vault");
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message;
          errEl.classList.remove("hidden");
        }
        toast(err.message, true);
      }
    });

    document.getElementById("logoutBtn")?.addEventListener("click", async () => {
      await fetch("/api/admin/logout", { method: "POST", credentials: "include" }).catch(() => {});
      state.token = "";
      sessionStorage.removeItem(TOKEN_KEY);
      showShell(false);
    });

    ["prodTitle", "prodPageSlug", "prodCategory", "prodDesc", "prodPrice", "prodStock", "prodImageUrl"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", updateProductPreview);
      document.getElementById(id)?.addEventListener("change", updateProductPreview);
    });

    document.getElementById("prodFileInput")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const url = await uploadImageFile(f);
        document.getElementById("prodImageUrl").value = url;
        updateProductPreview();
        toast("Product image uploaded");
      } catch (err) {
        toast(err.message, true);
      }
    });

    document.getElementById("artFileInput")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const url = await uploadImageFile(f);
        document.getElementById("artCoverImage").value = url;
        toast("Article cover uploaded");
      } catch (err) {
        toast(err.message, true);
      }
    });

    document.getElementById("prodResetBtn")?.addEventListener("click", () => {
      document.getElementById("prodId").value = "";
      document.getElementById("prodFormHeading").textContent = "Add New Product";
      document.getElementById("productForm")?.reset();
      updateProductPreview();
    });

    document.getElementById("productForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = document.getElementById("prodId").value;
      const pageSlug = document.getElementById("prodPageSlug").value;
      const payload = {
        title: document.getElementById("prodTitle").value.trim(),
        page_slug: pageSlug,
        price: parseFloat(document.getElementById("prodPrice").value),
        stock: parseInt(document.getElementById("prodStock").value, 10),
        category: document.getElementById("prodCategory").value.trim(),
        description: document.getElementById("prodDesc").value.trim(),
        image_url: document.getElementById("prodImageUrl").value.trim(),
        is_featured: document.getElementById("prodFeatured").checked,
        is_published: document.getElementById("prodPublished").checked,
      };
      try {
        if (id) {
          await apiFetch(`/api/admin/products/${id}`, { method: "PUT", body: JSON.stringify(payload) });
          toast("Product updated successfully");
        } else {
          await apiFetch("/api/admin/products", { method: "POST", body: JSON.stringify(payload) });
          toast(`Product added to ${pageSlug} successfully`);
        }
        document.getElementById("prodResetBtn")?.click();
        await loadAllAdminData();
      } catch (err) {
        toast(err.message, true);
      }
    });

    document.getElementById("articleForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = document.getElementById("artId").value;
      const payload = {
        page_slug: "culinary-journal",
        title: document.getElementById("artTitle").value.trim(),
        author: document.getElementById("artAuthor").value.trim(),
        excerpt: document.getElementById("artExcerpt").value.trim(),
        content: document.getElementById("artContent").value.trim(),
        cover_image: document.getElementById("artCoverImage").value.trim(),
        is_published: document.getElementById("artPublished").checked,
      };
      try {
        if (id) {
          await apiFetch(`/api/admin/articles/${id}`, { method: "PUT", body: JSON.stringify(payload) });
          toast("Article updated successfully");
        } else {
          await apiFetch("/api/admin/articles", { method: "POST", body: JSON.stringify(payload) });
          toast("Article published successfully");
        }
        document.getElementById("artId").value = "";
        document.getElementById("artFormHeading").textContent = "Publish Culinary Article";
        document.getElementById("articleForm")?.reset();
        await loadAllAdminData();
      } catch (err) {
        toast(err.message, true);
      }
    });

    document.getElementById("settingsForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        site_name: document.getElementById("setSiteName").value.trim(),
        hero_badge: document.getElementById("setHeroBadge").value.trim(),
        whatsapp_number: document.getElementById("setWhatsapp").value.trim(),
        footer_text: document.getElementById("setFooterText").value.trim(),
      };
      try {
        await apiFetch("/api/admin/settings", { method: "POST", body: JSON.stringify(payload) });
        toast("Site settings saved");
        await loadAllAdminData();
      } catch (err) {
        toast(err.message, true);
      }
    });

    ["prodSearch", "prodPageFilter", "prodSort"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", renderProductsTable);
      document.getElementById(id)?.addEventListener("change", renderProductsTable);
    });

    if (state.token) {
      try {
        showShell(true);
        await loadAllAdminData();
      } catch (_err) {
        state.token = "";
        sessionStorage.removeItem(TOKEN_KEY);
        showShell(false);
      }
    } else {
      showShell(false);
    }
  });
})();