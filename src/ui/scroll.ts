/** Said on `document` with a part's id: a folded part of Settings opens itself. */
export const OPEN_PART = 'atpl-open-part';

/** Opens a part of the page if it is folded, and scrolls to it. */
export function goToPart(id: string, block: ScrollLogicalPosition = 'start') {
  document.dispatchEvent(new CustomEvent(OPEN_PART, { detail: id }));
  const el = document.getElementById(id);
  if (el instanceof HTMLDetailsElement) el.open = true;
  // after the part has opened, so it ends up where it should
  requestAnimationFrame(() => el?.scrollIntoView({ block }));
}

/** The same for a page that may still be loading. */
export function scrollWhenThere(id: string, block: ScrollLogicalPosition = 'start') {
  let tries = 0;
  const look = () => {
    if (document.getElementById(id)) goToPart(id, block);
    else if (++tries < 30) setTimeout(look, 100);
  };
  setTimeout(look, 50);
}
