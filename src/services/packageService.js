/**
 * ============================================================================
 * YATRA SAATHI — PACKAGES SERVICE
 * Organiser packages catalog with local persistence & bot synchronization
 * ============================================================================
 */

import { INITIAL_PACKAGES } from "../../shared/yatraBrain.js";

export { INITIAL_PACKAGES };

const STORAGE_KEY = "yatra_crm_packages";

export function fetchPackages() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_PACKAGES));
      return INITIAL_PACKAGES;
    }
    return JSON.parse(raw);
  } catch {
    return INITIAL_PACKAGES;
  }
}

export function savePackage(tour) {
  const current = fetchPackages();
  const existingIdx = current.findIndex((p) => p.id === tour.id);

  let updated;
  if (existingIdx !== -1) {
    updated = [...current];
    updated[existingIdx] = { ...updated[existingIdx], ...tour };
  } else {
    const newTour = {
      ...tour,
      id: tour.id || `tour-${Date.now()}`,
      status: tour.status || "active",
      inclusions: Array.isArray(tour.inclusions) ? tour.inclusions : ["Hotel Stay", "Satvik Meals", "Transport"],
    };
    updated = [newTour, ...current];
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function deletePackage(id) {
  const current = fetchPackages();
  const filtered = current.filter((p) => p.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
  return filtered;
}

export function resetPackages() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_PACKAGES));
  return INITIAL_PACKAGES;
}

