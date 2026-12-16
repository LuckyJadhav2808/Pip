import { classifyUrl, extractUrls } from "./links";
import { conceptTagsForTokens } from "./lexicon";
import { tokens } from "./smart";
import type { ColorKey } from "./types";

export type SaveBoxMatch = {
  boardName: string;
  color: ColorKey;
  tag: string;
  reason: string;
};

const CONCEPT_TO_BOX: Record<string, { boardName: string; color: ColorKey; tag: string }> = {
  shopping: { boardName: "To Buy", color: "butter", tag: "shopping" },
  food: { boardName: "To Buy", color: "butter", tag: "food" },
  health: { boardName: "Health", color: "mint", tag: "health" },
  fitness: { boardName: "Health", color: "mint", tag: "fitness" },
  study: { boardName: "Ideas", color: "lilac", tag: "ideas" },
  tech: { boardName: "Ideas", color: "lilac", tag: "ideas" },
  travel: { boardName: "Travel", color: "sky", tag: "travel" },
  work: { boardName: "Work & Bills", color: "peach", tag: "work" },
  money: { boardName: "Work & Bills", color: "peach", tag: "money" },
};

/**
 * Classifies a note or shared link into a smart "Save Box" board using
 * URL pattern rules and the offline concept lexicon.
 */
export function classifySaveBox(text: string): SaveBoxMatch | null {
  const urls = extractUrls(text);
  if (urls.length > 0) {
    const link = classifyUrl(urls[0]);
    return {
      boardName: link.suggestedBoard,
      color: link.badgeColor,
      tag: link.autoTags[0] ?? "links",
      reason: `Matched ${link.label} link`,
    };
  }

  const lower = text.toLowerCase();
  if (/\b(idea|ideas|brainstorm|maybe build|what if)\b/.test(lower)) {
    return { boardName: "Ideas", color: "lilac", tag: "ideas", reason: "Matched idea keywords" };
  }
  if (/\b(buy|grocer|milk|bread|order|restock|shop)\b/.test(lower)) {
    return { boardName: "To Buy", color: "butter", tag: "shopping", reason: "Matched shopping keywords" };
  }

  const concepts = conceptTagsForTokens(tokens(text));
  for (const c of concepts) {
    const box = CONCEPT_TO_BOX[c];
    if (box) {
      return {
        boardName: box.boardName,
        color: box.color,
        tag: box.tag,
        reason: `Matched #${c} topic`,
      };
    }
  }
  return null;
}
