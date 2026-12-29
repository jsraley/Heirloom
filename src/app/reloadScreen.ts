/** Shown instead of the game when the save was written by a newer version of it. */

export interface ReloadScreenActions {
  reload(): void;
  /** Back up the newer save and start a new game. */
  startOver(): void;
}

export function showReloadScreen(root: HTMLElement, actions: ReloadScreenActions): void {
  const make = (tag: string, text: string, style = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.setAttribute('style', style);
    return node;
  };
  const buttonStyle = 'font: inherit; padding: 0.75rem 1.25rem; margin: 0.5rem; cursor: pointer;';

  const reload = make('button', 'Reload', buttonStyle);
  reload.dataset.action = 'reload';
  reload.addEventListener('click', actions.reload);

  // Two taps, since this gives up the newer game.
  let armed = false;
  const startOver = make('button', 'Start over instead', buttonStyle);
  startOver.dataset.action = 'start-over';
  startOver.addEventListener('click', () => {
    if (armed) actions.startOver();
    armed = true;
    startOver.textContent = 'Tap again to start a new game (a backup is kept)';
  });

  const screen = make(
    'main',
    '',
    'font-family: system-ui, sans-serif; text-align: center; padding: 4rem 1rem; color: #2f3b2f;',
  );
  screen.append(
    make('h1', 'Please reload'),
    make('p', 'Your plants were saved by a newer version of Heirloom. Reload to get it.'),
    reload,
    startOver,
  );
  root.replaceChildren(screen);
}
