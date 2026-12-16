/**
 * Single inline SVG sprite for stickers, seasonal accents, and decorations.
 * Referenced anywhere via <svg><use href="#pip-star" /></svg>.
 */
export function StickerSprite() {
  return (
    <svg aria-hidden style={{ display: "none" }} width="0" height="0">
      <symbol id="pip-star" viewBox="0 0 24 24">
        <path
          d="M12 2l2.9 6.1 6.7.9-4.9 4.7 1.2 6.6L12 17.1 6.1 20.3l1.2-6.6L2.4 9l6.7-.9z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="pip-heart" viewBox="0 0 24 24">
        <path
          d="M12 20.5s-7.5-4.7-9.5-9.2C1 7.8 3.6 4.5 7 4.5c2 0 3.7 1 5 2.7 1.3-1.7 3-2.7 5-2.7 3.4 0 6 3.3 4.5 6.8-2 4.5-9.5 9.2-9.5 9.2z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="pip-sparkle" viewBox="0 0 24 24">
        <path d="M12 2l2 7 7 2-7 2-2 7-2-7-7-2 7-2z" fill="currentColor" />
      </symbol>
      <symbol id="pip-leaf" viewBox="0 0 24 24">
        <path d="M5 19C5 10 11 4 19 4c0 8-6 15-14 15zm0 0l7-7" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </symbol>
      <symbol id="pip-pin" viewBox="0 0 24 24">
        <circle cx="12" cy="8" r="5" fill="currentColor" />
        <path d="M12 13v8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </symbol>
    </svg>
  );
}
