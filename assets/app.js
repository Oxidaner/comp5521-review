/* ============================================================
   COMP5521 Exam Review — App Script
   Self-contained, null-safe, no dependencies.
   ============================================================ */
(function () {
  'use strict';

  var root = document.documentElement;
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  /* ---------- storage helpers (never throw) ---------- */
  var store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* quota / private mode */ }
    }
  };

  var KEYS = {
    theme: 'comp5521_theme',
    mastery: 'comp5521_mastery',
    vocab: 'comp5521_custom_vocab'
  };

  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function debounce(fn, wait) {
    var t;
    return function () {
      var args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, wait);
    };
  }

  /* ============================================================
     1. Theme toggle (light → sepia → dark)
     ============================================================ */
  var THEMES = ['light', 'sepia', 'dark'];
  var THEME_LABEL = { light: '☀️ 明亮', sepia: '📜 护眼暖纸', dark: '🌙 深夜护眼' };

  function applyTheme(theme) {
    if (THEMES.indexOf(theme) === -1) theme = 'light';
    root.setAttribute('data-theme', theme);
    var btn = $('#themeBtn');
    if (btn) {
      btn.setAttribute('aria-label', '切换主题（当前：' + THEME_LABEL[theme] + '）');
      btn.setAttribute('title', '主题：' + THEME_LABEL[theme] + '（点击切换）');
      btn.textContent = theme === 'light' ? '🌙' : (theme === 'sepia' ? '☀️' : '📜');
    }
  }

  function initTheme() {
    var saved = null;
    try { saved = window.localStorage.getItem(KEYS.theme); } catch (e) { /* ignore */ }
    if (saved) { try { saved = JSON.parse(saved); } catch (e) { /* raw string */ } }
    if (THEMES.indexOf(saved) === -1) {
      var attr = root.getAttribute('data-theme');
      saved = THEMES.indexOf(attr) !== -1 ? attr : 'light';
    }
    applyTheme(saved);

    $$('[data-theme-toggle]').forEach(function (btn) {
      if (btn.dataset.themeBound) return;
      btn.dataset.themeBound = '1';
      btn.addEventListener('click', function () {
        var cur = root.getAttribute('data-theme') || 'light';
        var next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
        applyTheme(next);
        try { window.localStorage.setItem(KEYS.theme, JSON.stringify(next)); } catch (e) { /* ignore */ }
      });
    });
  }

  /* ============================================================
     2. Mobile drawer
     ============================================================ */
  function initDrawer() {
    var toggle = $('#menuToggle');
    var sidebar = $('.sidebar');
    var backdrop = $('.sidebar-backdrop');
    if (!sidebar) return;

    function setOpen(open) {
      document.body.classList.toggle('nav-open', open);
      if (backdrop) backdrop.classList.toggle('open', open);
      if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (toggle) {
      toggle.setAttribute('aria-expanded', 'false');
      toggle.addEventListener('click', function () {
        setOpen(!document.body.classList.contains('nav-open'));
      });
    }
    if (backdrop) backdrop.addEventListener('click', function () { setOpen(false); });
    $$('.toc-link', sidebar).forEach(function (link) {
      link.addEventListener('click', function () {
        if (window.matchMedia('(max-width: 959px)').matches) setOpen(false);
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('nav-open')) setOpen(false);
    });
    window.addEventListener('resize', debounce(function () {
      if (!window.matchMedia('(max-width: 959px)').matches) setOpen(false);
    }, 150));
  }

  /* ============================================================
     3. Scrollspy for TOC
     ============================================================ */
  function initScrollspy() {
    var links = $$('.toc-link');
    if (!links.length) return;

    var map = [];
    links.forEach(function (link) {
      var href = link.getAttribute('href') || '';
      if (href.charAt(0) !== '#') return;
      var target = document.getElementById(href.slice(1));
      if (target) map.push({ link: link, target: target });
    });
    if (!map.length) return;

    function setActive(active) {
      map.forEach(function (item) { item.link.classList.toggle('active', item === active); });
    }

    var ticking = false;
    function update() {
      ticking = false;
      var offset = 130;
      var current = map[0];
      for (var i = 0; i < map.length; i++) {
        var rect = map[i].target.getBoundingClientRect();
        if (rect.top - offset <= 0) current = map[i];
        else break;
      }
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) {
        current = map[map.length - 1];
      }
      setActive(current);

      var activeLink = current.link;
      var sidebar = $('.sidebar');
      if (sidebar && activeLink && sidebar.scrollHeight > sidebar.clientHeight) {
        var lTop = activeLink.offsetTop, lH = activeLink.offsetHeight;
        if (lTop < sidebar.scrollTop || lTop + lH > sidebar.scrollTop + sidebar.clientHeight) {
          sidebar.scrollTo({ top: Math.max(0, lTop - sidebar.clientHeight / 2), behavior: 'smooth' });
        }
      }
    }

    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', debounce(update, 150));
    update();
  }

  /* ============================================================
     4. Mastery checkboxes + progress card
     ============================================================ */
  function initMastery() {
    var checks = $$('.mastery-check[data-id]');
    var fill = $('#progressFill');
    var text = $('#progressText');
    if (!checks.length && !fill && !text) return;

    var state = store.get(KEYS.mastery, {});
    if (!state || typeof state !== 'object') state = {};

    function render() {
      var total = checks.length;
      var done = 0;
      checks.forEach(function (c) { if (state[c.dataset.id]) done++; });
      var pct = total ? Math.round((done / total) * 100) : 0;
      if (fill) {
        fill.style.width = pct + '%';
        fill.setAttribute('role', 'progressbar');
        fill.setAttribute('aria-valuenow', String(pct));
        fill.setAttribute('aria-valuemin', '0');
        fill.setAttribute('aria-valuemax', '100');
      }
      if (text) text.textContent = done + ' / ' + total + ' 已掌握' + (total ? '（' + pct + '%）' : '');
      checks.forEach(function (c) {
        var card = c.closest('.qa-card, .section, li, .mastery-row');
        if (card) card.classList.toggle('is-mastered', !!state[c.dataset.id]);
      });
    }

    checks.forEach(function (c) {
      var id = c.dataset.id;
      c.checked = !!state[id];
      c.addEventListener('change', function () {
        state[id] = c.checked;
        store.set(KEYS.mastery, state);
        render();
      });
    });

    var reset = $('[data-mastery-reset]');
    if (reset) {
      reset.addEventListener('click', function () {
        state = {};
        checks.forEach(function (c) { c.checked = false; });
        store.set(KEYS.mastery, state);
        render();
      });
    }

    render();
  }

  /* ============================================================
     5. Vocab flashcards
     ============================================================ */
  function initVocab() {
    var grid = $('#vocabGrid');
    var toggleBtn = $('#toggleHideZh');
    var form = $('#addVocabForm');
    if (!grid) return;

    /* --- hide-zh toggle --- */
    if (toggleBtn) {
      var HIDE = '🙈 遮住中文（路上默背自测）';
      var SHOW = '👀 显示全部中文';
      function setHidden(hidden) {
        grid.classList.toggle('hide-zh', hidden);
        toggleBtn.textContent = hidden ? SHOW : HIDE;
        toggleBtn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
        if (!hidden) $$('.vocab-card.revealed', grid).forEach(function (c) { c.classList.remove('revealed'); });
      }
      setHidden(false);
      toggleBtn.addEventListener('click', function () { setHidden(!grid.classList.contains('hide-zh')); });
    }

    /* --- click to reveal (event delegation) --- */
    grid.addEventListener('click', function (e) {
      var del = e.target.closest('.vocab-del');
      if (del) {
        e.stopPropagation();
        var card = del.closest('.vocab-card');
        if (card) removeCustom(card);
        return;
      }
      if (!grid.classList.contains('hide-zh')) return;
      var c = e.target.closest('.vocab-card');
      if (c) c.classList.toggle('revealed');
    });

    /* --- category filter --- */
    var filters = $$('.vocab-filter[data-cat]');
    function applyFilter(cat) {
      var shown = 0;
      $$('.vocab-card', grid).forEach(function (card) {
        var cardCat = card.dataset.cat || '';
        var match = !cat || cat === 'all' || cardCat === cat;
        card.classList.toggle('search-hidden', !match);
        if (match) shown++;
      });
      filters.forEach(function (f) {
        f.classList.toggle('active', (f.dataset.cat || 'all') === (cat || 'all'));
        f.setAttribute('aria-pressed', (f.dataset.cat || 'all') === (cat || 'all') ? 'true' : 'false');
      });
      var empty = $('.vocab-empty', grid);
      if (!shown && !empty) {
        var d = document.createElement('div');
        d.className = 'vocab-empty';
        d.textContent = '这个分类下还没有词条。';
        grid.appendChild(d);
      } else if (shown && empty) {
        empty.remove();
      }
    }
    filters.forEach(function (f) {
      f.addEventListener('click', function () { applyFilter(f.dataset.cat); });
    });
    if (filters.length) {
      var active = filters.filter(function (f) { return f.classList.contains('active'); })[0];
      applyFilter(active ? active.dataset.cat : 'all');
    }

    /* --- custom cards --- */
    function readCustom() {
      var list = store.get(KEYS.vocab, []);
      return Array.isArray(list) ? list : [];
    }
    function writeCustom(list) { store.set(KEYS.vocab, list); }

    function buildCard(item) {
      var el = document.createElement('article');
      el.className = 'vocab-card is-custom';
      el.dataset.cat = item.cat || 'custom';
      el.dataset.customId = item.id;
      el.innerHTML =
        '<button type="button" class="vocab-del" aria-label="删除生词" title="删除">✕</button>' +
        '<span class="vocab-cat">' + esc(item.cat || '生词') + '</span>' +
        '<div class="vocab-term">' + esc(item.term) + '</div>' +
        '<div class="vocab-zh">' + esc(item.zh) + '</div>' +
        (item.note ? '<div class="vocab-note">' + esc(item.note) + '</div>' : '');
      return el;
    }

    function removeCustom(card) {
      var id = card.dataset.customId;
      var list = readCustom().filter(function (x) { return String(x.id) !== String(id); });
      writeCustom(list);
      card.remove();
      var activeF = $('.vocab-filter.active');
      applyFilter(activeF ? activeF.dataset.cat : 'all');
    }

    readCustom().forEach(function (item) {
      if (!item || !item.term) return;
      grid.appendChild(buildCard(item));
    });

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var term = $('#newTerm'), zh = $('#newZh'), note = $('#newNote');
        var t = term ? term.value.trim() : '';
        var z = zh ? zh.value.trim() : '';
        if (!t) { if (term) term.focus(); return; }
        var activeF = $('.vocab-filter.active');
        var item = {
          id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
          term: t,
          zh: z || '（暂无释义）',
          note: note ? note.value.trim() : '',
          cat: 'custom'
        };
        var list = readCustom();
        list.push(item);
        writeCustom(list);
        grid.appendChild(buildCard(item));
        if (term) term.value = '';
        if (zh) zh.value = '';
        if (note) note.value = '';
        if (activeF && activeF.dataset.cat !== 'all' && activeF.dataset.cat !== 'custom') applyFilter('all');
      });
    }
  }

  /* ============================================================
     6. Collapsible QA cards + expand/collapse all + paper tabs
     ============================================================ */
  function setCardOpen(card, open) {
    var header = $('.qa-header', card);
    var body = $('.qa-body', card);
    var btn = $('.qa-toggle-btn', card);
    card.classList.toggle('open', open);
    if (header) header.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (body) {
      if (open) body.removeAttribute('hidden');
      else body.setAttribute('hidden', '');
    }
  }

  function initQA() {
    var cards = $$('.qa-card');
    cards.forEach(function (card) {
      var header = $('.qa-header', card);
      var body = $('.qa-body', card);
      if (!header || !body) return;
      if (!body.hasAttribute('hidden') && !card.classList.contains('open')) {
        setCardOpen(card, false);
      } else {
        setCardOpen(card, card.classList.contains('open') || header.getAttribute('aria-expanded') === 'true');
      }
      if (header.dataset.bound) return;
      header.dataset.bound = '1';
      header.setAttribute('role', 'button');
      header.setAttribute('tabindex', header.tagName === 'BUTTON' ? '-1' : '0');
      header.addEventListener('click', function (e) {
        if (e.target.closest('a, input, label, .mastery-check')) return;
        setCardOpen(card, !card.classList.contains('open'));
      });
      header.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setCardOpen(card, !card.classList.contains('open'));
        }
      });
    });

    var expandAll = $('#expandAllBtn');
    var collapseAll = $('#collapseAllBtn');
    if (expandAll) expandAll.addEventListener('click', function () {
      $$('.qa-card').forEach(function (c) { if (!c.classList.contains('search-hidden')) setCardOpen(c, true); });
    });
    if (collapseAll) collapseAll.addEventListener('click', function () {
      $$('.qa-card').forEach(function (c) { setCardOpen(c, false); });
    });

    /* paper tabs */
    var tabs = $$('.paper-tab[data-paper]');
    if (!tabs.length) return;
    function applyPaper(paper) {
      tabs.forEach(function (t) {
        var on = t.dataset.paper === paper;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      $$('[data-paper-item], .qa-card[data-paper]').forEach(function (el) {
        var p = el.dataset.paperItem || el.dataset.paper;
        el.classList.toggle('search-hidden', !(paper === 'all' || !p || p === paper));
      });
    }
    tabs.forEach(function (t) {
      t.addEventListener('click', function () { applyPaper(t.dataset.paper); });
    });
    var current = tabs.filter(function (t) { return t.classList.contains('active'); })[0];
    applyPaper(current ? current.dataset.paper : 'all');
  }

  /* ============================================================
     7. Real-time search (filter + highlight + count + jump)
     ============================================================ */
  function initSearch() {
    var input = $('#searchInput');
    var countEl = $('#searchCount');
    var clearBtn = $('#searchClear');
    var wrap = input ? input.closest('.search') : null;
    if (!input) return;

    var items = $$('.searchable');
    var originals = new WeakMap();
    var noResults = null;

    function ensureNoResults() {
      if (noResults) return noResults;
      noResults = document.createElement('div');
      noResults.className = 'no-results';
      noResults.textContent = '没有找到匹配内容，换个关键词试试。';
      noResults.hidden = true;
      var main = $('.main') || document.body;
      main.appendChild(noResults);
      return noResults;
    }

    function clearMarks(el) {
      $$('mark.search-hit', el).forEach(function (m) {
        var parent = m.parentNode;
        if (!parent) return;
        parent.replaceChild(document.createTextNode(m.textContent), m);
        parent.normalize();
      });
    }

    function highlight(el, term) {
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode: function (node) {
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          var p = node.parentNode;
          if (!p) return NodeFilter.FILTER_REJECT;
          var tag = p.nodeName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'MARK') return NodeFilter.FILTER_REJECT;
          if (p.closest && p.closest('.katex, .no-results, button')) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      var targets = [];
      while (walker.nextNode()) targets.push(walker.currentNode);
      var lower = term.toLowerCase();
      targets.forEach(function (node) {
        var text = node.nodeValue;
        var idx = text.toLowerCase().indexOf(lower);
        if (idx === -1) return;
        var frag = document.createDocumentFragment();
        var last = 0;
        while (idx !== -1) {
          if (idx > last) frag.appendChild(document.createTextNode(text.slice(last, idx)));
          var mark = document.createElement('mark');
          mark.className = 'search-hit';
          mark.textContent = text.slice(idx, idx + term.length);
          frag.appendChild(mark);
          last = idx + term.length;
          idx = text.toLowerCase().indexOf(lower, last);
        }
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        node.parentNode.replaceChild(frag, node);
      });
    }

    function reset() {
      items.forEach(function (el) {
        clearMarks(el);
        el.classList.remove('search-hidden', 'search-current');
      });
      $$('.toc-list li').forEach(function (li) { li.classList.remove('search-hidden'); });
      if (noResults) noResults.hidden = true;
      if (wrap) wrap.classList.remove('has-value');
      if (countEl) { countEl.textContent = ''; countEl.classList.remove('is-zero'); }
    }

    function run() {
      var term = input.value.trim();
      if (!term) { reset(); return; }
      if (wrap) wrap.classList.add('has-value');

      var lower = term.toLowerCase();
      var matches = 0;
      var firstEl = null;

      items.forEach(function (el) {
        clearMarks(el);
        var hay = (el.textContent || '').toLowerCase();
        var hit = hay.indexOf(lower) !== -1;
        el.classList.toggle('search-hidden', !hit);
        el.classList.remove('search-current');
        if (hit) {
          matches++;
          if (!firstEl) firstEl = el;
          highlight(el, term);
          var card = el.classList.contains('qa-card') ? el : el.closest('.qa-card');
          if (card) {
            var body = $('.qa-body', card);
            if (body && body.hasAttribute('hidden')) setCardOpen(card, true);
          }
        }
      });

      /* hide TOC entries pointing at hidden sections */
      $$('.toc-link').forEach(function (link) {
        var href = link.getAttribute('href') || '';
        if (href.charAt(0) !== '#') return;
        var target = document.getElementById(href.slice(1));
        if (!target) return;
        var hidden = !!target.closest('.search-hidden') || target.classList.contains('search-hidden');
        var li = link.closest('li');
        if (li) li.classList.toggle('search-hidden', hidden);
      });

      if (countEl) {
        countEl.textContent = matches ? matches + ' 项匹配' : '0 匹配';
        countEl.classList.toggle('is-zero', matches === 0);
      }
      var nr = ensureNoResults();
      nr.hidden = matches > 0;

      if (firstEl) {
        firstEl.classList.add('search-current');
      }
    }

    function jumpToFirst() {
      var first = $('.search-current');
      if (!first) return;
      var y = first.getBoundingClientRect().top + window.scrollY - 96;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    }

    var debounced = debounce(run, 140);
    input.addEventListener('input', debounced);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); run(); jumpToFirst(); }
      if (e.key === 'Escape') { input.value = ''; run(); input.blur(); }
    });
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        input.value = '';
        run();
        input.focus();
      });
    }
    document.addEventListener('keydown', function (e) {
      if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) &&
          !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
  }

  /* ============================================================
     8. Back to top
     ============================================================ */
  function initBackToTop() {
    var btn = $('#backToTop');
    if (!btn) return;
    function update() { btn.classList.toggle('visible', window.scrollY > 420); }
    window.addEventListener('scroll', update, { passive: true });
    btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    update();
  }

  /* ============================================================
     9. Boot
     ============================================================ */
  function boot() {
    initTheme();
    initDrawer();
    initQA();
    initMastery();
    initVocab();
    initSearch();
    initScrollspy();
    initBackToTop();
    root.classList.remove('no-js');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
