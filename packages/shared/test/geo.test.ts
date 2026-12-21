import { describe, expect, it } from 'vitest';
import { distanceKm, insideCircle, routeDistanceKm } from '../src/geo';

const cbd = { lat: -1.2864, lng: 36.8172 }; // Nairobi CBD
const westlands = { lat: -1.2676, lng: 36.8108 };

describe('geo', () => {
  it('measures great-circle distance', () => {
    expect(distanceKm(cbd, westlands)).toBeCloseTo(2.21, 1);
    expect(distanceKm(cbd, cbd)).toBe(0);
  });

  it('ignores GPS jitter when summing a route', () => {
    const jitter = Array.from({ length: 50 }, (_, i) => ({ lat: cbd.lat + (i % 2) * 0.00005, lng: cbd.lng }));
    expect(routeDistanceKm(jitter)).toBe(0);
    expect(routeDistanceKm([cbd, westlands, cbd])).toBeCloseTo(4.42, 1);
  });

  it('tests a circular area', () => {
    expect(insideCircle(westlands, cbd, 3)).toBe(true);
    expect(insideCircle(westlands, cbd, 2)).toBe(false);
  });
});
