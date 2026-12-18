// A status message ("Note added.") is shown once. It goes away on the next action of the user.
// The types are small on purpose, so a test can run this code without a browser.
interface Container {
  querySelector(selector: string): unknown;
  replaceChildren(): void;
}
interface Events {
  addEventListener(type: string, listener: () => void, options?: { capture: boolean }): void;
}

const ACTIONS = ['click', 'keydown', 'input', 'change'];

export function clearStatusOnNextAction(container: Container, events: Events): void {
  for (const action of ACTIONS) {
    events.addEventListener(
      action,
      () => {
        if (container.querySelector('[role="status"]')) container.replaceChildren();
      },
      { capture: true },
    );
  }
}
