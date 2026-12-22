// Shared mutable game state is isolated from phase/setup helpers so modules
// such as tagSystem can read it without importing the state orchestration
// module and creating an initialization cycle through the shop registry.
export const game = { running: false, paused: false };
