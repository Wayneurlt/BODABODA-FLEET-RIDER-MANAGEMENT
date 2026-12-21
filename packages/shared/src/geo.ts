/** Small geo helpers for tracking (WGS84 degrees, distances in kilometres). */

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance between two points. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Length of a route in km. Hops shorter than `minHopKm` are GPS jitter while standing still and
 * are skipped, so a parked bike does not slowly "drive" a few kilometres a day.
 */
export function routeDistanceKm(points: readonly LatLng[], minHopKm = 0.03): number {
  let total = 0;
  let anchor = points[0];
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    const hop = distanceKm(anchor!, p);
    if (hop >= minHopKm) {
      total += hop;
      anchor = p;
    }
  }
  return total;
}

/** Whether a point is inside a circular area. */
export function insideCircle(p: LatLng, centre: LatLng, radiusKm: number): boolean {
  return distanceKm(p, centre) <= radiusKm;
}
