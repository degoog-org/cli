export const homeCardsProp = (enabled: boolean | undefined): string =>
  enabled ? "\n  homeCards: true,\n" : ""

export const homeCardsFiles = (
  name: string,
  enabled: boolean | undefined,
): Record<string, string> =>
  enabled
    ? {
        "script.js": `(() => {
  const main = document.getElementById("main-home");
  const searching = new URLSearchParams(window.location.search).get("q");
  if (!main || searching) return;

  const card = document.createElement("div");
  card.className = "${name}-card degoog-panel";
  card.textContent = "${name}";
  main.append(card);
})();
`,
      }
    : {}
