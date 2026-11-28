import { defaultEssayMaxCharacters } from "./essay-response";

/** Match the persisted draft contract, not the learner's editable buffer. */
export function persistedDraftText(value: string | null | undefined, exact: boolean): string | null {
  if (!value?.trim()) return null;
  return exact ? value : value.trim();
}

/** Python counts Unicode code points; reject NUL and lone surrogates as well. */
export function validEssayDraft(value: string | null): boolean {
  if (value === null) return true;
  const characters = Array.from(value);
  return characters.length <= defaultEssayMaxCharacters && !characters.some((character) => {
    const codePoint = character.codePointAt(0)!;
    return codePoint === 0 || (codePoint >= 0xd800 && codePoint <= 0xdfff);
  });
}
