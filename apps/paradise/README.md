# Paradise Guesthouse website

A one-page site for Paradise built around **one hero object**: the
guesthouse bungalow on its own sand islet, sitting on mirror-calm water.

- **Hero:** a giant 3D **PARADISE** wordmark is woven through the object. Some
  letters sit in front of the bungalow and palms, and others sit behind them.
  When the visitor scrolls, the letters scatter away.
- **Hero text:** the tagline and buttons sit in the bottom corners, clear of
  the object.
- **Sections:** every section is a single column on alternating sides. As the
  visitor scrolls, the camera orbits the bungalow and slides it into the empty
  half of the screen, so it never sits under text. The light moves from soft
  morning to sunset on the way down.
- **Scrolling in 3D:**
  - The hero is pinned for the first stretch of scrolling. That scroll flies
    the camera toward the bungalow while the wordmark parts and streams past
    the lens.
  - Content cards tilt back as they rise into view, sit flat while centred,
    and tip forward and recede as they leave.
  - Momentum scrolling (via [Lenis](https://github.com/darkroomengineering/lenis))
    makes the camera and content glide.
  - A section rail on the right shows progress and jumps to a section when
    clicked.
  - With reduced motion turned on, smooth scrolling and the card tilt are
    switched off.
- **Look:** glass bubbles, drifting specks of light, glow and film grain give
  the scene a soft, dreamy finish. Visitors can drag the sky or sea to turn the
  island.

Built with [three.js](https://threejs.org/) and Vite. The 3D world is created in
code, so there are no 3D model files to load.

## Run it

```bash
npm install                 # from the repo root
npm run dev:paradise        # http://localhost:5175
npm run build:paradise      # static site in apps/paradise/dist
```

`dist/` is a plain static site that uses relative paths. You can upload it to any
static host (Netlify, Vercel, GitHub Pages, S3, or cPanel hosting).

## Make it yours

**All text and details live in `src/content.js`, and all of it is placeholder
content.** Replace these before launch:

- **Contact:** WhatsApp number (digits only, international format), phone,
  email, address, and the `lat`/`lon` map pin.
- **Rooms:** names, nightly prices, capacity, beds, sizes and features.
  `currency` sets the price format.
- **Amenities, gallery captions and reviews.** The sample reviews show a
  "sample" tag. Swap in real reviews, or set `reviews: []` to hide the section.

### Photos

Until a room or gallery item has a photo, the site shows a still rendered from
the 3D island. To use real photos, put them in `public/gallery/` and set the
item's `image` field to the file's path, for example
`image: 'gallery/ocean-room.jpg'`.

## How booking works

There is no backend, and no payment is taken. The booking form checks the dates,
shows an estimated total, and then does one of the following:

- **Send via WhatsApp** opens WhatsApp with the request already filled in and
  addressed to `contact.whatsapp`.
- **Send via email** opens the guest's email app with a draft to `contact.email`.

## Files

| File | Purpose |
| --- | --- |
| `src/content.js` | All site content (edit this) |
| `src/scene.js` | The hero object, woven 3D wordmark, reflections, bubbles, post-processing, per-section camera stops (`STOPS`), lighting |
| `src/main.js` | Page rendering, scroll/camera sync, booking form, lightbox |
| `src/styles.css` | Styles |

## Accessibility and fallbacks

- If the browser can't run WebGL, the page shows a static illustrated sky and
  sea instead of the 3D scene.
- If the visitor has reduced motion turned on, animation is slowed and the
  scroll-in effects are skipped.
