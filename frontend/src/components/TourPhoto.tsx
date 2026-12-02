import { useEffect, useState } from "react";
import type { Tour } from "../types/api";

export function TourPhoto({ tour, className = "" }: { tour: Pick<Tour, "name" | "destination" | "image_src">; className?: string }) {
  const [failed, setFailed] = useState(!tour.image_src);
  useEffect(() => setFailed(!tour.image_src), [tour.image_src]);
  if (!tour.image_src || failed) {
    return <div className={`tour-photo tour-photo-placeholder ${className}`} role="img" aria-label={`${tour.name} in ${tour.destination}`}><span>{tour.destination}</span></div>;
  }
  return <img className={`tour-photo ${className}`} src={tour.image_src} alt={`${tour.name} in ${tour.destination}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
