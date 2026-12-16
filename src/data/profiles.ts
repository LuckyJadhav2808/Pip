import { uuidv7 } from "./id";
import type { PipAccessory, PipColor } from "@/lib/types";

export type LocalProfile = {
  id: string;
  name: string;
  pipColor: PipColor;
  pipAccessory: PipAccessory;
  createdAt: string;
  updatedAt: string;
};

const REGISTRY_KEY = "pip_profiles_v1";
const ACTIVE_KEY = "pip_active_profile_v1";

function nowIso(): string {
  return new Date().toISOString();
}

export function listProfiles(): LocalProfile[] {
  try {
    const raw = localStorage.getItem(REGISTRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalProfile[]) : [];
  } catch {
    return [];
  }
}

function saveProfiles(list: LocalProfile[]): void {
  try {
    localStorage.setItem(REGISTRY_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors in restricted environments
  }
}

export function getActiveProfileId(): string {
  let active = "";
  try {
    active = localStorage.getItem(ACTIVE_KEY) ?? "";
  } catch {
    active = "";
  }
  const profiles = listProfiles();
  if (active && profiles.some((p) => p.id === active)) return active;
  if (profiles.length > 0) {
    setActiveProfileId(profiles[0].id);
    return profiles[0].id;
  }
  const def = createProfile("Personal", "butter", "none");
  return def.id;
}

export function setActiveProfileId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_KEY, id);
  } catch {
    // ignore
  }
}

export function getActiveProfile(): LocalProfile {
  const id = getActiveProfileId();
  const found = listProfiles().find((p) => p.id === id);
  if (found) return found;
  return createProfile("Personal", "butter", "none");
}

export function createProfile(
  name: string,
  pipColor: PipColor = "butter",
  pipAccessory: PipAccessory = "none",
): LocalProfile {
  const profiles = listProfiles();
  const profile: LocalProfile = {
    id: uuidv7(),
    name: name.trim() || "Personal",
    pipColor,
    pipAccessory,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  saveProfiles([...profiles, profile]);
  setActiveProfileId(profile.id);
  return profile;
}

export function renameProfile(id: string, name: string): LocalProfile | null {
  const profiles = listProfiles();
  const nextName = name.trim();
  if (!nextName) return null;
  let updated: LocalProfile | null = null;
  const next = profiles.map((p) => {
    if (p.id !== id) return p;
    updated = { ...p, name: nextName, updatedAt: nowIso() };
    return updated;
  });
  saveProfiles(next);
  return updated;
}

export function updateProfileLook(id: string, patch: Partial<Pick<LocalProfile, "pipColor" | "pipAccessory" | "name">>): void {
  const profiles = listProfiles();
  saveProfiles(
    profiles.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: nowIso() } : p)),
  );
}

export function deleteProfileRecord(id: string): string {
  const profiles = listProfiles().filter((p) => p.id !== id);
  saveProfiles(profiles);
  if (profiles.length === 0) {
    const fresh = createProfile("Personal", "butter", "none");
    return fresh.id;
  }
  const current = getActiveProfileId();
  if (current === id || !profiles.some((p) => p.id === current)) {
    setActiveProfileId(profiles[0].id);
    return profiles[0].id;
  }
  return current;
}
