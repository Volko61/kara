(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    settings: null,
    series: [],
    photos: [],
    activeSeries: "all",
    bookSpread: 0,
    bookSpreads: [],
    bookPerSpread: 2,
    lightboxList: [],
    lightboxIndex: 0,
    lastFocus: null,
    touchStartX: null,
  };

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  const pad2 = (n) => String(n).padStart(2, "0");

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value ?? "";
  }

  function setImage(img, src, alt) {
    if (!img) return;
    if (src) {
      img.src = src;
      img.alt = alt || "";
      img.style.visibility = "visible";
    } else {
      img.removeAttribute("src");
      img.alt = "";
      img.style.visibility = "hidden";
    }
  }

  async function loadSite() {
    try {
      const res = await fetch("/api/public/site", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.settings = data.settings;
      state.series = data.series || [];
      state.photos = data.photos || [];
      renderAll();
    } catch (error) {
      console.error("Impossible de charger le site :", error);
    }
  }

  function renderAll() {
    applySettings();
    renderHero();
    renderSeries();
    renderFilters();
    renderGallery();
    rebuildBook();
  }

  function applySettings() {
    const s = state.settings;
    if (!s) return;
    document.title = `${s.artistName} — ${s.tagline} · ${s.location}`;
    setText("hero-kicker", s.heroKicker);
    setText("hero-title", s.heroTitle || s.artistName);
    setText("artist-tagline", s.tagline);
    setText("artist-location", s.location);
    setText("hero-subtitle", s.heroSubtitle);
    setText("about-text", s.aboutText);
    setText("bio-text", s.bio);
    setText("contact-text", s.contactText);
    setText("footer-note", s.footerNote);
    setText("id-name", s.artistName);
    setText("id-tagline", s.tagline);
    setText("id-location", s.location);
    setText("id-series-count", pad2(state.series.length));
    setText("id-photos-count", pad2(state.photos.length));

    const instaUrl = s.instagramUrl || "https://www.instagram.com/";
    for (const id of ["header-insta", "about-insta", "contact-insta"]) {
      const el = document.getElementById(id);
      if (el) el.href = instaUrl;
    }
    const handle = (s.instagram || "").replace(/^@+/, "");
    const aboutInsta = document.getElementById("about-insta");
    if (aboutInsta) aboutInsta.textContent = `@${handle} ↗`;

    const emailBtn = document.getElementById("contact-email");
    if (emailBtn) {
      if (s.email) {
        emailBtn.hidden = false;
        emailBtn.href = `mailto:${s.email}`;
      } else {
        emailBtn.hidden = true;
      }
    }

    const bookSection = document.getElementById("book");
    if (bookSection) bookSection.hidden = !s.showBook;
    const bookNav = $('.main-nav a[href="#book"]');
    if (bookNav) bookNav.hidden = !s.showBook;
  }

  function pickHeroPhotos() {
    const featured = state.photos.filter((p) => p.featured);
    const rest = state.photos.filter((p) => !p.featured);
    const covers = state.series.map((s) => s.cover).filter(Boolean);
    const list = [...featured, ...rest];
    for (const cover of covers) {
      if (!list.some((p) => p.id === cover.id)) {
        const photo = state.photos.find((p) => p.id === cover.id);
        if (photo) list.push(photo);
      }
    }
    return list;
  }

  function renderHero() {
    const list = pickHeroPhotos();
    for (let i = 0; i < 3; i++) {
      const photo = list[i] || list[0];
      const img = document.getElementById(`hero-img-${i + 1}`);
      setImage(img, photo ? photo.url : null, photo ? `${photo.title || "Photo"} — ${photo.seriesTitle || "Kara"}` : "");
    }
    const heroTitle = $(".hero-title");
    if (heroTitle && state.settings) heroTitle.dataset.title = state.settings.heroTitle || state.settings.artistName;
  }

  function renderSeries() {
    const grid = $("#series-grid");
    if (!grid) return;
    if (!state.series.length) {
      grid.innerHTML = `<div class="empty-state"><span class="empty-star">✦</span><h3>Les séries arrivent</h3><p>Le book est en préparation.</p></div>`;
      return;
    }
    grid.innerHTML = state.series
      .map((s, i) => {
        const cover = s.cover?.thumbUrl || s.cover?.url || "";
        const meta = [s.year, s.category].filter(Boolean).join(" · ");
        return `
          <button class="series-card" type="button" data-series-id="${esc(s.id)}" aria-label="Voir la série ${esc(s.title)}">
            <div class="series-cover">
              ${cover ? `<img src="${esc(cover)}" alt="${esc(s.title)} — ${esc(s.subtitle || "série")}" loading="lazy" decoding="async">` : ""}
              <span class="series-number">${pad2(i + 1)}</span>
              ${s.category ? `<span class="series-cat">${esc(s.category)}</span>` : ""}
              <span class="series-hover">Ouvrir la série ↗</span>
            </div>
            <div class="series-info">
              <h3>${esc(s.title)}</h3>
              <p>${esc(s.subtitle || s.description || "")}</p>
              <div class="series-meta">
                <span>${esc(meta || "Série")}</span>
                <strong>${pad2(s.count)} photo${s.count > 1 ? "s" : ""}</strong>
              </div>
            </div>
          </button>`;
      })
      .join("");

    $$(".series-card", grid).forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.dataset.seriesId;
        state.activeSeries = id;
        renderFilters();
        renderGallery();
        const galerie = document.getElementById("galerie");
        if (galerie) galerie.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function renderFilters() {
    const bar = $("#filter-bar");
    if (!bar) return;
    const total = state.photos.length;
    const buttons = [
      `<button class="filter-btn${state.activeSeries === "all" ? " active" : ""}" type="button" role="tab" aria-selected="${state.activeSeries === "all"}" data-series="all">Tout <span>(${pad2(total)})</span></button>`,
      ...state.series.map((s) => {
        const active = state.activeSeries === s.id;
        return `<button class="filter-btn${active ? " active" : ""}" type="button" role="tab" aria-selected="${active}" data-series="${esc(s.id)}">${esc(s.title)} <span>(${pad2(s.count)})</span></button>`;
      }),
    ];
    bar.innerHTML = buttons.join("");
    $$(".filter-btn", bar).forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeSeries = btn.dataset.series || "all";
        renderFilters();
        renderGallery();
      });
    });
  }

  function filteredPhotos() {
    if (state.activeSeries === "all") return state.photos;
    return state.photos.filter((p) => p.seriesId === state.activeSeries);
  }

  function renderGallery() {
    const grid = $("#gallery-grid");
    const empty = $("#gallery-empty");
    if (!grid) return;
    const photos = filteredPhotos();
    if (!photos.length) {
      grid.innerHTML = "";
      grid.hidden = true;
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    grid.hidden = false;
    grid.classList.remove("is-filtering");
    void grid.offsetWidth;
    grid.classList.add("is-filtering");
    grid.innerHTML = photos
      .map((p) => {
        const ratio = p.width && p.height ? `${p.width} / ${p.height}` : "";
        return `
          <button class="photo-card" type="button" data-photo-id="${esc(p.id)}" aria-label="Agrandir : ${esc(p.title || "photo")}">
            <img src="${esc(p.thumbUrl || p.url)}" alt="${esc(p.title || "Photo de Kara")}" loading="lazy" decoding="async"${ratio ? ` style="aspect-ratio:${esc(ratio)}"` : ""}>
            ${p.featured ? `<span class="photo-badge-featured">✦ À LA UNE</span>` : ""}
            <span class="photo-overlay">
              <span class="photo-overlay-text">
                <span class="photo-overlay-series">${esc(p.seriesTitle || "")}</span>
                <span class="photo-overlay-title">${esc(p.title || "Sans titre")}</span>
              </span>
              <span class="photo-overlay-zoom" aria-hidden="true">↗</span>
            </span>
          </button>`;
      })
      .join("");

    $$(".photo-card", grid).forEach((card) => {
      card.addEventListener("click", () => {
        const index = photos.findIndex((p) => p.id === card.dataset.photoId);
        openLightbox(photos, index >= 0 ? index : 0);
      });
    });
  }

  /* ---------------------------------------------------------------- */
  /* Book                                                             */
  /* ---------------------------------------------------------------- */

  function bookPerSpread() {
    return window.innerWidth <= 860 ? 1 : 2;
  }

  function chunk(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  function buildBookPages() {
    const pages = [{ type: "cover" }];
    state.photos.forEach((photo, photoIndex) => {
      pages.push({ type: "photo", photo, photoIndex });
    });
    pages.push({ type: "end" });
    return pages;
  }

  function rebuildBook(anchorPhotoIndex = null) {
    const spreadEl = $("#book-spread");
    if (!spreadEl) return;
    const per = bookPerSpread();
    const pages = buildBookPages();
    const spreads = chunk(pages, per);
    state.bookPerSpread = per;
    state.bookSpreads = spreads;

    if (anchorPhotoIndex !== null) {
      const idx = spreads.findIndex((spread) => spread.some((page) => page.type === "photo" && page.photoIndex === anchorPhotoIndex));
      if (idx >= 0) state.bookSpread = idx;
    }
    if (state.bookSpread > spreads.length - 1) state.bookSpread = Math.max(0, spreads.length - 1);
    if (state.bookSpread < 0) state.bookSpread = 0;
    renderBook();
  }

  function renderBook() {
    const spreadEl = $("#book-spread");
    if (!spreadEl) return;
    const s = state.settings;
    const spreads = state.bookSpreads;
    const totalSpreads = spreads.length || 1;
    const spread = spreads[state.bookSpread] || [];
    const totalPhotos = state.photos.length;

    spreadEl.innerHTML = spread
      .map((page) => {
        if (page.type === "cover") {
          return `
            <article class="book-page cover-page">
              <div class="book-cover-top"><span>KARA / BOOK</span><span>${esc(s?.location || "Normandie, FR")}</span></div>
              <div class="book-cover-center">
                <span class="book-cover-kicker">✦ PORTFOLIO DIGITAL · Y2K EDITION ✦</span>
                <h3 class="book-cover-title">${esc((s?.heroTitle || s?.artistName || "KARA").toUpperCase())}</h3>
                <p class="book-cover-sub">${esc(s?.tagline || "Photographe & modèle")}</p>
              </div>
              <div class="book-cover-bottom">
                <span>${esc(s?.heroSubtitle || "")}</span>
                <span class="book-cover-star" aria-hidden="true">✦</span>
              </div>
            </article>`;
        }
        if (page.type === "end") {
          return `
            <article class="book-page end-page">
              <div class="book-end-top"><span>FIN DU BOOK</span><span>${pad2(totalPhotos)} IMAGES</span></div>
              <div class="book-end-center">
                <h3 class="book-end-title">Merci d’avoir<br><em>feuilleté</em>.</h3>
                <p class="book-cover-sub">On travaille ensemble ?</p>
                <a class="book-end-link" href="#contact">Me contacter <span aria-hidden="true">↗</span></a>
              </div>
              <div class="book-end-bottom"><span>${esc(s?.instagram ? `@${s.instagram.replace(/^@+/, "")}` : "")}</span><span>KARA © ${new Date().getFullYear()}</span></div>
            </article>`;
        }
        const p = page.photo;
        return `
          <article class="book-page photo-page" tabindex="0" role="button" data-photo-index="${page.photoIndex}" aria-label="Ouvrir la photo ${esc(p.title || "")}">
            <img src="${esc(p.url)}" alt="${esc(p.title || "Photo de Kara")}" loading="lazy" decoding="async">
            <div class="book-page-caption">
              <div>
                <span>${esc(p.seriesTitle || "")}</span>
                <h3>${esc(p.title || "Sans titre")}</h3>
              </div>
              <span class="book-page-num">${pad2(page.photoIndex + 1)} / ${pad2(totalPhotos)}</span>
            </div>
          </article>`;
      })
      .join("");

    $$(".photo-page", spreadEl).forEach((el) => {
      const idx = Number(el.dataset.photoIndex);
      const open = () => openLightbox(state.photos, idx);
      el.addEventListener("click", open);
      el.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      });
    });

    const counterText = `${pad2(state.bookSpread + 1)} / ${pad2(totalSpreads)}`;
    setText("book-counter", counterText);
    setText("book-counter-top", counterText);
    const bar = $("#book-progress-bar");
    if (bar) bar.style.width = `${((state.bookSpread + 1) / totalSpreads) * 100}%`;
    const atStart = state.bookSpread <= 0;
    const atEnd = state.bookSpread >= totalSpreads - 1;
    for (const id of ["book-prev", "book-prev-bottom"]) {
      const el = document.getElementById(id);
      if (el) el.disabled = atStart;
    }
    for (const id of ["book-next", "book-next-bottom"]) {
      const el = document.getElementById(id);
      if (el) el.disabled = atEnd;
    }
  }

  function goToSpread(delta) {
    const next = Math.min(state.bookSpreads.length - 1, Math.max(0, state.bookSpread + delta));
    if (next === state.bookSpread) return;
    state.bookSpread = next;
    renderBook();
  }

  function currentBookPhotoIndex() {
    const spread = state.bookSpreads[state.bookSpread] || [];
    const photoPage = spread.find((p) => p.type === "photo");
    return photoPage ? photoPage.photoIndex : null;
  }

  /* ---------------------------------------------------------------- */
  /* Lightbox                                                         */
  /* ---------------------------------------------------------------- */

  function openLightbox(list, index) {
    if (!list.length) return;
    state.lightboxList = list;
    state.lightboxIndex = Math.max(0, Math.min(list.length - 1, index));
    state.lastFocus = document.activeElement;
    const box = $("#lightbox");
    if (!box) return;
    box.hidden = false;
    document.body.style.overflow = "hidden";
    renderLightbox();
    const close = $("#lightbox-close");
    if (close) close.focus({ preventScroll: true });
  }

  function closeLightbox() {
    const box = $("#lightbox");
    if (!box || box.hidden) return;
    box.hidden = true;
    document.body.style.overflow = "";
    if (state.lastFocus && typeof state.lastFocus.focus === "function") {
      state.lastFocus.focus({ preventScroll: true });
    }
  }

  function renderLightbox() {
    const list = state.lightboxList;
    const p = list[state.lightboxIndex];
    if (!p) return;
    const img = $("#lightbox-img");
    if (img) {
      img.src = p.url;
      img.alt = `${p.title || "Photo"} — ${p.seriesTitle || "Kara"}`;
    }
    setText("lightbox-series", p.seriesTitle || "");
    setText("lightbox-title", p.title || "Sans titre");
    setText("lightbox-caption", p.caption || "");
    setText("lightbox-credit", p.credit ? `© ${p.credit}` : "");
    setText("lightbox-year", p.year || "");
    setText("lightbox-count", `${pad2(state.lightboxIndex + 1)} / ${pad2(list.length)}`);

    const prev = $("#lightbox-prev");
    const next = $("#lightbox-next");
    const multiple = list.length > 1;
    if (prev) prev.hidden = !multiple;
    if (next) next.hidden = !multiple;

    if (multiple) {
      const nextPhoto = list[(state.lightboxIndex + 1) % list.length];
      const preload = new Image();
      preload.src = nextPhoto.url;
    }
  }

  function stepLightbox(delta) {
    const len = state.lightboxList.length;
    if (len <= 1) return;
    state.lightboxIndex = (state.lightboxIndex + delta + len) % len;
    renderLightbox();
  }

  /* ---------------------------------------------------------------- */
  /* UI events                                                        */
  /* ---------------------------------------------------------------- */

  function setupEvents() {
    const menuToggle = $("#menu-toggle");
    const nav = $("#main-nav");
    if (menuToggle && nav) {
      menuToggle.addEventListener("click", () => {
        const open = nav.classList.toggle("open");
        menuToggle.setAttribute("aria-expanded", String(open));
      });
      $$("a", nav).forEach((a) =>
        a.addEventListener("click", () => {
          nav.classList.remove("open");
          menuToggle.setAttribute("aria-expanded", "false");
        }),
      );
    }

    for (const id of ["book-prev", "book-prev-bottom"]) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", () => goToSpread(-1));
    }
    for (const id of ["book-next", "book-next-bottom"]) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", () => goToSpread(1));
    }

    const spreadEl = $("#book-spread");
    if (spreadEl) {
      spreadEl.addEventListener(
        "touchstart",
        (event) => {
          state.touchStartX = event.changedTouches[0]?.clientX ?? null;
        },
        { passive: true },
      );
      spreadEl.addEventListener(
        "touchend",
        (event) => {
          if (state.touchStartX === null) return;
          const delta = (event.changedTouches[0]?.clientX ?? state.touchStartX) - state.touchStartX;
          state.touchStartX = null;
          if (Math.abs(delta) > 55) goToSpread(delta < 0 ? 1 : -1);
        },
        { passive: true },
      );
    }

    const lightbox = $("#lightbox");
    if (lightbox) {
      $("#lightbox-close")?.addEventListener("click", closeLightbox);
      $("#lightbox-prev")?.addEventListener("click", () => stepLightbox(-1));
      $("#lightbox-next")?.addEventListener("click", () => stepLightbox(1));
      lightbox.addEventListener("click", (event) => {
        if (event.target === lightbox) closeLightbox();
      });
      let startX = null;
      lightbox.addEventListener(
        "touchstart",
        (event) => {
          startX = event.changedTouches[0]?.clientX ?? null;
        },
        { passive: true },
      );
      lightbox.addEventListener(
        "touchend",
        (event) => {
          if (startX === null) return;
          const delta = (event.changedTouches[0]?.clientX ?? startX) - startX;
          startX = null;
          if (Math.abs(delta) > 55) stepLightbox(delta < 0 ? 1 : -1);
        },
        { passive: true },
      );
    }

    document.addEventListener("keydown", (event) => {
      const box = $("#lightbox");
      if (box && !box.hidden) {
        if (event.key === "Escape") closeLightbox();
        else if (event.key === "ArrowLeft") stepLightbox(-1);
        else if (event.key === "ArrowRight") stepLightbox(1);
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (["input", "textarea", "select"].includes(tag)) return;
      const book = document.getElementById("book");
      if (!book || book.hidden) return;
      const rect = book.getBoundingClientRect();
      const inView = rect.top < window.innerHeight * 0.75 && rect.bottom > window.innerHeight * 0.2;
      if (!inView) return;
      event.preventDefault();
      goToSpread(event.key === "ArrowRight" ? 1 : -1);
    });

    let resizeTimer = null;
    let lastPer = bookPerSpread();
    window.addEventListener("resize", () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const per = bookPerSpread();
        if (per !== lastPer) {
          const anchor = currentBookPhotoIndex();
          lastPer = per;
          rebuildBook(anchor);
        }
      }, 150);
    });

    // Active nav link on scroll
    const sections = ["accueil", "book", "series", "galerie", "apropos", "contact"]
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    if ("IntersectionObserver" in window && sections.length) {
      const navObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const id = entry.target.id;
            $$(".main-nav a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${id}`));
          }
        },
        { rootMargin: "-35% 0px -55% 0px", threshold: 0 },
      );
      sections.forEach((section) => navObserver.observe(section));
    }
  }

  function setupReveal() {
    const items = $$(".reveal");
    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    items.forEach((el) => observer.observe(el));
  }

  setupEvents();
  setupReveal();
  loadSite();
})();
