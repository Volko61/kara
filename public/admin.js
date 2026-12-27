(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    data: null,
    tab: "overview",
    photoFilter: "all",
    settingsDirty: false,
    editingSeriesCoverId: null,
    confirmResolver: null,
    loading: false,
  };

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  const pad2 = (n) => String(n).padStart(2, "0");

  /* ---------------------------------------------------------------- */
  /* API                                                              */
  /* ---------------------------------------------------------------- */

  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set("X-Kara-Admin", "1");
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    const res = await fetch(path, {
      ...options,
      headers,
      credentials: "same-origin",
    });
    const contentType = res.headers.get("content-type") || "";
    let payload = null;
    if (contentType.includes("application/json")) {
      payload = await res.json().catch(() => null);
    } else {
      payload = await res.text().catch(() => "");
    }
    if (!res.ok) {
      const message = payload && typeof payload === "object" ? payload.error : payload;
      if (res.status === 401 && !["/api/admin/login", "/api/admin/password", "/api/admin/session"].includes(path)) {
        showLogin();
      }
      throw new Error(message || `Erreur ${res.status}`);
    }
    return payload;
  }

  /* ---------------------------------------------------------------- */
  /* Toast / confirm                                                  */
  /* ---------------------------------------------------------------- */

  function toast(message, type = "success") {
    const container = $("#toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = `toast${type === "error" ? " error" : ""}`;
    el.textContent = message;
    container.appendChild(el);
    window.setTimeout(() => {
      el.classList.add("leaving");
      window.setTimeout(() => el.remove(), 280);
    }, 3600);
  }

  function askConfirm(message, { title = "Confirmer", okLabel = "Supprimer" } = {}) {
    const modal = $("#confirm-modal");
    $("#confirm-title").textContent = title;
    $("#confirm-message").textContent = message;
    $("#confirm-ok").textContent = okLabel;
    modal.hidden = false;
    $("#confirm-cancel").focus({ preventScroll: true });
    return new Promise((resolve) => {
      state.confirmResolver = resolve;
    });
  }

  function resolveConfirm(value) {
    const modal = $("#confirm-modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    const resolver = state.confirmResolver;
    state.confirmResolver = null;
    if (resolver) resolver(value);
  }

  /* ---------------------------------------------------------------- */
  /* Auth / views                                                     */
  /* ---------------------------------------------------------------- */

  function showLogin() {
    const login = $("#login-view");
    const app = $("#admin-app");
    if (login) login.hidden = false;
    if (app) app.hidden = true;
    const input = $("#login-password");
    if (input) window.setTimeout(() => input.focus(), 30);
  }

  function showApp() {
    const login = $("#login-view");
    const app = $("#admin-app");
    if (login) login.hidden = true;
    if (app) app.hidden = false;
  }

  function setupLogin() {
    const form = $("#login-form");
    const input = $("#login-password");
    const error = $("#login-error");
    const submit = $("#login-submit");
    const toggle = $("#toggle-password");

    toggle?.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      toggle.textContent = show ? "Cacher" : "Voir";
      toggle.setAttribute("aria-label", show ? "Cacher le mot de passe" : "Afficher le mot de passe");
      input.focus();
    });

    form?.addEventListener("submit", async (event) => {
      event.preventDefault();
      error.hidden = true;
      const password = input.value;
      if (!password) {
        error.textContent = "Entre le mot de passe admin.";
        error.hidden = false;
        return;
      }
      submit.disabled = true;
      submit.textContent = "Connexion…";
      try {
        await api("/api/admin/login", {
          method: "POST",
          body: JSON.stringify({ password }),
        });
        input.value = "";
        showApp();
        await refreshData();
        toast("Bienvenue dans le backstage ✦");
      } catch (err) {
        error.textContent = err.message || "Connexion impossible.";
        error.hidden = false;
        input.select();
      } finally {
        submit.disabled = false;
        submit.innerHTML = 'Entrer dans le backstage <span aria-hidden="true">→</span>';
      }
    });

    $("#logout-btn")?.addEventListener("click", async () => {
      try {
        await api("/api/admin/logout", { method: "POST" });
      } catch {}
      state.data = null;
      showLogin();
    });
  }

  function setupTabs() {
    $$(".admin-nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });
    $$("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.goto));
    });
  }

  function switchTab(tab) {
    if (!tab) return;
    state.tab = tab;
    $$(".admin-nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tab));
    $$(".admin-tab").forEach((panel) => panel.classList.toggle("active", panel.dataset.tabPanel === tab));
    if (tab === "settings" && !state.settingsDirty) populateSettings();
    if (tab === "photos" && state.data) {
      renderPhotoFilter();
      renderPhotosAdmin();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------------------------------------------------------- */
  /* Data loading / rendering                                         */
  /* ---------------------------------------------------------------- */

  async function refreshData() {
    const data = await api("/api/admin/data");
    state.data = data;
    if (state.photoFilter !== "all" && !data.series.some((s) => s.id === state.photoFilter)) {
      state.photoFilter = "all";
    }
    renderAll();
  }

  function renderAll() {
    renderStats();
    renderOverview();
    renderSeriesAdmin();
    renderPhotoFilter();
    renderUploadSeriesSelect();
    renderPhotosAdmin();
    if (!state.settingsDirty) populateSettings();
  }

  function renderStats() {
    if (!state.data) return;
    const photos = state.data.photos;
    const published = photos.filter((p) => p.published).length;
    $("#stat-photos").textContent = pad2(photos.length);
    $("#stat-series").textContent = pad2(state.data.series.length);
    $("#stat-published").textContent = pad2(published);
    $("#stat-hidden").textContent = pad2(photos.length - published);
    const hasDemo = photos.some((p) => String(p.filename || "").startsWith("demo_"));
    const notice = $("#demo-notice");
    if (notice) notice.hidden = !hasDemo;
  }

  function renderOverview() {
    if (!state.data) return;
    const recent = [...state.data.photos]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 8);
    const grid = $("#recent-photos");
    if (!grid) return;
    if (!recent.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><span class="empty-star">✦</span><h3>Pas encore de photo</h3><p>Direction l’onglet Photos pour commencer.</p></div>`;
      return;
    }
    grid.innerHTML = recent
      .map(
        (p) => `
        <button class="recent-card" type="button" data-photo-open="${esc(p.id)}" aria-label="Modifier ${esc(p.title || "photo")}">
          <img src="${esc(p.thumbUrl)}" alt="${esc(p.title || "Photo")}" loading="lazy">
          <span>${esc(p.title || "Sans titre")}</span>
        </button>`,
      )
      .join("");
    $$("[data-photo-open]", grid).forEach((btn) => {
      btn.addEventListener("click", () => {
        const photo = state.data.photos.find((p) => p.id === btn.dataset.photoOpen);
        if (photo) openPhotoModal(photo);
      });
    });
  }

  function seriesPills(series) {
    return [
      `<span class="pill ${series.published ? "pill-published" : "pill-hidden"}">${series.published ? "● Publiée" : "○ Masquée"}</span>`,
      series.category ? `<span class="pill">${esc(series.category)}</span>` : "",
      series.year ? `<span class="pill">${esc(series.year)}</span>` : "",
      `<span class="pill">${pad2(series.count)} photo${series.count > 1 ? "s" : ""}</span>`,
    ].join("");
  }

  function renderSeriesAdmin() {
    const list = $("#series-admin-list");
    if (!list || !state.data) return;
    const series = state.data.series;
    if (!series.length) {
      list.innerHTML = `<div class="empty-state"><span class="empty-star">✦</span><h3>Aucune série</h3><p>Crée ta première série pour organiser tes photos.</p></div>`;
      return;
    }
    list.innerHTML = series
      .map((s, index) => {
        const cover = s.cover?.thumbUrl || s.cover?.url || "";
        const desc = s.description || s.subtitle || "Pas encore de description.";
        return `
          <article class="series-admin-card" data-series-id="${esc(s.id)}">
            <div class="series-admin-cover">${cover ? `<img src="${esc(cover)}" alt="${esc(s.title)}" loading="lazy">` : ""}</div>
            <div class="series-admin-info">
              <div class="series-admin-title-row">
                <h3>${esc(s.title)}</h3>
              </div>
              <p>${esc(desc)}</p>
              <div class="series-admin-meta">${seriesPills(s)}</div>
            </div>
            <div class="series-admin-actions">
              <button class="icon-btn" type="button" data-action="up" title="Monter" ${index === 0 ? "disabled" : ""}>↑</button>
              <button class="icon-btn" type="button" data-action="down" title="Descendre" ${index === series.length - 1 ? "disabled" : ""}>↓</button>
              <button class="icon-btn" type="button" data-action="photos" title="Voir les photos">Photos</button>
              <button class="icon-btn primary" type="button" data-action="edit">Modifier</button>
              <button class="icon-btn danger" type="button" data-action="delete" title="Supprimer">✕</button>
            </div>
          </article>`;
      })
      .join("");

    $$(".series-admin-card", list).forEach((card) => {
      const id = card.dataset.seriesId;
      card.addEventListener("click", async (event) => {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const action = btn.dataset.action;
        const index = state.data.series.findIndex((s) => s.id === id);
        const series = state.data.series[index];
        if (!series) return;

        if (action === "edit") {
          openSeriesModal(series);
        } else if (action === "photos") {
          state.photoFilter = id;
          switchTab("photos");
          renderPhotoFilter();
          renderPhotosAdmin();
        } else if (action === "up" || action === "down") {
          const ids = state.data.series.map((s) => s.id);
          const target = action === "up" ? index - 1 : index + 1;
          if (target < 0 || target >= ids.length) return;
          [ids[index], ids[target]] = [ids[target], ids[index]];
          try {
            await api("/api/admin/series/reorder", { method: "POST", body: JSON.stringify({ ids }) });
            await refreshData();
            toast("Ordre des séries mis à jour");
          } catch (err) {
            toast(err.message, "error");
          }
        } else if (action === "delete") {
          const ok = await askConfirm(
            `Supprimer la série « ${series.title} » et ses ${series.count} photo${series.count > 1 ? "s" : ""} ? Cette action est irréversible.`,
            { title: "Supprimer la série", okLabel: "Supprimer définitivement" },
          );
          if (!ok) return;
          try {
            await api(`/api/admin/series/${encodeURIComponent(id)}`, { method: "DELETE" });
            if (state.photoFilter === id) state.photoFilter = "all";
            await refreshData();
            toast("Série supprimée");
          } catch (err) {
            toast(err.message, "error");
          }
        }
      });
    });
  }

  function renderPhotoFilter() {
    const select = $("#photo-series-filter");
    if (!select || !state.data) return;
    select.innerHTML = [
      `<option value="all">Toutes les séries (${pad2(state.data.photos.length)})</option>`,
      ...state.data.series.map(
        (s) => `<option value="${esc(s.id)}">${esc(s.title)} (${pad2(s.count)})</option>`,
      ),
    ].join("");
    select.value = state.photoFilter;
  }

  function renderUploadSeriesSelect() {
    const select = $("#upload-series");
    if (!select || !state.data) return;
    const previous = select.value;
    select.innerHTML = state.data.series.length
      ? state.data.series
          .map((s) => `<option value="${esc(s.id)}">${esc(s.title)}${s.published ? "" : " (masquée)"}</option>`)
          .join("")
      : `<option value="">— Crée d’abord une série —</option>`;
    if (previous && state.data.series.some((s) => s.id === previous)) {
      select.value = previous;
    }
  }

  function renderPhotosAdmin() {
    const grid = $("#photos-admin-grid");
    const empty = $("#admin-photos-empty");
    if (!grid || !state.data) return;
    const photos = state.photoFilter === "all"
      ? state.data.photos
      : state.data.photos.filter((p) => p.seriesId === state.photoFilter);
    const countPill = $("#photos-count-pill");
    if (countPill) countPill.textContent = pad2(photos.length);
    if (!photos.length) {
      grid.innerHTML = "";
      grid.hidden = true;
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    grid.hidden = false;
    grid.innerHTML = photos
      .map((p) => {
        const series = state.data.series.find((s) => s.id === p.seriesId);
        const isCover = series?.coverPhotoId === p.id;
        const isDemo = String(p.filename || "").startsWith("demo_");
        const badges = [
          !p.published ? `<span class="admin-badge admin-badge-hidden">Masquée</span>` : "",
          p.featured ? `<span class="admin-badge admin-badge-featured">✦ À la une</span>` : "",
          isCover ? `<span class="admin-badge admin-badge-cover">◉ Couverture</span>` : "",
          isDemo ? `<span class="admin-badge admin-badge-demo">Démo</span>` : "",
        ].join("");
        return `
          <article class="admin-photo-card" data-photo-id="${esc(p.id)}">
            <div class="admin-photo-thumb" data-action="edit" title="Modifier">
              <img src="${esc(p.thumbUrl)}" alt="${esc(p.title || "Photo")}" loading="lazy">
              <div class="admin-photo-badges">${badges}</div>
            </div>
            <div class="admin-photo-body">
              <p class="admin-photo-title">${esc(p.title || "Sans titre")}</p>
              <p class="admin-photo-series">${esc(p.seriesTitle || "Sans série")}</p>
            </div>
            <div class="admin-photo-actions">
              <button class="icon-btn primary" type="button" data-action="edit">Modifier</button>
              <button class="icon-btn" type="button" data-action="up" title="Monter" aria-label="Monter">↑</button>
              <button class="icon-btn" type="button" data-action="down" title="Descendre" aria-label="Descendre">↓</button>
              <button class="icon-btn" type="button" data-action="feature" title="${p.featured ? "Retirer de la une" : "Mettre à la une"}" aria-label="À la une">${p.featured ? "★" : "☆"}</button>
              <button class="icon-btn" type="button" data-action="cover" title="Définir comme couverture" aria-label="Couverture">◉</button>
              <button class="icon-btn" type="button" data-action="publish" title="${p.published ? "Masquer" : "Publier"}" aria-label="Publier">${p.published ? "◐" : "◑"}</button>
              <button class="icon-btn danger" type="button" data-action="delete" title="Supprimer" aria-label="Supprimer">✕</button>
            </div>
          </article>`;
      })
      .join("");

    $$(".admin-photo-card", grid).forEach((card) => {
      const id = card.dataset.photoId;
      card.addEventListener("click", async (event) => {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const photo = state.data.photos.find((p) => p.id === id);
        if (!photo) return;
        const action = btn.dataset.action;
        if (action === "edit") {
          openPhotoModal(photo);
          return;
        }
        try {
          if (action === "feature") {
            await api(`/api/admin/photos/${encodeURIComponent(id)}`, {
              method: "PUT",
              body: JSON.stringify({ featured: !photo.featured }),
            });
            await refreshData();
            toast(photo.featured ? "Retirée de la une" : "Photo mise à la une ✦");
          } else if (action === "publish") {
            await api(`/api/admin/photos/${encodeURIComponent(id)}`, {
              method: "PUT",
              body: JSON.stringify({ published: !photo.published }),
            });
            await refreshData();
            toast(photo.published ? "Photo masquée" : "Photo publiée");
          } else if (action === "cover") {
            await api(`/api/admin/photos/${encodeURIComponent(id)}/cover`, { method: "POST" });
            await refreshData();
            toast("Couverture de la série mise à jour ◉");
          } else if (action === "up" || action === "down") {
            await movePhoto(photo, action === "up" ? -1 : 1);
          } else if (action === "delete") {
            const ok = await askConfirm(`Supprimer définitivement la photo « ${photo.title || "Sans titre"} » ?`, {
              title: "Supprimer la photo",
              okLabel: "Supprimer définitivement",
            });
            if (!ok) return;
            await api(`/api/admin/photos/${encodeURIComponent(id)}`, { method: "DELETE" });
            await refreshData();
            toast("Photo supprimée");
          }
        } catch (err) {
          toast(err.message, "error");
        }
      });
    });
  }

  async function movePhoto(photo, delta) {
    if (!state.data || !photo.seriesId) return;
    const siblings = state.data.photos
      .filter((p) => p.seriesId === photo.seriesId)
      .sort((a, b) => a.position - b.position);
    const index = siblings.findIndex((p) => p.id === photo.id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= siblings.length) return;
    const ids = siblings.map((p) => p.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await api("/api/admin/photos/reorder", { method: "POST", body: JSON.stringify({ ids }) });
    await refreshData();
    toast("Ordre des photos mis à jour");
  }

  /* ---------------------------------------------------------------- */
  /* Series modal                                                     */
  /* ---------------------------------------------------------------- */

  function openSeriesModal(series = null) {
    const modal = $("#series-modal");
    const form = $("#series-form");
    form.reset();
    $("#series-modal-title").textContent = series ? "Modifier la série" : "Nouvelle série";
    $("#series-id").value = series?.id || "";
    $("#series-title").value = series?.title || "";
    $("#series-subtitle").value = series?.subtitle || "";
    $("#series-year").value = series?.year || "";
    $("#series-category").value = series?.category || "";
    $("#series-description").value = series?.description || "";
    $("#series-published").checked = series ? series.published : true;
    state.editingSeriesCoverId = series?.coverPhotoId || null;
    const coverRow = $("#series-cover-row");
    const preview = $("#series-cover-preview");
    if (series?.cover) {
      coverRow.hidden = false;
      preview.innerHTML = `<img src="${esc(series.cover.thumbUrl || series.cover.url)}" alt="">`;
    } else {
      coverRow.hidden = true;
      preview.innerHTML = "";
    }
    modal.hidden = false;
    window.setTimeout(() => $("#series-title").focus(), 30);
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.hidden = true;
  }

  function setupSeriesModal() {
    $("#new-series-btn")?.addEventListener("click", () => openSeriesModal(null));
    $("#series-remove-cover")?.addEventListener("click", () => {
      state.editingSeriesCoverId = null;
      $("#series-cover-row").hidden = true;
      $("#series-cover-preview").innerHTML = "";
    });
    $("#series-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const id = $("#series-id").value;
      const title = $("#series-title").value.trim();
      if (!title) {
        toast("Le titre de la série est obligatoire.", "error");
        $("#series-title").focus();
        return;
      }
      const payload = {
        title,
        subtitle: $("#series-subtitle").value.trim(),
        year: $("#series-year").value.trim(),
        category: $("#series-category").value.trim(),
        description: $("#series-description").value.trim(),
        published: $("#series-published").checked,
      };
      if (id) payload.coverPhotoId = state.editingSeriesCoverId;
      try {
        if (id) {
          await api(`/api/admin/series/${encodeURIComponent(id)}`, {
            method: "PUT",
            body: JSON.stringify(payload),
          });
        } else {
          await api("/api/admin/series", {
            method: "POST",
            body: JSON.stringify(payload),
          });
        }
        closeModal("series-modal");
        await refreshData();
        toast(id ? "Série mise à jour" : "Série créée ✦");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /* Photo modal                                                      */
  /* ---------------------------------------------------------------- */

  function fillPhotoSeriesSelect(selectedId) {
    const select = $("#photo-series");
    if (!select || !state.data) return;
    select.innerHTML = state.data.series.length
      ? state.data.series
          .map((s) => `<option value="${esc(s.id)}">${esc(s.title)}${s.published ? "" : " (masquée)"}</option>`)
          .join("")
      : `<option value="">— Aucune série —</option>`;
    if (selectedId && state.data.series.some((s) => s.id === selectedId)) select.value = selectedId;
  }

  function openPhotoModal(photo) {
    const modal = $("#photo-modal");
    $("#photo-id").value = photo.id;
    $("#photo-title").value = photo.title || "";
    fillPhotoSeriesSelect(photo.seriesId);
    $("#photo-caption").value = photo.caption || "";
    $("#photo-credit").value = photo.credit || "";
    $("#photo-year").value = photo.year || "";
    $("#photo-published").checked = photo.published;
    $("#photo-featured").checked = photo.featured;
    const preview = $("#photo-preview");
    preview.src = photo.url;
    preview.alt = photo.title || "Photo";
    $("#photo-dim").textContent = photo.width && photo.height ? `${photo.width} × ${photo.height} px` : "";
    const coverBtn = $("#photo-set-cover");
    if (coverBtn) coverBtn.disabled = !photo.seriesId;
    modal.hidden = false;
  }

  function setupPhotoModal() {
    $("#photo-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const id = $("#photo-id").value;
      if (!id) return;
      const payload = {
        title: $("#photo-title").value.trim(),
        seriesId: $("#photo-series").value || null,
        caption: $("#photo-caption").value.trim(),
        credit: $("#photo-credit").value.trim(),
        year: $("#photo-year").value.trim(),
        published: $("#photo-published").checked,
        featured: $("#photo-featured").checked,
      };
      try {
        await api(`/api/admin/photos/${encodeURIComponent(id)}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        closeModal("photo-modal");
        await refreshData();
        toast("Photo mise à jour");
      } catch (err) {
        toast(err.message, "error");
      }
    });

    $("#photo-set-cover")?.addEventListener("click", async () => {
      const id = $("#photo-id").value;
      if (!id) return;
      try {
        await api(`/api/admin/photos/${encodeURIComponent(id)}/cover`, { method: "POST" });
        closeModal("photo-modal");
        await refreshData();
        toast("Couverture de la série mise à jour ◉");
      } catch (err) {
        toast(err.message, "error");
      }
    });

    $("#photo-delete")?.addEventListener("click", async () => {
      const id = $("#photo-id").value;
      const title = $("#photo-title").value || "Sans titre";
      if (!id) return;
      const ok = await askConfirm(`Supprimer définitivement la photo « ${title} » ?`, {
        title: "Supprimer la photo",
        okLabel: "Supprimer définitivement",
      });
      if (!ok) return;
      try {
        await api(`/api/admin/photos/${encodeURIComponent(id)}`, { method: "DELETE" });
        closeModal("photo-modal");
        await refreshData();
        toast("Photo supprimée");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /* Settings                                                         */
  /* ---------------------------------------------------------------- */

  const SETTINGS_FIELDS = [
    ["set-artist-name", "artistName"],
    ["set-tagline", "tagline"],
    ["set-location", "location"],
    ["set-instagram", "instagram"],
    ["set-email", "email"],
    ["set-footer-note", "footerNote"],
    ["set-hero-kicker", "heroKicker"],
    ["set-hero-title", "heroTitle"],
    ["set-hero-subtitle", "heroSubtitle"],
    ["set-about-text", "aboutText"],
    ["set-bio", "bio"],
    ["set-contact-text", "contactText"],
  ];

  function populateSettings() {
    if (!state.data) return;
    const s = state.data.settings;
    for (const [id, key] of SETTINGS_FIELDS) {
      const el = document.getElementById(id);
      if (el) el.value = s[key] ?? "";
    }
    const showBook = $("#set-show-book");
    if (showBook) showBook.checked = Boolean(s.showBook);
    state.settingsDirty = false;
    const status = $("#settings-status");
    if (status) status.textContent = "";
  }

  function setupSettings() {
    for (const [id] of SETTINGS_FIELDS) {
      document.getElementById(id)?.addEventListener("input", () => {
        state.settingsDirty = true;
      });
    }
    $("#set-show-book")?.addEventListener("change", () => {
      state.settingsDirty = true;
    });

    $("#settings-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const payload = {};
      for (const [id, key] of SETTINGS_FIELDS) {
        payload[key] = document.getElementById(id)?.value ?? "";
      }
      payload.showBook = Boolean($("#set-show-book")?.checked);
      const btn = $("#save-settings-btn");
      const status = $("#settings-status");
      btn.disabled = true;
      if (status) status.textContent = "Enregistrement…";
      try {
        await api("/api/admin/settings", {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        state.settingsDirty = false;
        await refreshData();
        if (status) status.textContent = "Enregistré ✓";
        toast("Réglages du site enregistrés");
      } catch (err) {
        if (status) status.textContent = "";
        toast(err.message, "error");
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /* Security                                                         */
  /* ---------------------------------------------------------------- */

  function setupSecurity() {
    $("#password-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const error = $("#password-error");
      const success = $("#password-success");
      error.hidden = true;
      success.hidden = true;
      const currentPassword = $("#pw-current").value;
      const newPassword = $("#pw-new").value;
      const confirm = $("#pw-confirm").value;
      if (newPassword.length < 8) {
        error.textContent = "Le nouveau mot de passe doit contenir au moins 8 caractères.";
        error.hidden = false;
        return;
      }
      if (newPassword !== confirm) {
        error.textContent = "Les deux nouveaux mots de passe ne correspondent pas.";
        error.hidden = false;
        return;
      }
      const btn = $("#password-submit");
      btn.disabled = true;
      try {
        await api("/api/admin/password", {
          method: "POST",
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        $("#password-form").reset();
        success.textContent = "Mot de passe mis à jour ✓";
        success.hidden = false;
        toast("Mot de passe admin mis à jour");
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /* Upload                                                           */
  /* ---------------------------------------------------------------- */

  function setupUpload() {
    const dropzone = $("#dropzone");
    const input = $("#file-input");
    if (!dropzone || !input) return;

    dropzone.addEventListener("click", () => {
      if (!ensureUploadTarget()) return;
      input.click();
    });
    dropzone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!ensureUploadTarget()) return;
        input.click();
      }
    });
    input.addEventListener("change", () => {
      const files = Array.from(input.files || []);
      input.value = "";
      if (files.length) handleFiles(files);
    });
    for (const evt of ["dragenter", "dragover"]) {
      dropzone.addEventListener(evt, (event) => {
        event.preventDefault();
        dropzone.classList.add("dragover");
      });
    }
    for (const evt of ["dragleave", "drop"]) {
      dropzone.addEventListener(evt, (event) => {
        event.preventDefault();
        dropzone.classList.remove("dragover");
      });
    }
    dropzone.addEventListener("drop", (event) => {
      const files = Array.from(event.dataTransfer?.files || []);
      if (files.length) handleFiles(files);
    });
  }

  function ensureUploadTarget() {
    if (!state.data || !state.data.series.length) {
      toast("Crée d’abord une série avant d’ajouter des photos.", "error");
      switchTab("series");
      return false;
    }
    const seriesId = $("#upload-series")?.value;
    if (!seriesId) {
      toast("Choisis une série de destination.", "error");
      return false;
    }
    return true;
  }

  async function handleFiles(files) {
    if (!ensureUploadTarget()) return;
    const seriesId = $("#upload-series").value;
    const queue = $("#upload-queue");
    const images = files.filter((file) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name));
    if (!images.length) {
      toast("Aucun fichier image reconnu.", "error");
      return;
    }
    let success = 0;
    for (const file of images) {
      const item = document.createElement("div");
      item.className = "queue-item";
      const name = document.createElement("span");
      name.className = "queue-name";
      name.textContent = file.name;
      const status = document.createElement("span");
      status.className = "queue-status";
      status.textContent = "Préparation…";
      item.append(name, status);
      queue.prepend(item);
      try {
        if (file.size > 25 * 1024 * 1024) throw new Error("Fichier trop lourd (max 25 Mo)");
        status.textContent = "Compression…";
        const prepared = await prepareImage(file);
        status.textContent = "Envoi…";
        const form = new FormData();
        form.append("file", prepared.full, prepared.fullName);
        if (prepared.thumb) form.append("thumb", prepared.thumb, prepared.thumbName);
        form.append("seriesId", seriesId);
        form.append("title", titleFromFilename(file.name));
        form.append("credit", state.data.settings.artistName || "Kara");
        form.append("year", String(new Date().getFullYear()));
        form.append("width", String(prepared.width));
        form.append("height", String(prepared.height));
        form.append("published", "1");
        form.append("featured", "0");
        await api("/api/admin/photos", { method: "POST", body: form });
        item.classList.add("done");
        status.textContent = "✓ Ajoutée";
        success += 1;
      } catch (err) {
        item.classList.add("error");
        status.textContent = err.message || "Erreur";
      }
    }
    if (success > 0) {
      await refreshData();
      toast(`${success} photo${success > 1 ? "s" : ""} ajoutée${success > 1 ? "s" : ""} ✦`);
    } else {
      toast("Aucune photo ajoutée. Vérifie les formats.", "error");
    }
  }

  function titleFromFilename(name) {
    const base = String(name || "photo").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
    if (!base) return "Sans titre";
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  async function loadBitmap(file) {
    if ("createImageBitmap" in window) {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close?.(),
        };
      } catch {}
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        resolve({
          source: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
          cleanup: () => URL.revokeObjectURL(url),
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Image illisible ou format non supporté"));
      };
      img.src = url;
    });
  }

  async function encodeCanvas(source, sw, sh, maxDim, quality) {
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, w, h);
    const toBlob = (type) =>
      new Promise((resolve) => {
        try {
          canvas.toBlob((blob) => resolve(blob), type, quality);
        } catch {
          resolve(null);
        }
      });
    let blob = await toBlob("image/webp");
    if (!blob || !blob.type.includes("webp")) {
      blob = await toBlob("image/jpeg");
    }
    if (!blob) throw new Error("Compression impossible");
    return { blob, width: w, height: h };
  }

  async function prepareImage(file) {
    const lower = file.name.toLowerCase();
    // Keep GIFs untouched to preserve animation.
    if (file.type === "image/gif" || lower.endsWith(".gif")) {
      return {
        full: file,
        fullName: file.name,
        thumb: null,
        thumbName: null,
        width: null,
        height: null,
      };
    }
    let bitmap;
    try {
      bitmap = await loadBitmap(file);
    } catch {
      throw new Error("Format non décodable (HEIC ?). Convertis en JPG ou WebP.");
    }
    try {
      const main = await encodeCanvas(bitmap.source, bitmap.width, bitmap.height, 2400, 0.88);
      const thumb = await encodeCanvas(bitmap.source, bitmap.width, bitmap.height, 760, 0.82);
      const base = titleFromFilename(file.name).replace(/[^a-zA-Z0-9À-ÿ_-]+/g, "_").slice(0, 60) || "photo";
      const ext = main.blob.type.includes("webp") ? "webp" : "jpg";
      const thumbExt = thumb.blob.type.includes("webp") ? "webp" : "jpg";
      return {
        full: main.blob,
        fullName: `${base}.${ext}`,
        thumb: thumb.blob,
        thumbName: `${base}_thumb.${thumbExt}`,
        width: main.width,
        height: main.height,
      };
    } finally {
      bitmap.cleanup?.();
    }
  }

  /* ---------------------------------------------------------------- */
  /* Modal / global events                                            */
  /* ---------------------------------------------------------------- */

  function setupModals() {
    $$("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", () => closeModal(el.dataset.closeModal));
    });
    $("#confirm-ok")?.addEventListener("click", () => resolveConfirm(true));
    $("#confirm-cancel")?.addEventListener("click", () => resolveConfirm(false));
    $$('[data-confirm="cancel"]').forEach((el) => el.addEventListener("click", () => resolveConfirm(false)));

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const confirm = $("#confirm-modal");
      if (confirm && !confirm.hidden) {
        resolveConfirm(false);
        return;
      }
      for (const id of ["series-modal", "photo-modal"]) {
        const modal = document.getElementById(id);
        if (modal && !modal.hidden) {
          closeModal(id);
          return;
        }
      }
    });
  }

  async function init() {
    setupLogin();
    setupTabs();
    setupSeriesModal();
    setupPhotoModal();
    setupSettings();
    setupSecurity();
    setupUpload();
    setupModals();
    $("#photo-series-filter")?.addEventListener("change", (event) => {
      state.photoFilter = event.target.value;
      renderPhotosAdmin();
    });

    try {
      const session = await api("/api/admin/session");
      if (session?.authenticated) {
        showApp();
        await refreshData();
      } else {
        showLogin();
      }
    } catch {
      showLogin();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
