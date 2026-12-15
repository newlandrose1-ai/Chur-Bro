import type { DefaultCategory } from "./types";

export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  "Work",
  "Personal",
  "Ideas",
  "Home",
  "Health",
  "Admin",
] as const;

export const DEFAULT_CATEGORY: DefaultCategory = "Personal";

export const DEFAULT_CUSTOM_VOCABULARY: readonly string[] = [
  "Aotearoa",
  "Whangārei",
  "Taupō",
  "Ōtautahi",
  "Tāmaki Makaurau",
  "Pōneke",
  "Ōtepoti",
  "Kirikiriroa",
  "Tauranga",
  "Rotorua",
  "Waitākere",
  "Waitangi",
  "kia ora",
  "whānau",
  "mahi",
  "kōrero",
  "hui",
  "kaupapa",
  "tamariki",
  "marae",
  "manaakitanga",
  "wānanga",
  "pounamu",
  "bach",
  "jandals",
  "tramping",
  "dairy",
  "ute",
] as const;
