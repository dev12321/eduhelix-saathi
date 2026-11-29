// Only one voice loop may run at a time. Every entry point (mic, card, replay,
// typing, demo) begins a new run; older runs see they are stale and stop.
export function createRunGuard() {
  let current = 0;
  return {
    begin(): number { current += 1; return current; },
    isCurrent(token: number): boolean { return token === current; },
    cancel(): void { current += 1; },
  };
}
