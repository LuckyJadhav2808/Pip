/**
 * Lightweight suffix stemmer + hand-written concept lexicon (~6 KB).
 * Maps related everyday words to shared concept tags so on-device search
 * and clustering connect synonyms (e.g. "doctor appointment" <-> "dentist visit")
 * without any neural model downloads.
 */

export function stem(word: string): string {
  let w = word.toLowerCase();
  if (w.length <= 3) return w;
  w = w
    .replace(/ies$/, "y")
    .replace(/ves$/, "f")
    .replace(/(ations|ition|ation|ments|ment|ness|able|ible|ally|ing|ied|ed|ly|es|s)$/, "");
  return w.length >= 2 ? w : word.toLowerCase();
}

const RAW_CONCEPTS: Record<string, string[]> = {
  health: [
    "doctor", "dentist", "clinic", "hospital", "medical", "medicine", "med", "pill", "pills",
    "pharmacy", "prescription", "rx", "checkup", "appointment", "visit", "therapy", "therapist",
    "nurse", "symptom", "fever", "headache", "vaccine", "blood", "dental", "eye", "optometrist",
    "vitamins", "wellness", "health", "sick", "cough", "cold",
  ],
  shopping: [
    "buy", "shop", "shopping", "store", "market", "supermarket", "grocery", "groceries", "mall",
    "order", "amazon", "cart", "checkout", "receipt", "purchase", "errand", "errands", "target",
    "walmart", "costco", "gift", "present", "clothes", "shoes", "supplies", "refill", "restock",
  ],
  food: [
    "milk", "oat", "bread", "egg", "eggs", "cheese", "butter", "coffee", "tea", "matcha",
    "dinner", "lunch", "breakfast", "snack", "recipe", "cook", "cooking", "bake", "baking",
    "restaurant", "cafe", "pizza", "pasta", "salad", "fruit", "apple", "banana", "chicken",
    "rice", "beans", "veggies", "vegetables", "meal", "prep", "eat", "hungry",
  ],
  work: [
    "work", "job", "office", "meeting", "meet", "sync", "standup", "sprint", "ticket", "pr",
    "review", "deploy", "release", "client", "boss", "manager", "team", "project", "deadline",
    "slides", "deck", "report", "email", "inbox", "slack", "zoom", "call", "interview", "resume",
  ],
  money: [
    "money", "bank", "budget", "bill", "bills", "rent", "mortgage", "tax", "taxes", "invoice",
    "pay", "paid", "payment", "salary", "paycheck", "expense", "expenses", "credit", "card",
    "savings", "invest", "transfer", "venmo", "split", "refund", "subscription", "fee", "price",
  ],
  travel: [
    "trip", "travel", "flight", "fly", "airport", "hotel", "airbnb", "hostel", "train", "bus",
    "ticket", "boarding", "passport", "visa", "luggage", "suitcase", "pack", "packing", "itinerary",
    "vacation", "holiday", "beach", "roadtrip", "car", "rental", "uber", "taxi", "map", "route",
  ],
  home: [
    "home", "house", "apartment", "room", "kitchen", "bathroom", "bedroom", "clean", "cleaning",
    "laundry", "dishes", "vacuum", "mop", "trash", "recycle", "repair", "fix", "plumber",
    "electrician", "furniture", "ikea", "plant", "plants", "water", "garden", "lawn", "keys",
  ],
  study: [
    "study", "learn", "read", "book", "books", "chapter", "notes", "lecture", "class", "course",
    "exam", "test", "quiz", "homework", "assignment", "essay", "paper", "research", "library",
    "flashcards", "practice", "tutorial", "degree", "school", "college", "university",
  ],
  fitness: [
    "gym", "workout", "exercise", "run", "running", "jog", "walk", "steps", "yoga", "pilates",
    "stretch", "swim", "bike", "cycling", "hike", "hiking", "weights", "lift", "cardio",
    "protein", "water", "hydrate", "sleep", "rest",
  ],
  social: [
    "friend", "friends", "mom", "mum", "dad", "parents", "family", "sister", "brother",
    "partner", "party", "birthday", "wedding", "anniversary", "hangout", "drinks", "brunch",
    "text", "reply", "invite", "thank", "thanks", "card",
  ],
  tech: [
    "code", "bug", "fix", "app", "website", "server", "database", "backup", "password", "login",
    "update", "laptop", "phone", "charger", "cable", "wifi", "router", "printer", "battery",
  ],
  pets: [
    "dog", "cat", "pet", "vet", "kibble", "treats", "leash", "collar", "grooming", "litter",
  ],
};

const WORD_TO_CONCEPTS = new Map<string, string[]>();
for (const [concept, words] of Object.entries(RAW_CONCEPTS)) {
  for (const w of words) {
    for (const key of [w, stem(w)]) {
      const prev = WORD_TO_CONCEPTS.get(key);
      if (prev) {
        if (!prev.includes(concept)) prev.push(concept);
      } else {
        WORD_TO_CONCEPTS.set(key, [concept]);
      }
    }
  }
}

export function conceptTagsForTokens(toks: string[]): string[] {
  const out = new Set<string>();
  for (const t of toks) {
    const hits = WORD_TO_CONCEPTS.get(t);
    if (hits) for (const c of hits) out.add(c);
  }
  return [...out];
}
