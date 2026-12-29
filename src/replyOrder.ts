/**
 * Decides whether a server reply should go on screen. A reply is used if it is newer than what is showing,
 * even when a later request is already waiting: on a slow network there is always one waiting.
 */
export function replyOrder() {
  let started = 0;
  let shown = 0;
  return {
    /** Call when a request goes out; call the result when its reply arrives. */
    begin() {
      const ticket = ++started;
      return () => {
        if (ticket <= shown) return false;
        shown = ticket;
        return true;
      };
    },
    /** Ignore every reply still on its way. */
    reset() { shown = started; },
  };
}
