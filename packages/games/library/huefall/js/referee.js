// Runs off the main thread: can this board still be solved, and if not, how many pours back could it be?
importScripts('core.js');
onmessage = ({ data: { id, board, past, size } }) => {
  const now = HF.solve(board, 120000, 3, size);
  if (!now.dead) return postMessage({ id, dead: false });
  let back = 0;
  for (let k = 1; k <= past.length; k++) if (HF.solve(past[past.length - k], 40000, 3, size).moves) { back = k; break; }
  postMessage({ id, dead: true, back });
};
