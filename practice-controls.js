const letters = ['A', 'B', 'C', 'D'];

export const shortcutGuide = [
  ['Previous / next question', 'Ctrl + Alt + B / X'],
  ['Question menu', 'Ctrl + Alt + G'],
  ['Directions', 'Ctrl + Alt + Shift + D'],
  ['Line Reader', 'Ctrl + Alt + L'],
  ['Show or hide timer', 'Ctrl + Alt + T'],
  ['Pause or continue', 'Ctrl + Alt + P'],
  ['Mark for Review', 'Ctrl + Alt + V'],
  ['Highlights & Notes', 'Ctrl + Alt + H'],
  ['Calculator / reference sheet', 'Ctrl + Alt + C / R'],
  ['Select A–D', 'Ctrl + Shift + 1–4'],
  ['Toggle Option Eliminator', 'Ctrl + Alt + O'],
  ['Eliminate or restore A–D', 'Ctrl + Alt + 1–4'],
  ['Read aloud / stop', 'Ctrl + Alt + S'],
];

const shortcuts = {
  KeyB: 'previous', KeyX: 'next', KeyG: 'navigator', KeyL: 'guide', KeyT: 'timer',
  KeyP: 'pause', KeyV: 'flag', KeyH: 'notes', KeyC: 'calculator', KeyR: 'reference',
  KeyO: 'elimination', KeyS: 'speak',
};

export function practiceShortcut(event) {
  if (!event.ctrlKey || event.metaKey || event.repeat || event.isComposing || event.getModifierState?.('AltGraph')) return;
  const index = /^Digit([1-4])$/.exec(event.code)?.[1];
  if (index && event.altKey !== event.shiftKey) return { action: event.altKey ? 'cross' : 'choose', letter: letters[index - 1] };
  if (!event.altKey) return;
  if (event.shiftKey) return event.code === 'KeyD' ? { action: 'directions' } : undefined;
  const action = shortcuts[event.code];
  if (action) return { action };
}

export function toggleEliminated(crossed, letter) {
  if (crossed[letter]) {
    delete crossed[letter];
    return false;
  }
  crossed[letter] = true;
  return true;
}
