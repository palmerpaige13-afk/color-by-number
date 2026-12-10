import type { HalloweenDesign } from "@/lib/halloween/designs";

export interface SeasonalPageEntry {
  id: string;
  month: string;
  emoji: string;
  title: string;
  design?: HalloweenDesign;
  src?: string;
  paletteSize?: number;
}

const entry = (month: string, emoji: string, title: string, source: HalloweenDesign): SeasonalPageEntry => ({
  id: `seasonal-${month.toLowerCase()}`,
  month,
  emoji,
  title,
  design: { ...source, id: `seasonal-${month.toLowerCase()}`, title },
});

const vectorMonths: SeasonalPageEntry[] = [
  { id: "seasonal-january", month: "January", emoji: "❄️", title: "Winter Village Skating", src: "/seasonal/december-village-letter.png", paletteSize: 25 },
  { id: "seasonal-february", month: "February", emoji: "💗", title: "Heart Tree", src: "/seasonal/february-heart-tree.jpg", paletteSize: 25 },
  { id: "seasonal-march", month: "March", emoji: "🌈", title: "Pot of Gold", src: "/seasonal/march-rainbow-pot.jpg", paletteSize: 25 },
  { id: "seasonal-april", month: "April", emoji: "🌦️", title: "Spring Showers", src: "/seasonal/spring-showers-letter.jpg", paletteSize: 25 },
  { id: "seasonal-may", month: "May", emoji: "🌼", title: "Wildflower Field", src: "/seasonal/may-wildflower-garden.jpg", paletteSize: 25 },
  { id: "seasonal-june", month: "June", emoji: "🏞️", title: "Mountain Lake", src: "/seasonal/june-mountain-lake.jpg", paletteSize: 25 },
  { id: "seasonal-july", month: "July", emoji: "🎆", title: "Fireworks & Flags", src: "/seasonal/july-fireworks.jpg", paletteSize: 25 },
  { id: "seasonal-august", month: "August", emoji: "🚌", title: "School Bus Neighborhood", src: "/seasonal/august-school-bus-neighborhood.png", paletteSize: 25 },
  { id: "seasonal-september", month: "September", emoji: "🍂", title: "Autumn Harvest", src: "/seasonal/september-autumn-harvest.png", paletteSize: 25 },
  { id: "seasonal-october", month: "October", emoji: "🎃", title: "Pumpkins in the Autumn Garden", src: "/seasonal/october-pumpkin-garden.png", paletteSize: 25 },
  { id: "seasonal-november", month: "November", emoji: "🦃", title: "Give Thanks", src: "/seasonal/november-give-thanks.jpg", paletteSize: 25 },
];

export const SEASONAL_PAGES: SeasonalPageEntry[] = [
  ...vectorMonths,
  { id: "seasonal-december", month: "December", emoji: "🎅", title: "Santa’s Christmas Village", src: "/seasonal/december-santa-village.jpg", paletteSize: 25 },
];
