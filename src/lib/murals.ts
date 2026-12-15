// Ready-made mural pictures: tested to give every sheet plenty to color. Source credits are
// listed per image. Files are in public/murals, 2000 px on the long side. The sunflower field's
// tiny white sun is tinted the yellow of its glow (white, it came out a teal dot).

export interface MuralPicture {
  id: string;
  title: string;
  /** Who made it, shown under the picture. */
  credit: string;
  /** People's faces are shown in their own colors (paintings of people). */
  faces: boolean;
  /** Pictures of Jesus appear together in the gallery. */
  group?: "jesus";
}

export const MURAL_PICTURES: MuralPicture[] = [
  { id: "nutcracker-soldiers-cropped", title: "Nutcracker Soldiers", credit: "Cropped illustration", faces: true },
  { id: "winter-village-skating", title: "Winter Village Skating", credit: "Provided by you", faces: true },
  { id: "beside-still-waters", title: "Beside Still Waters", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "along-the-shore", title: "Along the Shore", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "olive-grove-walk", title: "Olive Grove Walk", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "gentle-shepherd", title: "The Gentle Shepherd", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "walking-on-water-sky", title: "Walking on Water", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "prayer-in-gethsemane", title: "Prayer in Gethsemane", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "embrace-in-wildflowers", title: "Embrace in Wildflowers", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "shepherd-and-flock-sky", title: "Shepherd and Flock", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "jesus-teaching-children-sky", title: "Jesus Teaching Children", credit: "Original AI illustration", faces: true, group: "jesus" },
  { id: "christ-the-consolator", title: "Christ the Consolator", credit: "Carl Bloch", faces: true, group: "jesus" },
  { id: "sermon-on-the-mount", title: "The Sermon on the Mount", credit: "Carl Bloch", faces: true, group: "jesus" },
  { id: "good-shepherd", title: "The Good Shepherd", credit: "Bernhard Plockhorst", faces: true, group: "jesus" },
  { id: "he-is-risen", title: "He Is Risen", credit: "Provided by you", faces: true, group: "jesus" },
  { id: "come-follow-me", title: "Come, Follow Me", credit: "Provided by you", faces: true, group: "jesus" },
  { id: "in-his-embrace-close", title: "In His Embrace", credit: "Provided by you", faces: true, group: "jesus" },
  { id: "koi-pond", title: "Koi Pond", credit: "Photo: Frank Green", faces: false },
  { id: "peacock", title: "Peacock", credit: "Photo: Dean Nahum", faces: false },
  { id: "sea-turtle", title: "Sea Turtle", credit: "Photo: Jeremy Bishop", faces: false },
  { id: "barn-owl", title: "Barn Owl", credit: "Photo: Andy Chilton", faces: false },
  { id: "macaw", title: "Macaw", credit: "Photo: Christopher Kuszajewski", faces: false },
  { id: "tulip-field", title: "Tulip Field", credit: "Photo: Filio", faces: false },
  { id: "monet-tulip-fields", title: "Tulip Fields in Holland", credit: "Claude Monet", faces: false },
  { id: "sunflower-field", title: "Sunflower Field at Sunset", credit: "Photo: Summer Stock", faces: false },
  { id: "autumn-waterfall", title: "Autumn Waterfall", credit: "Photo: Scott Webb", faces: false },
];

export const muralSrc = (p: MuralPicture) => `/murals/${p.id}.jpg`;
export const muralThumb = (p: MuralPicture) => `/murals/${p.id}-thumb.jpg`;
