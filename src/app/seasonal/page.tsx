import type { Metadata } from "next";
import { SeasonalGallery } from "@/app/seasonal-gallery";

export const metadata: Metadata = {
  title: "Adult Seasonal Pages · Color by Number",
  description: "Twelve detailed adult seasonal color-by-number pages, made for Letter paper and about 30 minutes of coloring each.",
};

export default function SeasonalPage() {
  return <SeasonalGallery />;
}
