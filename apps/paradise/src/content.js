// ---------------------------------------------------------------------------
// Paradise Guesthouse — site content
//
// EVERYTHING IN THIS FILE IS PLACEHOLDER CONTENT. Replace names, prices,
// contact details, coordinates and reviews with Paradise's real details
// before the site goes live. Nothing else in the codebase needs to change.
// ---------------------------------------------------------------------------

export const site = {
  name: 'Paradise',
  kind: 'Guesthouse',
  tagline: 'A barefoot guesthouse on its own little island',
  intro:
    'Paradise is a small, family-run guesthouse where the sand starts at your doorstep. ' +
    'Wake to the sound of the reef, spend the day between hammock and lagoon, and end it ' +
    'with grilled fish by the fire as the sun drops into the sea.',
  introMore:
    'With just a handful of rooms, every stay feels personal: we know your name, your ' +
    'coffee order and the best snorkelling spot for the tide that day.',

  // ISO 4217 currency code — used for price formatting.
  currency: 'USD',

  contact: {
    // Digits only, international format, no "+" or spaces (used for wa.me links).
    whatsapp: '15550100000',
    phone: '+1 555 010 0000',
    email: 'hello@paradise-guesthouse.example',
    address: ['Paradise Guesthouse', '1 Palm Shore Lane', 'Coral Bay'],
    // Map pin. Placeholder coordinates — set to the guesthouse's real location.
    lat: 4.1755,
    lon: 73.5093,
    checkIn: '2:00 pm',
    checkOut: '11:00 am',
  },

  quickFacts: [
    { value: '0 m', label: 'to the beach' },
    { value: '3', label: 'room types' },
    { value: '24/7', label: 'friendly hosts' },
  ],

  // `view` picks a rendered 3D preview until you add a real photo via `image`
  // (e.g. image: 'gallery/garden-room.jpg' with the file in public/gallery/).
  rooms: [
    {
      id: 'garden',
      name: 'Garden Cabana',
      price: 65,
      guests: 2,
      size: '18 m²',
      bed: 'Queen bed',
      blurb: 'A cosy thatched cabana tucked among the palms, with a shaded porch and outdoor rain shower.',
      features: ['Garden view', 'Ceiling fan', 'Outdoor shower'],
      view: 'garden',
      image: null,
    },
    {
      id: 'ocean',
      name: 'Ocean View Room',
      price: 95,
      guests: 2,
      size: '24 m²',
      bed: 'King bed',
      blurb: 'Open the shutters to the lagoon. Air-conditioned, with a private veranda facing the jetty.',
      features: ['Sea view', 'Air conditioning', 'Private veranda'],
      view: 'ocean',
      image: null,
    },
    {
      id: 'bungalow',
      name: 'Beach Bungalow',
      price: 140,
      guests: 4,
      size: '40 m²',
      bed: 'King + 2 singles',
      blurb: 'Our largest space, steps from the water, with a lounge, kitchenette and a deck made for sunsets.',
      features: ['Beachfront', 'Kitchenette', 'Sunset deck'],
      view: 'bungalow',
      image: null,
    },
  ],

  amenities: [
    { icon: 'coffee', title: 'Island breakfast', text: 'Fresh fruit, coconut pancakes and strong local coffee, included every morning.' },
    { icon: 'wifi', title: 'Fast Wi-Fi', text: 'Reliable connection in every room and on the beach deck.' },
    { icon: 'waves', title: 'Snorkel & kayaks', text: 'Free masks, fins and kayaks to explore the house reef.' },
    { icon: 'car', title: 'Airport transfer', text: 'We will meet you on arrival and bring you to the jetty.' },
    { icon: 'snow', title: 'Air conditioning', text: 'Cool, quiet rooms for a deep night’s sleep.' },
    { icon: 'leaf', title: 'Hammock garden', text: 'Shady palms, hammocks and a sunrise yoga deck.' },
    { icon: 'flame', title: 'Beach bonfire', text: 'Grilled catch of the day by the fire, most evenings.' },
    { icon: 'shirt', title: 'Laundry', text: 'Same-day laundry so you can pack light.' },
  ],

  gallery: [
    { caption: 'The island from above', view: 'aerial', image: null },
    { caption: 'Golden hour on the jetty', view: 'jetty', image: null },
    { caption: 'Sun loungers on the beach', view: 'beach', image: null },
    { caption: 'Our boat, ready for the reef', view: 'boat', image: null },
    { caption: 'Bonfire nights', view: 'firepit', image: null },
    { caption: 'Sunset behind the palms', view: 'sunset', image: null },
  ],

  // Sample reviews, shown with a "sample" tag. Replace with genuine guest
  // reviews (or set to an empty array to hide the section).
  reviews: [
    { name: 'Sample guest', from: 'Placeholder review', rating: 5, text: 'The kind of place you start planning to come back to before you have even left.' },
    { name: 'Sample guest', from: 'Placeholder review', rating: 5, text: 'Snorkelling straight off the beach, the best breakfast of our trip, and hosts who felt like family.' },
    { name: 'Sample guest', from: 'Placeholder review', rating: 5, text: 'Quiet, spotless and genuinely beautiful. The bonfire dinners were the highlight.' },
  ],
  reviewsAreSamples: true,
};
