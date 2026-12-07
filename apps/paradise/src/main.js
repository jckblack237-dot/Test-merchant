import './styles.css';
import { site } from './content.js';
import { icon } from './icons.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: site.currency, maximumFractionDigits: 0 });
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- Content ---------------------------------------------------------------

function fillText() {
  $$('[data-text]').forEach((el) => {
    const v = site[el.dataset.text];
    if (v != null) el.textContent = v;
  });
  $('#facts').innerHTML = [
    ...site.quickFacts,
    { value: site.contact.checkIn, label: 'check-in' },
    { value: site.contact.checkOut, label: 'check-out' },
  ]
    .map((f) => `<div><dt>${esc(f.value)}</dt><dd>${esc(f.label)}</dd></div>`)
    .join('');
}

function renderRooms() {
  $('#roomGrid').innerHTML = site.rooms
    .map(
      (r) => `
      <article class="room reveal">
        <div class="room-media"><img data-view="${esc(r.view)}" ${r.image ? `src="${esc(r.image)}"` : ''} alt="${esc(r.name)}" loading="lazy" /></div>
        <div class="room-body">
          <div class="room-top">
            <h3>${esc(r.name)}</h3>
            <p class="price"><b>${money.format(r.price)}</b><span>/ night</span></p>
          </div>
          <p>${esc(r.blurb)}</p>
          <ul class="room-meta">
            <li>${icon('users')} Up to ${r.guests}</li>
            <li>${icon('bed')} ${esc(r.bed)}</li>
            <li>${icon('ruler')} ${esc(r.size)}</li>
          </ul>
          <ul class="chips">${r.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
          <a class="btn btn-ink btn-block" href="#book" data-pick-room="${esc(r.id)}">Request this room</a>
        </div>
      </article>`,
    )
    .join('');
}

function renderAmenities() {
  $('#amenityGrid').innerHTML = site.amenities
    .map((a) => `<li><span class="amenity-icon">${icon(a.icon)}</span><div><h3>${esc(a.title)}</h3><p>${esc(a.text)}</p></div></li>`)
    .join('');
}

function renderGallery() {
  $('#galleryGrid').innerHTML = site.gallery
    .map(
      (g, i) => `
      <button class="tile reveal" data-index="${i}" aria-label="Open photo: ${esc(g.caption)}">
        <img data-view="${esc(g.view)}" ${g.image ? `src="${esc(g.image)}"` : ''} alt="${esc(g.caption)}" loading="lazy" />
        <span class="tile-cap">${esc(g.caption)}</span>
      </button>`,
    )
    .join('');
}

function renderContact() {
  const c = site.contact;
  const wa = `https://wa.me/${c.whatsapp}`;
  $('#contactPanel').innerHTML = `
    <h3>Say hello</h3>
    <ul class="contact-list">
      <li>${icon('pin')}<span>${c.address.map(esc).join('<br/>')}</span></li>
      <li>${icon('chat')}<a href="${wa}" target="_blank" rel="noopener">WhatsApp us</a></li>
      <li>${icon('phone')}<a href="tel:${esc(c.phone.replace(/\s+/g, ''))}">${esc(c.phone)}</a></li>
      <li>${icon('mail')}<a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>
      <li>${icon('clock')}<span>Check-in from ${esc(c.checkIn)} · Check-out by ${esc(c.checkOut)}</span></li>
    </ul>
    <a class="btn btn-sun btn-block" href="#book">Request a booking</a>`;

  const d = 0.02;
  const bbox = [c.lon - d, c.lat - d * 0.7, c.lon + d, c.lat + d * 0.7].join('%2C');
  $('#map').src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${c.lat}%2C${c.lon}`;
  $('#mapLink').href = `https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lon}#map=15/${c.lat}/${c.lon}`;
  $('#footAddr').textContent = c.address.join(', ');
  $('#copyright').textContent = `© ${new Date().getFullYear()} ${site.name} ${site.kind}`;

  const reviews = $('#reviews');
  if (!site.reviews.length) {
    reviews.remove();
    return;
  }
  reviews.innerHTML = site.reviews
    .map(
      (r) => `
      <figure class="review panel reveal">
        <div class="stars" aria-label="${r.rating} out of 5 stars">${icon('star', 'icon star').repeat(r.rating)}</div>
        <blockquote>“${esc(r.text)}”</blockquote>
        <figcaption><b>${esc(r.name)}</b> · ${esc(r.from)}${site.reviewsAreSamples ? ' <span class="tag">sample</span>' : ''}</figcaption>
      </figure>`,
    )
    .join('');
}

// --- Booking ---------------------------------------------------------------

function isoLocal(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function setupBooking() {
  const form = $('#bookForm');
  const room = $('#fRoom');
  const guests = $('#fGuests');
  const rooms = $('#fRooms');
  const fin = $('#fIn');
  const fout = $('#fOut');
  const err = $('#formError');

  room.innerHTML = site.rooms.map((r) => `<option value="${esc(r.id)}">${esc(r.name)} · ${money.format(r.price)}/night</option>`).join('');
  guests.innerHTML = Array.from({ length: 8 }, (_, i) => `<option>${i + 1}</option>`).join('');
  guests.value = '2';
  $('#sendWa').innerHTML = `${icon('chat')} Send via WhatsApp`;
  $('#sendMail').innerHTML = `${icon('mail')} Send via email`;

  const today = new Date();
  fin.min = isoLocal(today);
  const plus = (iso, n) => {
    const d = new Date(`${iso}T12:00:00`);
    d.setDate(d.getDate() + n);
    return isoLocal(d);
  };

  const nights = () => {
    if (!fin.value || !fout.value) return 0;
    return Math.round((new Date(`${fout.value}T12:00:00`) - new Date(`${fin.value}T12:00:00`)) / 86400000);
  };
  const selected = () => site.rooms.find((r) => r.id === room.value) || site.rooms[0];

  function update() {
    if (fin.value) {
      fout.min = plus(fin.value, 1);
      if (fout.value && fout.value <= fin.value) fout.value = plus(fin.value, 1);
    }
    const r = selected();
    const n = nights();
    const qty = Number(rooms.value);
    const g = Number(guests.value);
    const s = $('#summary');
    if (n > 0) {
      s.innerHTML = `<span>${n} night${n > 1 ? 's' : ''} · ${qty} × ${esc(r.name)}</span><b>Estimated ${money.format(n * qty * r.price)}</b>`;
    } else {
      s.innerHTML = `<span>Pick your dates to see an estimate.</span>`;
    }
    if (g > r.guests * qty) {
      s.innerHTML += `<small>The ${esc(r.name)} sleeps up to ${r.guests} per room — consider adding a room.</small>`;
    }
    err.textContent = '';
  }
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();

  $$('[data-pick-room]').forEach((a) =>
    a.addEventListener('click', () => {
      room.value = a.dataset.pickRoom;
      update();
      setTimeout(() => $('#fName').focus({ preventScroll: true }), 700);
    }),
  );

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const via = e.submitter?.dataset.via || 'whatsapp';
    const name = $('#fName').value.trim();
    if (!name) return fail('Please tell us your name.', '#fName');
    if (!fin.value) return fail('Please choose a check-in date.', '#fIn');
    if (!fout.value || nights() <= 0) return fail('Please choose a check-out date after check-in.', '#fOut');

    const r = selected();
    const n = nights();
    const fmt = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const lines = [
      `Hello ${site.name}! I'd like to request a stay.`,
      '',
      `Name: ${name}`,
      `Room: ${r.name} × ${rooms.value}`,
      `Check-in: ${fmt(fin.value)}`,
      `Check-out: ${fmt(fout.value)} (${n} night${n > 1 ? 's' : ''})`,
      `Guests: ${guests.value}`,
      `Estimated total: ${money.format(n * Number(rooms.value) * r.price)}`,
    ];
    const msg = $('#fMsg').value.trim();
    if (msg) lines.push('', `Notes: ${msg}`);
    const text = lines.join('\n');

    if (via === 'email') {
      const subject = `Booking request: ${r.name}, ${fin.value} to ${fout.value}`;
      window.location.href = `mailto:${site.contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
    } else {
      window.open(`https://wa.me/${site.contact.whatsapp}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    }
  });

  function fail(message, field) {
    err.textContent = message;
    $(field).focus();
  }
}

// --- Navigation ------------------------------------------------------------

function setupNav() {
  const nav = $('#nav');
  const toggle = $('#navToggle');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  });
  $$('#navLinks a').forEach((a) =>
    a.addEventListener('click', () => {
      toggle.setAttribute('aria-expanded', 'false');
      nav.classList.remove('open');
    }),
  );
}

function setupReveal() {
  if (reducedMotion || !('IntersectionObserver' in window)) {
    $$('.reveal').forEach((el) => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      }),
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  $$('.reveal').forEach((el) => io.observe(el));
}

// --- Lightbox --------------------------------------------------------------

function setupLightbox() {
  const box = $('#lightbox');
  const img = $('#lbImg');
  const cap = $('#lbCap');
  let index = 0;
  $('#lbClose').innerHTML = icon('close');
  $('#lbPrev').innerHTML = icon('left');
  $('#lbNext').innerHTML = icon('right');

  const show = (i) => {
    const tiles = $$('#galleryGrid .tile img');
    index = (i + tiles.length) % tiles.length;
    img.src = tiles[index].src;
    img.alt = tiles[index].alt;
    cap.textContent = site.gallery[index].caption;
  };
  $('#galleryGrid').addEventListener('click', (e) => {
    const tile = e.target.closest('.tile');
    if (!tile) return;
    show(Number(tile.dataset.index));
    box.showModal();
  });
  $('#lbClose').addEventListener('click', () => box.close());
  $('#lbPrev').addEventListener('click', () => show(index - 1));
  $('#lbNext').addEventListener('click', () => show(index + 1));
  box.addEventListener('click', (e) => e.target === box && box.close());
  box.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(index - 1);
    if (e.key === 'ArrowRight') show(index + 1);
  });
}

// --- 3D world --------------------------------------------------------------

async function setupWorld() {
  const canvas = $('#scene');
  const loader = $('#loader');
  const done = () => {
    loader.classList.add('hide');
    setTimeout(() => loader.remove(), 900);
  };

  let world;
  try {
    const { createWorld } = await import('./scene.js');
    world = createWorld(canvas, { reducedMotion, wordmark: site.name.toUpperCase() });
  } catch (e) {
    console.warn('3D scene unavailable, using static background.', e);
    document.body.classList.add('no-webgl');
    $$('img[data-view]:not([src])').forEach((img) => img.closest('.room-media, .tile')?.classList.add('placeholder'));
    done();
    return;
  }

  // Render preview stills for rooms/gallery that don't have real photos yet.
  const cache = new Map();
  for (const img of $$('img[data-view]:not([src])')) {
    const view = img.dataset.view;
    if (!cache.has(view)) {
      cache.set(view, world.snapshot(view));
      await new Promise((r) => setTimeout(r, 0));
    }
    img.src = cache.get(view);
  }

  // Scroll → camera progress through section keyframes.
  const sections = $$('main > section');
  const navLinks = $$('[data-nav]');
  let centers = [];
  const measure = () => {
    centers = sections.map((s) => s.offsetTop + s.offsetHeight / 2);
  };
  const onScroll = () => {
    const y = window.scrollY + window.innerHeight / 2;
    let f = 0;
    if (y <= centers[0]) f = 0;
    else if (y >= centers[centers.length - 1]) f = centers.length - 1;
    else {
      for (let i = 0; i < centers.length - 1; i++) {
        if (y >= centers[i] && y < centers[i + 1]) {
          f = i + (y - centers[i]) / (centers[i + 1] - centers[i]);
          break;
        }
      }
    }
    world.setProgress(f);
    const active = Math.round(f);
    navLinks.forEach((a) => a.classList.toggle('active', Number(a.dataset.nav) === active));
    $('#nav').classList.toggle('solid', window.scrollY > 40);
  };
  measure();
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => {
    world.resize();
    measure();
    onScroll();
  });
  document.fonts?.ready.then(() => {
    measure();
    onScroll();
  });
  new ResizeObserver(() => {
    measure();
    onScroll();
  }).observe(document.querySelector('main'));

  // Drag on the open sky/sea to orbit; gentle parallax from the mouse.
  let dragging = null;
  const hint = $('#dragHint');
  canvas.addEventListener('pointerdown', (e) => {
    dragging = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('grabbing');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== dragging.id) return;
    world.drag(e.clientX - dragging.x, e.clientY - dragging.y);
    dragging.x = e.clientX;
    dragging.y = e.clientY;
    hint?.classList.add('used');
  });
  const end = () => {
    dragging = null;
    canvas.classList.remove('grabbing');
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  if (!reducedMotion) {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      world.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    });
  }

  world.renderOnce();
  world.start();
  requestAnimationFrame(done);
}

// ---------------------------------------------------------------------------

fillText();
renderRooms();
renderAmenities();
renderGallery();
renderContact();
setupBooking();
setupNav();
setupLightbox();
setupReveal();
setupWorld();
