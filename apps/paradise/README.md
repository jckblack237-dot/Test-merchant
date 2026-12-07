# Paradise Guesthouse website

A one-page site for Paradise with an interactive 3D tropical island as the
backdrop. The scene has a dreamy, cinematic look:

- mirror-calm water with real reflections
- floating iridescent glass bubbles
- grass that sways in the wind
- drifting specks of light
- soft glow and film grain

On the first scroll, the camera "dives in" through a pastel mist. After that it
flies between scenes for each section, and the sky fades from a soft morning to
sunset. Visitors can drag the sea or sky to look around the island.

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
| `src/scene.js` | The 3D island, reflections, bubbles, post-processing, camera keyframes, day-to-sunset lighting |
| `src/main.js` | Page rendering, scroll/camera sync, booking form, lightbox |
| `src/styles.css` | Styles |

## Accessibility and fallbacks

- If the browser can't run WebGL, the page shows a static illustrated sky and
  sea instead of the 3D scene.
- If the visitor has reduced motion turned on, animation is slowed and the
  scroll-in effects are skipped.
