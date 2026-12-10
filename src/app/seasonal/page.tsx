import type { Metadata } from "next";
import { SeasonalGallery } from "@/app/seasonal-gallery";

export const metadata: Metadata = {
  title: "Seasonal Pages · Color by Number",
  description: "One seasonal color-by-number picture for each month, made for Letter paper and about 30 minutes of coloring.",
};

export default function SeasonalPage() {
  return <SeasonalGallery />;
}
