/** Scrolls to an element of a page that may still be loading. */
export function scrollWhenThere(id: string) {
  let tries = 0;
  const look = () => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ block: 'start' });
      if (el instanceof HTMLDetailsElement) el.open = true;
    } else if (++tries < 30) setTimeout(look, 100);
  };
  setTimeout(look, 50);
}
