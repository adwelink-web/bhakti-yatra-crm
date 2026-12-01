import { INITIAL_PACKAGES } from "../../shared/yatraBrain.js";
import { getSupabase } from "./databaseService";

/**
 * ============================================================================
 * YATRA SAATHI — LIVE SUPABASE PACKAGES SERVICE
 * Tour packages live in Supabase `public.packages` with read-through cache
 * so both Web Chat and Admin CRM share real-time live catalog data.
 * ============================================================================
 */

export { INITIAL_PACKAGES };

const STORAGE_KEY = "yatra_crm_packages";

function mapRowToPackage(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name || "",
    hindi: row.hindi || "",
    days: row.days || "",
    price: row.price || "",
    from: row.departure_from ?? row.from ?? "",
    icon: row.icon || "ॐ",
    inclusions: Array.isArray(row.inclusions) ? row.inclusions : [],
    status: row.status || "active",
    sort_order: row.sort_order ?? 0,
  };
}

function mapPackageToRow(tour, order = 0) {
  return {
    id: tour.id || `tour-${Date.now()}`,
    name: tour.name || "",
    hindi: tour.hindi || "",
    days: tour.days || "",
    price: tour.price || "",
    departure_from: tour.from ?? tour.departure_from ?? "",
    icon: tour.icon || "ॐ",
    inclusions: Array.isArray(tour.inclusions)
      ? tour.inclusions
      : ["Hotel Stay", "Satvik Meals", "Transport"],
    status: tour.status || "active",
    sort_order: tour.sort_order ?? order,
    updated_at: new Date().toISOString(),
  };
}

export function getCachedPackages() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setCachedPackages(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

/**
 * Fetch live packages directly from Supabase PostgreSQL
 */
export async function fetchPackages() {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from("packages")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapRowToPackage);
        setCachedPackages(mapped);
        return mapped;
      }
      console.warn("Supabase fetchPackages returned error, using cache:", error);
    } catch (err) {
      console.warn("Supabase fetchPackages exception:", err);
    }
  }
  return getCachedPackages();
}

/**
 * Save or update a package in Supabase `public.packages`
 */
export async function savePackage(tour) {
  const row = mapPackageToRow(tour, 0);
  const sb = getSupabase();
  if (sb) {
    try {
      await sb.from("packages").upsert(row, { onConflict: "id" });
      return await fetchPackages();
    } catch (err) {
      console.warn("Supabase savePackage failed:", err);
    }
  }

  const current = getCachedPackages();
  const idx = current.findIndex((p) => p.id === row.id);
  const updated =
    idx !== -1
      ? current.map((p, i) => (i === idx ? mapRowToPackage(row) : p))
      : [mapRowToPackage(row), ...current];
  setCachedPackages(updated);
  return updated;
}

/**
 * Bulk upsert packages (e.g. JSON backup restore)
 */
export async function importPackagesToCloud(packagesList = []) {
  const rows = (Array.isArray(packagesList) ? packagesList : []).map((p, i) =>
    mapPackageToRow(p, i + 1)
  );
  if (!rows.length) return [];
  const sb = getSupabase();
  if (sb) {
    await sb.from("packages").upsert(rows, { onConflict: "id" });
    return await fetchPackages();
  }
  const mapped = rows.map(mapRowToPackage);
  setCachedPackages(mapped);
  return mapped;
}

/**
 * Delete a package from Supabase `public.packages`
 */
export async function deletePackage(id) {
  const sb = getSupabase();
  if (sb) {
    try {
      await sb.from("packages").delete().eq("id", id);
      return await fetchPackages();
    } catch (err) {
      console.warn("Supabase deletePackage failed:", err);
    }
  }

  const filtered = getCachedPackages().filter((p) => p.id !== id);
  setCachedPackages(filtered);
  return filtered;
}

/**
 * Clear all packages or restore starter packages cleanly in Supabase
 */
export async function resetPackages() {
  const rows = INITIAL_PACKAGES.map((p, idx) => mapPackageToRow(p, idx + 1));
  const sb = getSupabase();
  if (sb) {
    try {
      await sb.from("packages").delete().neq("id", "");
      await sb.from("packages").insert(rows);
      return await fetchPackages();
    } catch (err) {
      console.warn("Supabase resetPackages failed:", err);
    }
  }
  const mapped = rows.map(mapRowToPackage);
  setCachedPackages(mapped);
  return mapped;
}
