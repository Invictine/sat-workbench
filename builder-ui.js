export function revealBuilderError(element, message) {
  element.hidden = false;
  element.textContent = message;
  element.scrollIntoView({ block: 'center' });
  element.focus({ preventScroll: true });
}
