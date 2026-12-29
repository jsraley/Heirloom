// Placeholder page until Task 2A wires up the game (then: start(root) from ./app).
const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  root.innerHTML = `
    <main style="font-family: system-ui, sans-serif; text-align: center; padding: 4rem 1rem; color: #2f3b2f;">
      <h1 style="font-weight: 600;">Heirloom</h1>
      <p>Grow a plant like no one else's, then pass it on.</p>
      <p style="opacity: 0.6;">Coming soon.</p>
    </main>`;
}
