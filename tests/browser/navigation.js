// Primary navigation has four destinations; Memory and Discover hold their pages as tabs.
// openPage reaches a page the way a person does: the destination, then the page's tab.
const destinationOf = {
  'Knowledge Library': 'Memory', 'Decision DNA': 'Memory', 'Knowledge Timeline': 'Memory', 'Memory PR': 'Memory',
  'Ask Nexus': 'Discover', 'ECHO Radar': 'Discover', 'Knowledge CI': 'Discover', 'Decision Preflight': 'Discover',
};

export async function openPage(page, label) {
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  const destination = destinationOf[label] ?? label;
  // The Memory destination carries the open Memory PR count after its name.
  await page.getByRole('navigation', { name: 'Workspace navigation' })
    .getByRole('link', { name: new RegExp(`^${destination}( \\d+ open reviews?)?$`) }).click();
  if (destination === label) return;
  await page.getByRole('navigation', { name: `${destination} pages` })
    .getByRole('link', { name: new RegExp(`^${label}( \\d+ open)?$`) }).click();
}
